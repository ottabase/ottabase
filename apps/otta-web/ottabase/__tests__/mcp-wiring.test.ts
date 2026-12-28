// @vitest-environment node
/// <reference path="./node-sqlite.d.ts" />
// ============================================================
// Agent access (@ottabase/mcp), end to end through otta-web's own wiring: the real Worker fetch
// handler, the real package list, the real CRUD policy path and a real SQLite database. The
// official MCP client talks to `/api/mcp` with personal API keys; the same people also call the
// REST route with a session, so the two paths are compared row for row.
//
// The core runs in every app that keeps agent access, whatever `agentModels` lists. The blog
// (posts) and demo (todos) parts are marked, so `otta strip` takes them with their package.
// ============================================================

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/client/validators/cf-worker';
import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post } from '@ottabase/ottablog'; // otta:only ottablog
import { autoInit, CRUDHUB_DENYLIST } from '@ottabase/ottaorm';
import {
    Account,
    AuditLog,
    Authenticator,
    Organization,
    OrganizationMember,
    Role,
    User,
} from '@ottabase/ottaorm/models';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../cloudflare-worker';
import { invalidateMembershipCache, securityContextFor } from '../../worker/lib/auth-utils';
import { GENERIC_CRUD_ALLOWLIST } from '../../worker/routes/ottaorm-crud';
import { getOttabaseConfig } from '../config.loader';
import { getAllSchemas } from '../db/schemas-helper';
import { buildAppMigrations } from '../migrations';
import { Todo } from '../models/Todo'; // otta:only demo
import { packages } from '../packages';
import { apiKeys } from '../packages/apikeys';
import { agentModels, agentTools, type AgentPrincipal } from '../packages/mcp';
import { packages as registry } from '../registry';
import { memoryKv, sqliteD1 } from './sqlite-d1';

vi.mock('@ottabase/auth/backend', async () => {
    const actual = await vi.importActual<Record<string, unknown>>('@ottabase/auth/backend');
    // No cookie behind the session here, so what hands out keys and codes cannot ask how old it is
    return { ...actual, getSession: vi.fn(), sessionPredatesAccessEnd: vi.fn(async () => false) };
});

const ORIGIN = 'https://acme.test';
const MODELS = Object.keys(agentModels);
let env: CloudflareEnv;
let appId: string;
const keys: Record<string, string> = {};

/** One request through the Worker. */
async function call(path: string, init: RequestInit = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.body) headers.set('content-type', 'application/json');
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, { ...init, headers }), env, ctx);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, headers: response.headers, body };
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

