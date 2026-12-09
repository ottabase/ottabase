import { ServiceError } from '@ottabase/utils/http-errors';
import { describe, expect, it, vi } from 'vitest';
import { grantFor, type AgentGrant } from '../grant';
import { createAgentTools, type AgentCaller, type AgentCallRecord } from '../tools';

// The root entry must load without the MCP SDK: anything under it importing the SDK fails here.
vi.mock('@modelcontextprotocol/server', () => {
    throw new Error('the headless root imported @modelcontextprotocol/server');
});

const models = {
    notes: { read: true, write: true, delete: true, actions: ['archive'] },
    posts: { read: true },
};
const caller = (scopes: string[]): AgentCaller => ({ grant: grantFor(models, scopes) });
const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(respond: (request: Request) => Response = () => json({ data: [], pagination: {} })) {
    const requests: Request[] = [];
    const calls: AgentCallRecord[] = [];
    const tools = createAgentTools({
        origin: 'https://app.test',
        crud: async (request) => {
            requests.push(request);
            return respond(request);
        },
        action: async () => json({ ok: true, result: { done: true } }),
        onCall: async (_caller, record) => {
            calls.push(record);
            throw new Error('an audit failure never fails the call');
        },
    });
    return { tools, requests, calls };
}

describe('grantFor', () => {
    it('grants nothing without read, reads with it, and writes only where a model opts in and the token has write', () => {
        expect(grantFor(models, ['write'])).toEqual({ models: {} });
        const read = grantFor(models, ['read']);
        expect(read.models.notes).toEqual({ read: true, write: false, delete: false, actions: [] });
        const write = grantFor(models, ['read', 'write']);
        expect(write.models.notes).toEqual({ read: true, write: true, delete: true, actions: ['archive'] });
        expect(write.models.posts).toEqual({ read: true, write: false, delete: false, actions: [] });
    });
});

