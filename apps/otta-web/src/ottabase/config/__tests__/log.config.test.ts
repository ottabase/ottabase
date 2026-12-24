import { afterEach, describe, expect, it, vi } from 'vitest';

const inProduction = async (endpoint?: string) => {
    vi.resetModules();
    vi.stubEnv('DEV', false);
    if (endpoint) vi.stubEnv('VITE_LOG_ENDPOINT', endpoint);
    return (await import('../log.config')).logConfig;
};

describe('logConfig in a production browser', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('sends nothing: the app has no route that takes logs', async () => {
        expect((await inProduction()).client?.http?.enabled).toBe(false);
    });

    it('sends to the log service it is given', async () => {
        const { client } = await inProduction('https://logs.example.com/ingest');
        expect(client?.http).toMatchObject({ enabled: true, options: { url: 'https://logs.example.com/ingest' } });
    });
});