/** The HTTP status `/api/mcp` answers a key with (authentication happens before any MCP exchange). */
const mcpStatus = async (key: string) =>
    (
        await call('/api/mcp', {
            method: 'POST',
            headers: { ...bearer(key), accept: 'application/json, text/event-stream' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        })
    ).status;

/** An MCP client that sends `key` as its bearer token, over the Worker's fetch handler. */
async function connect(key: string): Promise<Client> {
    const client = new Client({ name: 'mcp-wiring-test', version: '1.0.0' });
    await client.connect(
        new StreamableHTTPClientTransport(new URL(`${ORIGIN}/api/mcp`), {
            fetch: async (input, init) => {
                const headers = new Headers(init?.headers);
                headers.set('authorization', `Bearer ${key}`);
                const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
                return workerHandler.fetch!(new Request(input, { ...init, headers }), env, ctx);
            },
        }),
    );
    return client;
}

const parse = (result: { content?: unknown }) =>
    JSON.parse((result.content as Array<{ text: string }>).map((part) => part.text).join(''));

/** The session the REST route sees for `userId`: what getSession would build from the database. */
function signIn(userId: string, organizationId: string, permissions: string[], platformAdmin = false) {
    vi.mocked(getSession).mockResolvedValue({
        user: { id: userId, organizationId, roles: [], permissions, platformAdmin },
    } as never);
}

/** An in-process principal with a grant wider than the app's list, to reach the route's special cases. */
async function asAgent(userId: string, organizationId: string, models: AgentPrincipal['grant']['models']) {
    return {
        userId,
        securityContext: (await securityContextFor({ userId, organizationId }, env))!,
        grant: { models },
        via: 'assistant' as const,
    };
}
const WRITE = { read: true, write: true, delete: false, actions: [] };

async function role(name: string, permissions: string[]) {
    return (await Role.create({ name, permissions: JSON.stringify(permissions) } as never)) as Role;
}

async function person(id: string, memberships: Array<{ org: string; roleId: string; member?: 'member' | 'admin' }>) {
    const user = (await User.create({ id, email: `${id}@acme.test`, name: id } as never)) as User;
    for (const { org, roleId, member = 'member' } of memberships) {
        if (org !== 'system') {
            await OrganizationMember.create({
                userId: id,
                organizationId: org,
                role: member,
                status: 'active',
                joinedAt: Date.now(),
            } as never);
        }
        await user.assignRole(roleId, undefined, org);
    }
    return user;
}

// otta:begin ottablog
async function post(id: string, organizationId: string, userId: string, extra: Record<string, unknown> = {}) {
    await Post.create({
        id,
        title: `Post ${id}`,
        slug: id,
        content: { blocks: [{ type: 'paragraph', data: { text: 'Body' } }] },
        status: 'draft',
        organizationId,
        appId,
        userId,
        authorId: userId,
        ...extra,
    } as never);
}
// otta:end ottablog

const MEMBER = ['posts:read', 'posts:create', 'posts:update'];
const ADMIN = ['org:admin'];

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        OBCF_RATE_LIMITER_API_KEYS: { limit: async () => ({ success: true }) },
        OBCF_RATE_LIMITER_ASSISTANT: { limit: async () => ({ success: true }) },
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
    } as unknown as CloudflareEnv;
    appId = getOttabaseConfig(env).appId;
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    // Registers the models and RLS through the app's own path, as the first request would.
    await call('/api/health');

    for (const id of ['org-a', 'org-b']) {
        await Organization.create({
            id,
            name: id,
            slug: id,
            ownerId: 'nobody',
            status: 'active',
            plan: 'free',
        } as never);
    }
    const member = await role('test_member', MEMBER);
    const admin = await role('test_org_admin', [...MEMBER, ...ADMIN]);
    const owner = await role('test_platform_owner', ['*:*']);
    await person('ana', [{ org: 'org-a', roleId: String(member.get('id')) }]);
    await person('ben', [{ org: 'org-b', roleId: String(member.get('id')) }]);
    await person('cara', [{ org: 'org-a', roleId: String(admin.get('id')), member: 'admin' }]);
    // The platform owner: '*:*' from a SYSTEM grant, and an ordinary member of org-a.
    await person('pat', [
        { org: 'system', roleId: String(owner.get('id')) },
        { org: 'org-a', roleId: String(member.get('id')) },
    ]);

    // otta:begin ottablog
    await post('a-ana', 'org-a', 'ana');
    await post('a-cara', 'org-a', 'cara', { passwordHash: 'pbkdf2$secret', isProtected: true });
    await post('b-ben', 'org-b', 'ben');
    // otta:end ottablog
    // otta:begin demo
    for (const [id, userId] of [
        ['t-ana-1', 'ana'],
        ['t-ana-2', 'ana'],
        ['t-ben', 'ben'],
        ['t-pat', 'pat'],
    ]) {
        await Todo.create({ id, title: `Todo ${id}`, userId } as never);
    }
    // otta:end demo

    const issue = async (
        name: string,
        subject: { organizationId: string | null; userId: string | null },
        scopes: string[],
        app = appId,
    ) => (keys[name] = (await apiKeys.issue(env, { appId: app, ...subject }, { name, scopes })).key);
    await issue('ana', { organizationId: 'org-a', userId: 'ana' }, ['agent:read']);
    await issue('anaWrite', { organizationId: 'org-a', userId: 'ana' }, ['agent:read', 'agent:write']);
    await issue('ben', { organizationId: 'org-b', userId: 'ben' }, ['agent:read']);
    await issue('cara', { organizationId: 'org-a', userId: 'cara' }, ['agent:read', 'agent:write']);
    await issue('pat', { organizationId: 'org-a', userId: 'pat' }, ['agent:read', 'agent:write']);
    await issue('orgWide', { organizationId: 'org-a', userId: null }, ['agent:read']);
    await issue('ingestOnly', { organizationId: 'org-a', userId: 'ana' }, ['events:ingest']);
    await issue('plainRead', { organizationId: 'org-a', userId: 'ana' }, ['read', 'write']);
    await issue('star', { organizationId: 'org-a', userId: 'ana' }, ['*']);
    await issue('otherApp', { organizationId: 'org-a', userId: 'ana' }, ['agent:read'], 'another-app');
    await issue('noOrg', { organizationId: null, userId: 'ana' }, ['agent:read']);
}, 60_000);

afterEach(() => {
    delete (env as unknown as Record<string, unknown>).KILLSWITCH_READONLY_MODE;
    vi.useRealTimers();
});