describe('createAgentTools', () => {
    it('offers each caller only the tools its grant allows, each listing only the models it may use', () => {
        const { tools } = setup();
        expect(tools.list(caller(['read'])).map((tool) => tool.name)).toEqual([
            'list_models',
            'describe_model',
            'query_records',
            'get_record',
        ]);
        const write = tools.list(caller(['read', 'write']));
        expect(write.map((tool) => tool.name)).toEqual(
            expect.arrayContaining(['create_record', 'delete_record', 'run_action']),
        );
        const create = write.find((tool) => tool.name === 'create_record')!;
        expect((create.inputSchema.properties as Record<string, { enum: string[] }>).model.enum).toEqual(['notes']);
        expect(create.annotations.readOnlyHint).toBe(false);
    });

    it('refuses a tool the caller was not offered, without touching the policy path', async () => {
        const { tools, requests } = setup();
        const result = await tools.call(caller(['read']), 'delete_record', { model: 'notes', id: 'n1' });
        expect(result.isError).toBe(true);
        expect(requests).toHaveLength(0);
    });

    it('turns a query into the model API request, and cuts long text in lists', async () => {
        const { tools, requests, calls } = setup(() =>
            json({ data: [{ id: 'n1', body: 'x'.repeat(900) }], pagination: { page: 1, totalPages: 3, total: 41 } }),
        );
        const result = await tools.call(caller(['read']), 'query_records', {
            model: 'notes',
            where: { status: 'draft' },
            search: ' plan ',
            orderBy: 'title',
            orderDirection: 'desc',
            limit: 10,
        });
        const url = new URL(requests[0].url);
        expect(url.pathname).toBe('/api/ottaorm/notes');
        expect(Object.fromEntries(url.searchParams)).toEqual({
            page: '1',
            perPage: '10',
            where: '{"status":"draft"}',
            search: 'plan',
            orderBy: 'title',
            orderDirection: 'desc',
        });
        const body = JSON.parse(result.text);
        expect(body).toMatchObject({ total: 41, hasMore: true });
        expect(body.records[0].body).toMatch(
            /^x{500}\.\.\. \[400 more characters; get_record returns the whole value\]$/,
        );
        expect(calls[0]).toMatchObject({ tool: 'query_records', model: 'notes', status: 200, rows: 1 });
        expect(calls[0].argumentKeys).toEqual(['limit', 'model', 'orderBy', 'orderDirection', 'search', 'where']);

        const tooMany = await tools.call(caller(['read']), 'query_records', { model: 'notes', limit: 51 });
        expect(tooMany.isError).toBe(true);
        expect(requests).toHaveLength(1);
    });

    it('cuts a JSON value past the cap, and leaves a small one as JSON', async () => {
        const content = { blocks: ['x'.repeat(30_000)] };
        const { tools } = setup(() => json({ id: 'n1', content, meta: { tags: ['a'] } }));
        const result = await tools.call(caller(['read']), 'get_record', { model: 'notes', id: 'n1' });
        const { record } = JSON.parse(result.text);
        const sent = JSON.stringify(content);
        expect(record.content).toBe(`${sent.slice(0, 20_000)}... [${sent.length - 20_000} more characters]`);
        expect(record.meta).toEqual({ tags: ['a'] });
    });

    it('answers a missing record as not found rather than an error, and passes the route’s refusal on', async () => {
        const { tools } = setup((request) =>
            request.url.endsWith('/n404')
                ? json({ error: 'Not found' }, 404)
                : json({ error: 'Forbidden', code: 'FORBIDDEN', hint: 'Ask an admin' }, 403),
        );
        const missing = await tools.call(caller(['read']), 'get_record', { model: 'notes', id: 'n404' });
        expect(missing.isError).toBe(false);
        expect(JSON.parse(missing.text)).toMatchObject({ found: false });
        const denied = await tools.call(caller(['read', 'write']), 'update_record', {
            model: 'notes',
            id: 'n1',
            data: {},
        });
        expect(denied.isError).toBe(true);
        expect(JSON.parse(denied.text)).toEqual({
            error: 'Forbidden',
            status: 403,
            code: 'FORBIDDEN',
            hint: 'Ask an admin',
        });
    });

    it('records a call that throws, and answers without the error’s own text', async () => {
        const { tools, calls } = setup(() => {
            throw new Error('D1_ERROR: no such column: posts.secret_sauce');
        });
        const result = await tools.call(caller(['read']), 'query_records', { model: 'notes' });
        expect(result.isError).toBe(true);
        expect(result.text).not.toContain('secret_sauce');
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ tool: 'query_records', model: 'notes', status: 500 });
    });

    it('records a ServiceError too, then lets the app’s own answer through', async () => {
        const { tools, calls } = setup(() => {
            throw new ServiceError('Security context temporarily unavailable', 503, {
                code: 'SECURITY_CONTEXT_UNAVAILABLE',
            });
        });
        await expect(tools.call(caller(['read']), 'get_record', { model: 'notes', id: 'n1' })).rejects.toMatchObject({
            status: 503,
        });
        expect(calls[0]).toMatchObject({ tool: 'get_record', status: 503 });
    });

    it("refuses the ids '.' and '..', which the URL parser would fold into a list read", async () => {
        const { tools, requests } = setup();
        for (const id of ['.', '..']) {
            const result = await tools.call(caller(['read']), 'get_record', { model: 'notes', id });
            expect(result.isError).toBe(true);
            expect(JSON.parse(result.text).error).toContain('not a record id');
        }
        expect(requests).toHaveLength(0);
    });

    it('refuses a model outside the grant, naming the ones it may use', async () => {
        const { tools } = setup();
        const postsOnly: AgentCaller = { grant: grantFor({ posts: { read: true } }, ['read']) satisfies AgentGrant };
        const result = await tools.call(postsOnly, 'query_records', { model: 'notes' });
        expect(result.isError).toBe(true);
        expect(JSON.parse(result.text)).toMatchObject({ models: ['posts'] });
    });
});

describe('the root entry', () => {
    it('stays headless: nothing it loads imports the MCP SDK', async () => {
        const root = await import('../index');
        expect(root.createAgentTools).toBe(createAgentTools);
        expect(root).not.toHaveProperty('createMcpPackage');
    });
});
