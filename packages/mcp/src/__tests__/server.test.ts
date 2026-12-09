// ============================================================
// The `/api/mcp` request handler, without the app: what reaches the SDK and what never does
// ============================================================

import { describe, expect, it } from 'vitest';
import { createAgentTools, grantFor } from '../index';
import { createMcpFetch } from '../server';

const CALLER = { grant: grantFor({ posts: { read: true } }, ['read']) };

function makeFetch() {
    return createMcpFetch<Record<string, never>, typeof CALLER>({
        authenticate: async () => CALLER,
        tools: () => createAgentTools({ crud: async () => new Response(null, { status: 404 }) }),
    });
}

function post(body: string): Request {
    return new Request('https://app.example/api/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body,
    });
}

describe('createMcpFetch', () => {
    it('refuses subscriptions/listen before the SDK opens a stream, echoing the id', async () => {
        const serve = makeFetch();
        const response = await serve(
            post(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'subscriptions/listen' })),
            {},
        );
        expect(response.status).toBe(400);
        expect(response.headers.get('content-type') ?? '').not.toContain('text/event-stream');
        const body = (await response.json()) as { id: number; error: { code: number; message: string } };
        expect(body.id).toBe(7);
        expect(body.error.code).toBe(-32601);
    });

    it('still serves an ordinary message, and lets the SDK answer malformed JSON itself', async () => {
        const serve = makeFetch();
        const initialize = await serve(
            post(
                JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'initialize',
                    params: {
                        protocolVersion: '2025-06-18',
                        capabilities: {},
                        clientInfo: { name: 'test', version: '0' },
                    },
                }),
            ),
            {},
        );
        expect(initialize.status).toBe(200);
        const malformed = await serve(post('{ not json'), {});
        // The SDK's own parse error, not this layer's refusal and not a hung stream.
        expect(malformed.status).toBeGreaterThanOrEqual(400);
        const body = (await malformed.json()) as { error: { code: number } };
        expect(body.error.code).toBe(-32700);
    });

    it('refuses a batch with one authenticated unit of work', async () => {
        const serve = makeFetch();
        const response = await serve(post('[{"jsonrpc":"2.0","id":1,"method":"tools/list"}]'), {});
        expect(response.status).toBe(400);
        const body = (await response.json()) as { error: { code: number } };
        expect(body.error.code).toBe(-32600);
    });
});