describe('wiring and authentication', () => {
    it('is listed, and only exposes models generic CRUD allows', () => {
        expect(packages.has('mcp')).toBe(true);
        for (const model of MODELS) {
            expect(GENERIC_CRUD_ALLOWLIST.has(model)).toBe(true);
            expect(CRUDHUB_DENYLIST.has(model)).toBe(false);
        }
    });

    it('exposes only models whose rows are scoped to the caller: the organization, or the person where declared', async () => {
        const { globalRLS } = await import('@ottabase/ottaorm');
        // A probe context: enough for a custom filter to show which fields it scopes by.
        const probe = {
            userId: 'probe-user',
            organizationId: 'probe-org',
            appId,
            memberOrganizationIds: ['probe-org'],
            permissions: [],
            roles: [],
        } as never;
        for (const [model, access] of Object.entries(agentModels)) {
            const config = globalRLS.getPolicy(model);
            expect(config, `${model} has no row security policy`).toBeDefined();
            const { level, filter } = config!.policy;
            if (access.personal) {
                expect(level, `${model} is declared personal, so its rows must filter by user`).toBe('user');
            } else {
                const where = level === 'custom' ? (filter?.(probe) ?? {}) : {};
                const scoped = level === 'tenant' || JSON.stringify(where).includes('"organizationId"');
                expect(
                    scoped,
                    `${model} is not organization-scoped. An agent token is one person in ONE organization; ` +
                        `declare 'personal: true' only when the model's rows belong to the person themselves`,
                ).toBe(true);
            }
        }
    });

    it('answers no token with a 401 challenge, and never reads the session cookie', async () => {
        vi.mocked(getSession).mockClear();
        signIn('ana', 'org-a', MEMBER);
        const response = await call('/api/mcp', {
            method: 'POST',
            headers: { cookie: 'session=whatever', accept: 'application/json, text/event-stream' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        });
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toMatch(/^Bearer\b/);
        expect(getSession).not.toHaveBeenCalled();
    });

    it('refuses keys that cannot act as a person in this app', async () => {
        expect(await mcpStatus(keys.orgWide)).toBe(403);
        expect(await mcpStatus(keys.ingestOnly)).toBe(403);
        expect(await mcpStatus(keys.otherApp)).toBe(401);
        expect(await mcpStatus(keys.noOrg)).toBe(403);
        expect(await mcpStatus('ok_live_not-a-real-key-0000000000000000')).toBe(401);
    });

    it('serves a key minted through the HTTP key route with agent:read, the Agent access card path', async () => {
        signIn('ana', 'org-a', MEMBER);
        const minted = await call('/api/keys', {
            method: 'POST',
            body: JSON.stringify({ name: 'From the card', scopes: ['agent:read'], expiresAt: Date.now() + 86_400_000 }),
        });
        expect(minted.status).toBe(201);
        expect(await mcpStatus(minted.body.data.key)).toBe(200);
    });

    it("refuses keys without the agent scopes: 'read'/'write' and '*' were minted for something else", async () => {
        expect(await mcpStatus(keys.plainRead)).toBe(403);
        const star = await call('/api/mcp', {
            method: 'POST',
            headers: bearer(keys.star),
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        });
        expect(star.status).toBe(403);
        expect(JSON.stringify(star.body)).toContain('agent:read');
        expect((await call('/api/ottaorm/todos', { headers: bearer(keys.star) })).status).toBe(403); // otta:only demo
    });

    it('never lets a key act in the system organization, even for a member of it', async () => {
        // A membership row in 'system' would hand its platform grants ('*:*') to the key.
        await OrganizationMember.create({
            userId: 'pat',
            organizationId: 'system',
            role: 'member',
            status: 'active',
            joinedAt: Date.now(),
        } as never);
        await invalidateMembershipCache(env.OBCF_KV, 'pat');
        const key = (
            await apiKeys.issue(
                env,
                { appId, organizationId: 'system', userId: 'pat' },
                { name: 'sys', scopes: ['agent:read'] },
            )
        ).key;
        // A 403, not a 401: the key is real, its owner may not act there, and a 401 would only
        // send an MCP client into a reconnect loop.
        expect(await mcpStatus(key)).toBe(403);
        expect((await call('/api/ottaorm/organizations', { headers: bearer(key) })).body).toMatchObject({
            code: 'FORBIDDEN',
        });
    });

    it('answers 503 when membership cannot be resolved, on both routes', async () => {
        await invalidateMembershipCache(env.OBCF_KV, 'ana');
        const lookup = vi.spyOn(OrganizationMember, 'organizationIdsForUser').mockRejectedValue(new Error('D1 down'));
        try {
            expect(await mcpStatus(keys.ana)).toBe(503);
            const rest = await call('/api/ottaorm/organizations', { headers: bearer(keys.ana) });
            expect(rest).toMatchObject({ status: 503, body: { code: 'SECURITY_CONTEXT_UNAVAILABLE' } });
        } finally {
            lookup.mockRestore();
        }
    });

    it('answers 503 when the person or their roles cannot be loaded, never a silent downgrade', async () => {
        await invalidateMembershipCache(env.OBCF_KV, 'ana');
        const lookup = vi.spyOn(User, 'find').mockRejectedValue(new Error('D1 down'));
        try {
            const rest = await call('/api/ottaorm/organizations', { headers: bearer(keys.ana) });
            expect(rest).toMatchObject({ status: 503, body: { code: 'SECURITY_CONTEXT_UNAVAILABLE' } });
        } finally {
            lookup.mockRestore();
        }
    });

    it('refuses a JSON-RPC batch: one call per request, so the per-key limit counts every call', async () => {
        const before = ((await AuditLog.where({ userId: 'ana' })) as AuditLog[]).length;
        const message = (id: number) => ({
            jsonrpc: '2.0',
            id,
            method: 'tools/call',
            params: { name: 'list_models', arguments: {} },
        });
        const response = await call('/api/mcp', {
            method: 'POST',
            headers: { ...bearer(keys.ana), accept: 'application/json, text/event-stream' },
            body: `  ${JSON.stringify([message(1), message(2), message(3)])}`,
        });
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ jsonrpc: '2.0', error: { code: -32600 } });
        expect(response.headers.get('access-control-allow-origin')).toBe('*');
        expect(((await AuditLog.where({ userId: 'ana' })) as AuditLog[]).length).toBe(before);
    });

    it('holds a key to the organization’s two-factor policy, as a session is held', async () => {
        // Both answers are a 403; the body's code tells a working key (the policy path refusing a
        // model off the list) from a confined owner.
        const answer = async () => {
            const response = await call('/api/ottaorm/organizations', { headers: bearer(keys.ana) });
            return `${response.status} ${response.body?.code}`;
        };
        const WORKS = '403 CRUD_NOT_ALLOWED';
        const CONFINED = '403 FORBIDDEN';
        const policy = vi.spyOn(registry, 'secondFactorRequiredFrom');
        const factor = vi.spyOn(Authenticator, 'hasTwoFactor');
        try {
            // Not due yet: the key works.
            policy.mockResolvedValue(Date.now() + 60_000);
            expect(await answer()).toBe(WORKS);
            expect(factor).not.toHaveBeenCalled();
            // Due, and no second factor: refused on both routes, like a session confined to setup.
            policy.mockResolvedValue(Date.now() - 1);
            factor.mockResolvedValue(false);
            expect(await answer()).toBe(CONFINED);
            expect(await mcpStatus(keys.ana)).toBe(403);
            expect(policy).toHaveBeenLastCalledWith(expect.anything(), {
                userId: 'ana',
                organizationId: 'org-a',
                signInMethod: null,
            });
            // With one, it works again.
            factor.mockResolvedValue(true);
            expect(await answer()).toBe(WORKS);
            // Without one, but with a linked account the policy exempts (the organization's own
            // identity provider owns its MFA): the key works, as that person's session would.
            factor.mockResolvedValue(false);
            const accounts = vi.spyOn(Account, 'forUser').mockResolvedValue([{ get: () => 'sso:acme-idp' }] as never);
            policy.mockImplementation(async (_env, input) =>
                input.signInMethod === 'sso:acme-idp' ? null : Date.now() - 1,
            );
            expect(await answer()).toBe(WORKS);
            // A linked account the policy does not exempt changes nothing.
            policy.mockImplementation(async () => Date.now() - 1);
            expect(await answer()).toBe(CONFINED);
            accounts.mockRestore();
            // A policy that cannot be read is a 503, never "no policy".
            policy.mockRejectedValue(new Error('D1 down'));
            expect((await call('/api/ottaorm/organizations', { headers: bearer(keys.ana) })).status).toBe(503);
        } finally {
            policy.mockRestore();
            factor.mockRestore();
        }
    });

    it('answers 503 at /api/mcp with CORS headers, so a browser client can read it', async () => {
        await invalidateMembershipCache(env.OBCF_KV, 'ana');
        const lookup = vi.spyOn(OrganizationMember, 'organizationIdsForUser').mockRejectedValue(new Error('D1 down'));
        try {
            const response = await call('/api/mcp', {
                method: 'POST',
                headers: bearer(keys.ana),
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
            });
            expect(response.status).toBe(503);
            expect(response.headers.get('access-control-allow-origin')).toBe('*');
        } finally {
            lookup.mockRestore();
        }
    });

    it('leaves an Authorization header that is not one of its keys to the session', async () => {
        vi.mocked(getSession).mockClear();
        signIn('ana', 'org-a', MEMBER);
        const basic = await call('/api/ottaorm/organizations', { headers: { authorization: 'Basic dXNlcjpwYXNz' } });
        expect(getSession).toHaveBeenCalled();
        expect(basic.status).not.toBe(401);
    });

    it('kills a removed member’s key when the member routes invalidate the cache, and within its TTL otherwise', async () => {
        const removed = await person('dan', [
            { org: 'org-a', roleId: String((await Role.findByName('test_member'))!.get('id')) },
        ]);
        const key = (
            await apiKeys.issue(
                env,
                { appId, organizationId: 'org-a', userId: 'dan' },
                { name: 'dan', scopes: ['agent:read'] },
            )
        ).key;
        // A live key reaches the policy path (organizations is never on the agent list:
        // CRUD_NOT_ALLOWED); a removed member's key is the owner-confined 403, FORBIDDEN.
        const answer = async () => {
            const response = await call('/api/ottaorm/organizations', { headers: bearer(key) });
            return `${response.status} ${response.body?.code}`;
        };
        const LIVE = '403 CRUD_NOT_ALLOWED';
        const DEAD = '403 FORBIDDEN';
        expect(await answer()).toBe(LIVE);

        // Suspended without touching the cache: still served from it, until the TTL passes.
        const membership = (await OrganizationMember.first({ userId: 'dan', organizationId: 'org-a' }))!;
        await OrganizationMember.update(String(membership.get('id')), { status: 'suspended' } as never);
        expect(await answer()).toBe(LIVE);
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 301_000 });
        expect(await answer()).toBe(DEAD);
        vi.useRealTimers();

        // Back in (the member routes invalidate on every change), then removed the way they do it.
        await OrganizationMember.update(String(membership.get('id')), { status: 'active' } as never);
        await invalidateMembershipCache(env.OBCF_KV, String(removed.get('id')));
        expect(await answer()).toBe(LIVE);
        await OrganizationMember.update(String(membership.get('id')), { status: 'suspended' } as never);
        await invalidateMembershipCache(env.OBCF_KV, String(removed.get('id')));
        expect(await answer()).toBe(DEAD);
    });
});

