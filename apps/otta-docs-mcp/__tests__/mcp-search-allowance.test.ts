// ============================================================
// AI Search queries caused by `/mcp` are bounded
// ============================================================
// `search_docs` on `/mcp` runs the same metered AI Search query as `/api/search`, and `/mcp`
// has no per-address limit and accepts JSON-RPC batches of up to 100 calls. So those queries draw
// on one shared allowance (`MCP_SEARCH_LIMIT`, one key for every caller, per Cloudflare location): past it
// `search_docs` answers from the keyword index, and a batch cannot multiply queries past it.
//
// The fake limiter counts per key, as Cloudflare does, and every call comes from a different
// address, so a per-address key would not bound them (Claude's traffic shares one address range,
// and an abuser rotates). The env resolves every limiter binding to the same counting fake.
// AI Search and the limiters are faked; the routes, the MCP handler and `searchDocs` are real.
// ============================================================

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../worker/app';
import type { DocsEnv } from '../worker/env';
import { corpus } from './fixture';

const ORIGIN = 'https://mcp.test';
const BUDGET = 3;

/** AI Search always answers with the queue page, so its hits are told apart from the keyword index's. */
function fakeAiSearch() {
    const instance = {
        search: vi.fn(async () => ({
            search_query: 'q',
            chunks: [
                {
                    id: 'packages/queue/README.md#0',
                    type: 'text',
                    score: 0.7,
                    text: '## Retry\n\nA failed job is retried with exponential backoff.',
                    item: { key: 'packages/queue/README.md', metadata: { kind: 'package' } },
                },
            ],
        })),
        chatCompletions: vi.fn(),
    };
    return { namespace: { get: vi.fn(() => instance) } as any, instance };
}

/** A rate limiter as Cloudflare's: each key may pass `allowance` times, then is refused. */
function countingLimiter(allowance: number) {
    const used = new Map<string, number>();
    return {
        limit: vi.fn(async ({ key }: { key: string }) => {
            const n = (used.get(key) ?? 0) + 1;
            used.set(key, n);
            return { success: n <= allowance };
        }),
    };
}

/** The production bindings, with any binding the app does not name today resolving to the budget. */
function budgetEnv(allowance = BUDGET) {
    const ai = fakeAiSearch();
    const budget = countingLimiter(allowance);
    const known: Record<string, unknown> = { DOCS_SEARCH: ai.namespace, SEARCH_LIMIT: budget, ASK_LIMIT: budget };
    const env = new Proxy(known, {
        get: (target, prop) =>
            typeof prop !== 'string' || prop in target || prop === 'then' || prop === 'toJSON'
                ? Reflect.get(target, prop)
                : budget,
    }) as DocsEnv;
    return { env, ai, budget };
}

let address = 0;
const nextAddress = () => `198.51.100.${(address++ % 250) + 1}`;

/** The official client against the real app; every HTTP request comes from a different address. */
async function connect(app: ReturnType<typeof createApp>, env: DocsEnv) {
    const client = new Client({ name: 'otta-docs-mcp-test', version: '1.0.0' });
    await client.connect(
        new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
            fetch: (input, init) => {
                const request = new Request(input, init);
                request.headers.set('CF-Connecting-IP', nextAddress());
                return app(request, env);
            },
        }),
    );
    return client;
}

const textOf = (result: { content?: unknown }) =>
    (result.content as Array<{ text: string }>).map((part) => part.text).join('\n');

describe('search_docs over /mcp is bounded', () => {
    it('does not query AI Search once per call past the budget', async () => {
        const app = createApp(corpus);
        const { env, ai } = budgetEnv();
        const client = await connect(app, env);
        for (let i = 0; i < 20; i++) {
            const result = await client.callTool({ name: 'search_docs', arguments: { query: 'row level security' } });
            expect(result.isError).toBeFalsy();
        }
        await client.close();
        expect(ai.instance.search.mock.calls.length).toBeLessThanOrEqual(BUDGET);
    });

    it('does not let one JSON-RPC batch of 100 calls run 100 AI Search queries', async () => {
        const app = createApp(corpus);
        const { env, ai } = budgetEnv();
        const batch = Array.from({ length: 100 }, (_, i) => ({
            jsonrpc: '2.0',
            id: i + 1,
            method: 'tools/call',
            params: { name: 'search_docs', arguments: { query: 'row level security' } },
        }));
        const response = await app(
            new Request(`${ORIGIN}/mcp`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    accept: 'application/json, text/event-stream',
                    'mcp-protocol-version': '2025-06-18',
                    'CF-Connecting-IP': nextAddress(),
                },
                body: JSON.stringify(batch),
            }),
            env,
        );
        await response.text(); // the reply streams; every call has run once it is read
        // The batch is really processed (the server accepts batches), so it spends the whole budget and
        // no more. Exactly BUDGET, not "at most": a batch refused outright would prove nothing here.
        expect(response.status).toBe(200);
        expect(ai.instance.search.mock.calls.length, `batch answered ${response.status}`).toBe(BUDGET);
    });

    it('still answers from the keyword index once the budget is spent', async () => {
        const app = createApp(corpus);
        const { env, ai } = budgetEnv();
        const client = await connect(app, env);
        for (let i = 0; i < BUDGET + 2; i++) {
            await client.callTool({ name: 'search_docs', arguments: { query: 'row level security' } });
        }
        const before = ai.instance.search.mock.calls.length;
        const result = await client.callTool({ name: 'search_docs', arguments: { query: 'row level security' } });
        await client.close();
        expect(ai.instance.search.mock.calls.length).toBe(before); // no query once spent
        expect(result.isError).toBeFalsy();
        const text = textOf(result);
        expect(text).toContain('id: packages/ottaorm/README.md'); // the keyword index's answer
        expect(text).not.toContain('id: packages/queue/README.md'); // not AI Search's
    });
});

describe('controls that must stay green', () => {
    it('/api/search is still limited per address', async () => {
        const app = createApp(corpus);
        const limiter = countingLimiter(1);
        const env: DocsEnv = { SEARCH_LIMIT: limiter as any };
        const from = (ip: string) =>
            app(new Request(`${ORIGIN}/api/search?q=retry`, { headers: { 'CF-Connecting-IP': ip } }), env);
        expect((await from('203.0.113.9')).status).toBe(200);
        expect((await from('203.0.113.9')).status).toBe(429);
        expect((await from('203.0.113.10')).status).toBe(200);
        expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.9' });
    });

    it('a single search_docs call within budget uses AI Search', async () => {
        const app = createApp(corpus);
        const { env, ai } = budgetEnv();
        const client = await connect(app, env);
        const result = await client.callTool({ name: 'search_docs', arguments: { query: 'row level security' } });
        await client.close();
        expect(ai.instance.search).toHaveBeenCalledTimes(1);
        expect(textOf(result)).toContain('id: packages/queue/README.md');
    });

    it('get_doc and list_docs are not limited, even with the budget spent', async () => {
        const app = createApp(corpus);
        const { env } = budgetEnv(0);
        const client = await connect(app, env);
        for (let i = 0; i < 20; i++) {
            const doc = await client.callTool({ name: 'get_doc', arguments: { id: 'packages/queue/README.md' } });
            expect(doc.isError).toBeFalsy();
            expect(textOf(doc)).toContain('Retry');
            const list = await client.callTool({ name: 'list_docs', arguments: {} });
            expect(list.isError).toBeFalsy();
            expect(textOf(list)).toContain('packages/ottaorm/README.md');
        }
        await client.close();
    });
});
