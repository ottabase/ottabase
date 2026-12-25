import { describe, expect, it } from 'vitest';
import { checkKillSwitches } from '../killswitch';

const ask = (method: string, env: Record<string, string>, path = '/api/posts') =>
    checkKillSwitches(new Request(`https://app.test${path}`, { method }), env);

describe('checkKillSwitches', () => {
    it('lets everything through while both switches are off', () => {
        expect(ask('GET', {})).toBeNull();
        expect(ask('POST', { KILLSWITCH_LOCKDOWN: 'false', KILLSWITCH_READONLY_MODE: '0' })).toBeNull();
    });

    it('answers every request with one uncached page in lockdown', async () => {
        for (const method of ['GET', 'POST']) {
            const response = ask(method, { KILLSWITCH_LOCKDOWN: 'true' })!;
            expect(response.status).toBe(503);
            expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
            expect(response.headers.get('cache-control')).toBe('no-store');
            const html = await response.text();
            expect(html).toContain('<h1>This site is closed for now</h1>');
            // Anyone can see this page: it does not say which switch was thrown, or how.
            expect(html).not.toMatch(/KILLSWITCH|wrangler|OBCF_/);
        }
    });

    it('refuses writes and keeps reads in read-only mode', () => {
        const env = { KILLSWITCH_READONLY_MODE: 'yes' };
        expect(ask('GET', env)).toBeNull();
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(ask(method, env)?.status).toBe(503);
    });
    // otta:begin mcp

    it('leaves MCP calls to the policy path in read-only mode', () => {
        expect(ask('POST', { KILLSWITCH_READONLY_MODE: 'true' }, '/api/mcp')).toBeNull();
        expect(ask('POST', { KILLSWITCH_LOCKDOWN: 'true' }, '/api/mcp')?.status).toBe(503);
    });
    // otta:end mcp
});