describe.skipIf(!MODELS.length)('the MCP server (official client)', () => {
    it('offers a read key the four read tools, described the way the connector directories require', async () => {
        const client = await connect(keys.ana);
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toEqual([
            'list_models',
            'describe_model',
            'query_records',
            'get_record',
        ]);
        for (const tool of tools) {
            expect(tool.title ?? tool.annotations?.title).toBeTruthy();
            expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
            expect(tool.description!.length).toBeGreaterThan(40);
            expect(tool.inputSchema.type).toBe('object');
        }
        const models = parse(await client.callTool({ name: 'list_models', arguments: {} }));
        expect(models.models.map((m: { model: string }) => m.model)).toEqual([...MODELS].sort());
        await client.close();
    });

    it('writes one audit row per call, without argument values', async () => {
        const client = await connect(keys.ana);
        await client.callTool({ name: 'query_records', arguments: { model: MODELS[0], search: 'zebra-crossing' } });
        const rows = (await AuditLog.where({ action: 'agent:query_records', userId: 'ana' })) as AuditLog[];
        expect(rows).toHaveLength(1);
        const metadata = (rows[0].toJson() as { metadata: Record<string, unknown> }).metadata;
        expect(metadata).toMatchObject({ via: 'mcp', tool: 'query_records', argumentKeys: ['model', 'search'] });
        expect(JSON.stringify(metadata)).not.toContain('zebra');
        await client.close();
    });

    it('returns the same rows through REST with a session and through query_records with that user’s key', async () => {
        signIn('ana', 'org-a', MEMBER);
        for (const model of MODELS) expect(await viaMcp(keys.ana, model)).toEqual(await viaRest(model));
        expect(await viaMcp(keys.ana, 'todos')).toEqual(['t-ana-1', 't-ana-2']); // otta:only demo
    });

    it('never returns another organization’s rows, for every exposed model', async () => {
        for (const model of MODELS) {
            expect((await viaMcp(keys.ana, model)).some((id) => id.includes('ben') || id.startsWith('b-'))).toBe(false);
            expect((await viaMcp(keys.ben, model)).some((id) => id.includes('ana') || id.startsWith('a-'))).toBe(false);
        }
    });
});

