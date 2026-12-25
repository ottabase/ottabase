// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/admin-guard', () => ({ requireAdminAccess: async () => ({ user: { id: 'owner' } }) }));
vi.mock('../../../ottabase/queue', () => ({ incrementDispatchStats: vi.fn() }));
vi.mock('@ottabase/queue', () => ({ dispatch: vi.fn(), dispatchBatch: vi.fn() }));

import { handleCloudflareQueue } from '../cloudflare-queue';

/** KV as the runtime has it: names in order, text in, JSON out when asked for. */
function namespace(entries: Record<string, unknown>) {
    const store = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
    return {
        list: async () => ({ keys: [...store.keys()].sort().map((name) => ({ name })), list_complete: true }),
        get: async (key: string, options?: string | { type?: string }) => {
            const text = store.get(key) ?? null;
            const type = typeof options === 'string' ? options : options?.type;
            return text !== null && type === 'json' ? JSON.parse(text) : text;
        },
    };
}

const recent = async (entries: Record<string, unknown>) => {
    const url = new URL('https://app.test/api/cloudflare/queues');
    const env = { OBCF_KV: namespace(entries) } as never;
    const response = await handleCloudflareQueue({ request: new Request(url), env, url } as never);
    return ((await response.json()) as { messages: { action: string }[] }).messages;
};

describe('GET /api/cloudflare/queues', () => {
    it('lists what was sent, the newest first, and the newest twenty of many', async () => {
        const sent = Object.fromEntries(
            Array.from({ length: 25 }, (_, index) => [
                `queue:message:${1_790_000_000_000 + index}`,
                { action: `job-${index}`, sentAt: 1_790_000_000_000 + index },
            ]),
        );
        const messages = await recent(sent);
        expect(messages.map((message) => message.action)).toEqual(
            Array.from({ length: 20 }, (_, index) => `job-${24 - index}`),
        );
    });

    it('is empty when nothing was sent', async () => {
        expect(await recent({})).toEqual([]);
    });
});
