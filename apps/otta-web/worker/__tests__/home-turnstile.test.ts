import { beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../cloudflare-worker';

// Once the Worker runs for a document, `/` gets the Turnstile site key like any other page. The tag
// is added by the Worker only, so a `/` served straight from static assets never has it (#227).

const INDEX_HTML = '<!doctype html><html><head><title>App</title></head><body><div id="root"></div></body></html>';
const KEYS = { TURNSTILE_SITE_KEY: '1x00000000000000000000AA', TURNSTILE_SECRET_KEY: 'secret' };
const TAG = `<meta name="turnstile-site-key" content="${KEYS.TURNSTILE_SITE_KEY}">`;

function serve(path: string, env: Record<string, unknown>) {
    const ctx = { waitUntil: vi.fn(), passThroughOnException: vi.fn() } as unknown as ExecutionContext;
    const request = new Request(`https://app.example.com${path}`, { headers: { Accept: 'text/html' } });
    return workerHandler.fetch!(request, env as unknown as CloudflareEnv, ctx);
}

describe('the home page through the Worker', () => {
    let env: Record<string, unknown>;
    let assets: { fetch: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        vi.clearAllMocks();
        // The assets binding answers / with the built index.html, as Cloudflare does.
        assets = {
            fetch: vi.fn(async (request: Request) =>
                new URL(request.url).pathname === '/'
                    ? new Response(INDEX_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
                    : new Response('missing', { status: 404 }),
            ),
        };
        env = {
            OBCF_D1: (globalThis as Record<string, unknown>).OBCF_D1,
            OBCF_KV: (globalThis as Record<string, unknown>).OBCF_KV,
            OBCF_R2: (globalThis as Record<string, unknown>).OBCF_R2,
            OBCF_QUEUE: (globalThis as Record<string, unknown>).OBCF_QUEUE,
            OBCF_ASSETS: assets,
            ENVIRONMENT: 'test',
        };
    });

    it('adds the site key meta to / when both keys are set', async () => {
        const res = await serve('/', { ...env, ...KEYS });
        expect(res.status).toBe(200);
        const html = await res.text();
        expect(html).toContain(TAG);
        expect(html.indexOf(TAG)).toBeLessThan(html.indexOf('</head>'));
        expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('adds the same tag to an app route served from index.html', async () => {
        const html = await (await serve('/register', { ...env, ...KEYS })).text();
        expect(html).toContain(TAG);
    });

    it('leaves / without the tag when the keys are not set, so the tag comes from the Worker alone', async () => {
        const html = await (await serve('/', env)).text();
        expect(html).not.toContain('turnstile-site-key');
        // The page was the asset's index.html, fetched through the binding.
        expect(html).toContain('<div id="root"></div>');
        const asked = assets.fetch.mock.calls.map(([request]) => new URL((request as Request).url).pathname);
        expect(asked).toEqual(['/']);
    });
});