async function viaRest(model: string) {
    const response = await call(`/api/ottaorm/${model}?perPage=50`);
    expect(response.status).toBe(200);
    return (response.body.data as Array<{ id: string }>).map((row) => row.id).sort();
}

async function viaMcp(key: string, model: string) {
    const client = await connect(key);
    const result = parse(await client.callTool({ name: 'query_records', arguments: { model, limit: 50 } }));
    await client.close();
    return (result.records as Array<{ id: string }>).map((row) => row.id).sort();
}

// otta:begin ottaai
describe.skipIf(!MODELS.length)('the in-app assistant (POST /api/ai/assistant)', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('answers through the agent tools, read only, as the signed-in person in their organization', async () => {
        // The provider (OpenAI through the AI Gateway): first it asks for a tool, then it answers.
        const outbound: Array<Record<string, any>> = [];
        const replies = [
            {
                choices: [
                    {
                        message: {
                            role: 'assistant',
                            content: null,
                            tool_calls: [
                                {
                                    id: 'call_1',
                                    type: 'function',
                                    function: {
                                        name: 'query_records',
                                        arguments: JSON.stringify({ model: MODELS[0] }),
                                    },
                                },
                            ],
                        },
                        finish_reason: 'tool_calls',
                    },
                ],
                usage: { prompt_tokens: 40, completion_tokens: 8 },
            },
            {
                choices: [{ message: { role: 'assistant', content: 'You have two.' }, finish_reason: 'stop' }],
                usage: { prompt_tokens: 90, completion_tokens: 4 },
            },
        ];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (_url: string, init: RequestInit) => {
                outbound.push(JSON.parse(String(init.body)));
                return new Response(JSON.stringify(replies[outbound.length - 1]), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                });
            }),
        );
        Object.assign(env, {
            AI_CREDENTIAL_SECRET: 'dGVzdC1tYXN0ZXItc2VjcmV0LWZvci1vdHRhYWktMzJieXRlcy1taW5pbXVt',
            CLOUDFLARE_ACCOUNT_ID: 'acct-test',
            CFAI_GATEWAY_NAME: 'gw-test',
            CFAI_GATEWAY_TOKEN: 'cf-aig-token',
            OTTAAI_PLATFORM_PROVIDER: 'openai',
            OTTAAI_PLATFORM_MODEL: 'gpt-4o-mini',
            CFAI_OPENAI_API_KEY: 'sk-platform-key-0123456789',
        });
        signIn('ana', 'org-a', MEMBER);

        const response = await call('/api/ai/assistant', {
            method: 'POST',
            body: JSON.stringify({ prompt: 'How many do I have?' }),
        });
        expect(response.status).toBe(200);
        // `usage` is both model calls added up, not the last one alone.
        expect(response.body).toMatchObject({
            text: 'You have two.',
            tools: ['query_records'],
            usage: { input: 130, output: 12 },
        });

        // Read tools only, and the tool result the model saw is the person's own rows.
        expect(outbound[0].tools.map((tool: { function: { name: string } }) => tool.function.name)).toEqual([
            'list_models',
            'describe_model',
            'query_records',
            'get_record',
        ]);
        const toolResult = outbound[1].messages.find((message: { role: string }) => message.role === 'tool');
        expect(toolResult.tool_call_id).toBe('call_1');
        const ids = JSON.parse(toolResult.content).records.map((row: { id: string }) => row.id);
        expect(ids.some((id: string) => id.includes('ben') || id.startsWith('b-'))).toBe(false);
        const audit = (await AuditLog.where({ action: 'agent:query_records', userId: 'ana' })) as AuditLog[];
        expect(audit.map((row) => (row.toJson() as { metadata: { via: string } }).metadata.via)).toContain('assistant');
    });

    it('does not pass a reply that was cut off as an answer', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(
                        JSON.stringify({
                            choices: [{ message: { role: 'assistant', content: 'You have' }, finish_reason: 'length' }],
                            usage: { prompt_tokens: 40, completion_tokens: 4096 },
                        }),
                        { status: 200, headers: { 'content-type': 'application/json' } },
                    ),
            ),
        );
        signIn('cara', 'org-a', [...MEMBER, ...ADMIN]);
        const response = await call('/api/ai/assistant', {
            method: 'POST',
            body: JSON.stringify({ prompt: 'How many?' }),
        });
        expect(response).toMatchObject({ status: 502, body: { code: 'INVALID_RESPONSE' } });
        // The actionable text reaches the person; buildApiError must not mask it to "Bad gateway".
        expect(response.body.error).toContain('cut off');
    });

    it('rate limits by its binding after validation: a refused slot is a 429 before any provider call, a 400 spends none', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const binding = (env as unknown as Record<string, { limit: () => Promise<{ success: boolean }> }>)
            .OBCF_RATE_LIMITER_ASSISTANT;
        const original = binding.limit;
        const limit = vi.fn(async () => ({ success: false }));
        binding.limit = limit;
        try {
            signIn('ana', 'org-a', MEMBER);
            const refused = await call('/api/ai/assistant', { method: 'POST', body: JSON.stringify({ prompt: 'hi' }) });
            expect(refused.status).toBe(429);
            expect(fetchSpy).not.toHaveBeenCalled();
            // A request that fails validation never reaches the limiter: a 400 must not spend a slot.
            const tooLong = await call('/api/ai/assistant', {
                method: 'POST',
                body: JSON.stringify({ prompt: 'x'.repeat(4_001) }),
            });
            expect(tooLong.status).toBe(400);
            expect(limit).toHaveBeenCalledTimes(1);
        } finally {
            binding.limit = original;
        }
    });

    it('ends the question as the 5xx a tool threw, never as a model-written apology over a failing store', async () => {
        const { assistantToolExecutor } = await import('../../worker/routes/ai');
        const { ServiceError } = await import('@ottabase/utils/http-errors');
        const aborter = new AbortController();
        const failing = {
            call: async () => {
                throw new ServiceError('Security context temporarily unavailable', 503, {
                    code: 'SECURITY_CONTEXT_UNAVAILABLE',
                });
            },
        };
        const executor = assistantToolExecutor(failing, {}, aborter);
        const outcome = await executor.execute({ name: 'query_records', arguments: {} });
        // The loop is stopped and the refusal remembered; the route throws it after the run.
        expect(outcome.isError).toBe(true);
        expect(aborter.signal.aborted).toBe(true);
        expect(executor.failure()?.status).toBe(503);

        // An ordinary throw is not swallowed into that path: the loop's own handling keeps it.
        const plain = assistantToolExecutor(
            {
                call: async () => {
                    throw new Error('boom');
                },
            },
            {},
            new AbortController(),
        );
        await expect(plain.execute({ name: 'x', arguments: {} })).rejects.toThrow('boom');
        expect(plain.failure()).toBeUndefined();
    });

    it('takes one question, never a transcript from the browser', async () => {
        signIn('ana', 'org-a', MEMBER);
        const tooLong = await call('/api/ai/assistant', {
            method: 'POST',
            body: JSON.stringify({ prompt: 'x'.repeat(4_001) }),
        });
        expect(tooLong.status).toBe(400);
        const viaComplete = await call('/api/ai/complete', {
            method: 'POST',
            body: JSON.stringify({ task: 'agent', prompt: 'hi' }),
        });
        expect(viaComplete.status).toBe(400);
    });
});
// otta:end ottaai

describe('the route’s own rules hold for an agent', () => {
    it('strips an organization’s plan and status from an admin’s update', async () => {
        const tools = agentTools(env, new Request(`${ORIGIN}/api/mcp`));
        const cara = await asAgent('cara', 'org-a', { organizations: WRITE });
        await tools.call(cara, 'update_record', {
            model: 'organizations',
            id: 'org-a',
            data: { plan: 'enterprise', name: 'Org A' },
        });
        const org = (await Organization.find('org-a'))!;
        expect(org.get('name')).toBe('Org A');
        expect(org.get('plan')).toBe('free');
    });

    // otta:begin ottablog
    it('keeps the publish gate and the taxonomy gate', async () => {
        const tools = agentTools(env, new Request(`${ORIGIN}/api/mcp`));
        const ana = await asAgent('ana', 'org-a', { posts: WRITE, categories: WRITE });
        const publish = await tools.call(ana, 'update_record', {
            model: 'posts',
            id: 'a-ana',
            data: { status: 'published' },
        });
        expect(publish.isError).toBe(true);
        expect(JSON.parse(publish.text)).toMatchObject({ status: 403 });
        const taxonomy = await tools.call(ana, 'create_record', {
            model: 'categories',
            data: { name: 'News', slug: 'news' },
        });
        expect(JSON.parse(taxonomy.text)).toMatchObject({ status: 403 });
    });
    // otta:end ottablog
});

describe('the REST route with a key, and the OpenAPI document', () => {
    it('refuses a key a model the list does not name', async () => {
        const unlisted = await call('/api/ottaorm/organizations', { headers: bearer(keys.ana) });
        expect(unlisted).toMatchObject({ status: 403, body: { code: 'CRUD_NOT_ALLOWED' } });
    });

    it.skipIf(!MODELS.length)('writes one audit row per keyed REST call, from the path alone', async () => {
        const action = 'agent:rest:get';
        const before = ((await AuditLog.where({ action, userId: 'ben' })) as AuditLog[]).length;
        const response = await call(`/api/ottaorm/${MODELS[0]}?search=zebra-crossing&perPage=5`, {
            headers: bearer(keys.ben),
        });
        expect(response.status).toBe(200);
        const rows = (await AuditLog.where({ action, userId: 'ben' })) as AuditLog[];
        expect(rows).toHaveLength(before + 1);
        const row = rows[rows.length - 1].toJson() as { resourceType: string; metadata: Record<string, unknown> };
        expect(row.resourceType).toBe(MODELS[0]);
        expect(row.metadata).toMatchObject({ via: 'rest', tool: 'rest:get', httpStatus: 200 });
        // The query string never lands in the row: the path alone is recorded.
        expect(JSON.stringify(row.metadata)).not.toContain('zebra');
    });

    it('documents every model a key may call, never a hidden field, and real rows hold to it', async () => {
        const spec = await call('/api/openapi.json');
        expect(spec.status).toBe(200);
        expect(spec.body.openapi).toBe('3.1.0');
        expect(Object.keys(spec.body.paths).sort()).toEqual(
            MODELS.flatMap((model) => [`/api/ottaorm/${model}`, `/api/ottaorm/${model}/{id}`]).sort(),
        );
        expect(JSON.stringify(spec.body)).not.toContain('passwordHash');

        const validator = new CfWorkerJsonSchemaValidator({ shortcircuit: false });
        const holds = (schema: string, row: unknown) => {
            const result = validator.getValidator(spec.body.components.schemas[schema])(row);
            expect(result.valid, `${schema}: ${result.errorMessage ?? ''}`).toBe(true);
        };
        // otta:begin ottablog
        expect(spec.body.paths['/api/ottaorm/posts'].post).toBeUndefined();
        expect(spec.body.paths['/api/ottaorm/posts/{id}'].patch).toBeUndefined();
        const list = await call('/api/ottaorm/posts', { headers: bearer(keys.cara) });
        expect(list.body).toMatchObject({ data: expect.any(Array), pagination: expect.any(Object) });
        for (const row of list.body.data) holds('Posts', row);
        const one = await call('/api/ottaorm/posts/a-ana', { headers: bearer(keys.cara) });
        expect(one.body.id).toBe('a-ana');
        holds('Posts', one.body);
        // otta:end ottablog
        // otta:begin demo
        expect(spec.body.paths['/api/ottaorm/todos/{id}'].delete).toBeDefined();
        for (const row of (await call('/api/ottaorm/todos', { headers: bearer(keys.ana) })).body.data)
            holds('Todos', row);
        // A create names only what the caller writes: RLS stamps the owner.
        expect(spec.body.components.schemas.TodosCreate.required).toEqual(['title']);
        expect(spec.body.components.schemas.TodosCreate.properties.userId).toBeUndefined();
        // otta:end demo
    });
});

// otta:begin demo
describe('todos: writes through the agent paths', () => {
    it('serves a key the todos it owns, and refuses a read key every write path the document lists', async () => {
        const todos = await call('/api/ottaorm/todos', { headers: bearer(keys.ana) });
        expect(todos.body.data.map((row: { id: string }) => row.id).sort()).toEqual(['t-ana-1', 't-ana-2']);
        for (const [path, method] of [
            ['/api/ottaorm/todos', 'POST'],
            ['/api/ottaorm/todos/t-ana-1', 'PATCH'],
            ['/api/ottaorm/todos/t-ana-1', 'DELETE'],
        ]) {
            const response = await call(path, {
                method,
                headers: bearer(keys.ana),
                body: method === 'DELETE' ? undefined : '{}',
            });
            expect(response.status).toBe(403);
        }
    });

    it('offers write tools only to a key with the write scope, and they act as the key’s owner', async () => {
        const client = await connect(keys.anaWrite);
        const names = (await client.listTools()).tools.map((tool) => tool.name);
        expect(names).toEqual(expect.arrayContaining(['create_record', 'update_record', 'delete_record']));
        const created = await client.callTool({
            name: 'create_record',
            arguments: { model: 'todos', data: { title: 'From an agent' } },
        });
        const record = parse(created).record;
        expect(record).toMatchObject({ title: 'From an agent', userId: 'ana' });
        const updated = await client.callTool({
            name: 'update_record',
            arguments: { model: 'todos', id: record.id, data: { completed: true } },
        });
        expect(parse(updated).record.completed).toBe(true);
        const deleted = await client.callTool({ name: 'delete_record', arguments: { model: 'todos', id: record.id } });
        expect(parse(deleted)).toMatchObject({ deleted: true });
        await client.close();
    });

    it('in read-only mode refuses writes and still serves reads', async () => {
        (env as unknown as Record<string, unknown>).KILLSWITCH_READONLY_MODE = 'true';
        const client = await connect(keys.anaWrite);
        const write = await client.callTool({
            name: 'create_record',
            arguments: { model: 'todos', data: { title: 'x' } },
        });
        expect(write.isError).toBe(true);
        expect(parse(write)).toMatchObject({ code: 'READONLY_MODE' });
        const read = await client.callTool({ name: 'query_records', arguments: { model: 'todos' } });
        expect(read.isError).toBeFalsy();
        await client.close();
    });
});
// otta:end demo

// otta:begin ottablog
describe('posts: reads, hidden fields, row actions', () => {
    it('lists, describes and reads, with hidden fields never leaving', async () => {
        const client = await connect(keys.cara);
        const described = parse(await client.callTool({ name: 'describe_model', arguments: { model: 'posts' } }));
        expect(described.fields.properties.title).toBeDefined();
        expect(described.fields.properties.passwordHash).toBeUndefined();
        expect(described.actions.map((a: { key: string }) => a.key)).toEqual(['feature', 'unfeature']);

        const listed = parse(await client.callTool({ name: 'query_records', arguments: { model: 'posts' } }));
        expect(listed.records.map((r: { id: string }) => r.id).sort()).toEqual(['a-ana', 'a-cara']);
        expect(JSON.stringify(listed)).not.toContain('passwordHash');

        const one = parse(await client.callTool({ name: 'get_record', arguments: { model: 'posts', id: 'a-cara' } }));
        expect(one).toMatchObject({ found: true, record: { id: 'a-cara' } });
        expect(one.record.passwordHash).toBeUndefined();

        const missing = await client.callTool({ name: 'get_record', arguments: { model: 'posts', id: 'b-ben' } });
        expect(missing.isError).toBeFalsy();
        expect(parse(missing)).toMatchObject({ found: false });
        await client.close();
    });

    it('refuses a filter, a sort or a lookup on a field it does not describe, on both routes', async () => {
        const client = await connect(keys.cara);
        for (const args of [
            { model: 'posts', where: { passwordHash: { $null: false } } },
            { model: 'posts', where: { $or: [{ title: 'x' }, { passwordHash: 'x' }] } },
            { model: 'posts', orderBy: 'passwordHash' },
        ]) {
            const result = await client.callTool({ name: 'query_records', arguments: args });
            expect(result.isError).toBe(true);
            expect(parse(result)).toMatchObject({ code: 'VALIDATION_ERROR' });
        }
        await client.close();
        const where = encodeURIComponent('{"passwordHash":{"$null":false}}');
        expect((await call(`/api/ottaorm/posts?where=${where}`, { headers: bearer(keys.cara) })).status).toBe(400);
    });

    it('gives a platform owner’s key no more than an organization member’s', async () => {
        // Their session sees every post in org-a (platform authority); their key sees their own.
        signIn('pat', 'org-a', ['*:*', ...MEMBER], true);
        expect(await viaRest('posts')).toEqual(['a-ana', 'a-cara']);
        expect(await viaMcp(keys.pat, 'posts')).toEqual([]);
        expect(await viaMcp(keys.ana, 'posts')).toEqual(['a-ana']);
    });

    it('refuses a write to a read-only model even when a client sends one', async () => {
        const client = await connect(keys.cara);
        const refused = await client.callTool({
            name: 'run_action',
            arguments: { model: 'posts', id: 'a-ana', action: 'delete' },
        });
        expect(refused.isError).toBe(true);
        await client.close();
        expect(
            (
                await call('/api/ottaorm/posts/a-ana', {
                    method: 'PATCH',
                    headers: bearer(keys.cara),
                    body: '{"title":"x"}',
                })
            ).status,
        ).toBe(403);
    });

    it('runs a listed row action for an organization admin, and refuses it for a member', async () => {
        const cara = await connect(keys.cara);
        const ran = await cara.callTool({
            name: 'run_action',
            arguments: { model: 'posts', id: 'a-ana', action: 'feature' },
        });
        expect(parse(ran)).toMatchObject({ action: 'feature' });
        expect((await Post.find('a-ana'))!.get('isFeatured')).toBe(true);
        const again = await cara.callTool({
            name: 'run_action',
            arguments: { model: 'posts', id: 'a-ana', action: 'feature' },
        });
        expect(parse(again)).toMatchObject({ code: 'ACTION_NOT_APPLICABLE' });
        await cara.close();

        const ana = await connect(keys.anaWrite);
        const denied = await ana.callTool({
            name: 'run_action',
            arguments: { model: 'posts', id: 'a-ana', action: 'unfeature' },
        });
        expect(denied.isError).toBe(true);
        expect(parse(denied)).toMatchObject({ status: 403 });
        await ana.close();
    });

    // Last in the file on purpose: it plants posts the counting tests above must not see.
    it('confines a key to the one organization it was issued in, even for a member of several', async () => {
        const memberRole = (await Role.findByName('test_member'))!;
        await person('eve', [
            { org: 'org-a', roleId: String(memberRole.get('id')) },
            { org: 'org-b', roleId: String(memberRole.get('id')) },
        ]);
        await post('a-eve', 'org-a', 'eve');
        await post('b-eve', 'org-b', 'eve');
        const key = (
            await apiKeys.issue(
                env,
                { appId, organizationId: 'org-a', userId: 'eve' },
                { name: 'eve', scopes: ['agent:read'] },
            )
        ).key;
        // Eve's own org-b post stays invisible to her org-a key, through both doors.
        expect(await viaMcp(key, 'posts')).toEqual(['a-eve']);
        const rest = await call('/api/ottaorm/posts?perPage=50', { headers: bearer(key) });
        expect((rest.body.data as Array<{ id: string }>).map((row) => row.id)).toEqual(['a-eve']);
    });
});
// otta:end ottablog
