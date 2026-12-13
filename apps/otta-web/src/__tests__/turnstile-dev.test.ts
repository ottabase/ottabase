// @vitest-environment node
// (Vite's esbuild refuses to run inside jsdom, whose TextEncoder is not Node's.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig, type IndexHtmlTransformHook, type Plugin } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { devTurnstileKeys, turnstileDev } from '../../vite.turnstile-dev';

// Issue #228: in development Vite serves the pages, not the Worker, so no page had the Turnstile
// site key while the local Worker, given both keys, refused every form without a token.

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE_KEY = '1x00000000000000000000AA';
const SECRET = '1x0000000000000000000000000000000AA';
const TAG = `<meta name="turnstile-site-key" content="${SITE_KEY}">`;
const PAGE = '<!doctype html><html><head><title>App</title></head><body><div id="root"></div></body></html>';

const dirs: string[] = [];
/** A throwaway app folder holding the files `wrangler dev` reads its variables from. */
function appDir(files: Record<string, string>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turnstile-dev-'));
    dirs.push(dir);
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
    return dir;
}

const wrangler = (siteKey: string) => `{
    // The site key is public, so it may live here: "TURNSTILE_SITE_KEY": "from-a-comment"
    "name": "app",
    "vars": {
        "NOTE": "a // inside a string is not a comment",
        "TURNSTILE_SITE_KEY": "${siteKey}", // trailing commas and comments are fine in this file
    },
    "env": { "production": { "vars": { "TURNSTILE_SITE_KEY": "production-key" } } },
}`;

/** What the dev server adds to a page for this app folder. */
function served(dir: string): string {
    const hook = turnstileDev(dir).transformIndexHtml as IndexHtmlTransformHook;
    // The hook does not use its plugin context, so an empty one stands in for Vite's.
    const result = hook.call({} as never, PAGE, { path: '/', filename: 'index.html' }) as string | undefined;
    return result ?? PAGE;
}

afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the Turnstile site key in development', () => {
    it('adds the site key to the page when .env.local holds both keys', () => {
        const dir = appDir({
            'wrangler.jsonc': wrangler(''),
            '.env.local': `TURNSTILE_SITE_KEY=${SITE_KEY}\nTURNSTILE_SECRET_KEY="${SECRET}"\n`,
        });
        const html = served(dir);
        expect(html).toContain(TAG);
        expect(html.indexOf(TAG)).toBeLessThan(html.indexOf('</head>'));
    });

    it('never puts the secret in the page', () => {
        const dir = appDir({
            'wrangler.jsonc': wrangler(SITE_KEY),
            '.env.local': `TURNSTILE_SECRET_KEY=${SECRET}\n`,
        });
        const html = served(dir);
        expect(html).toContain(TAG);
        expect(html).not.toContain(SECRET);
    });

    it('reads the site key from the top-level vars of wrangler.jsonc, not from a comment or a named env', () => {
        const dir = appDir({ 'wrangler.jsonc': wrangler(SITE_KEY), '.env': `TURNSTILE_SECRET_KEY=${SECRET}\n` });
        expect(devTurnstileKeys(dir).TURNSTILE_SITE_KEY).toBe(SITE_KEY);
        expect(served(dir)).toContain(TAG);
    });

    it('leaves the page alone when only one of the two keys is set, as the Worker checks nothing then', () => {
        expect(served(appDir({ 'wrangler.jsonc': wrangler(SITE_KEY) }))).toBe(PAGE);
        expect(
            served(appDir({ 'wrangler.jsonc': wrangler(''), '.env.local': `TURNSTILE_SECRET_KEY=${SECRET}\n` })),
        ).toBe(PAGE);
        expect(served(appDir({}))).toBe(PAGE);
    });

    it('reads the files the way wrangler dev does: .dev.vars alone when it exists, else .env then .env.local', () => {
        // .env.local wins over .env
        const merged = appDir({
            '.env': `TURNSTILE_SITE_KEY=from-env\nTURNSTILE_SECRET_KEY=${SECRET}\n`,
            '.env.local': `# a comment\nTURNSTILE_SITE_KEY='${SITE_KEY}'\n`,
        });
        expect(devTurnstileKeys(merged)).toEqual({ TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: SECRET });

        // .dev.vars exists: the .env files are not read at all, so the secret is missing and checks are off.
        const devVars = appDir({
            '.dev.vars': `TURNSTILE_SITE_KEY=${SITE_KEY}\n`,
            '.env.local': `TURNSTILE_SECRET_KEY=${SECRET}\n`,
        });
        expect(devTurnstileKeys(devVars).TURNSTILE_SECRET_KEY).toBeUndefined();
        expect(served(devVars)).toBe(PAGE);
    });

    it('reads a quoted value that is followed by a comment, and files that start with a byte order mark', () => {
        const dir = appDir({
            'wrangler.jsonc': `\uFEFF${wrangler(SITE_KEY)}`,
            '.env': `\uFEFFTURNSTILE_SECRET_KEY="${SECRET}" # from the dashboard\n`,
        });
        expect(devTurnstileKeys(dir)).toEqual({ TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: SECRET });
        expect(served(dir)).toContain(TAG);

        const quoted = appDir({
            'wrangler.jsonc': wrangler(''),
            '.env': `TURNSTILE_SITE_KEY='${SITE_KEY}' # test key\nTURNSTILE_SECRET_KEY=${SECRET} # test secret\n`,
        });
        expect(devTurnstileKeys(quoted)).toEqual({ TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: SECRET });
    });

    it('refuses a site key that is not a site key', () => {
        const dir = appDir({ '.env.local': `TURNSTILE_SITE_KEY="><script>"\nTURNSTILE_SECRET_KEY=${SECRET}\n` });
        expect(served(dir)).toBe(PAGE);
    });

    it('is part of the dev server only, never of a build', async () => {
        const named = (plugins: readonly Plugin[]) => plugins.some((plugin) => plugin.name === 'turnstile-dev');
        const serve = await resolveConfig({ root: appRoot, configFile: path.join(appRoot, 'vite.config.ts') }, 'serve');
        const build = await resolveConfig({ root: appRoot, configFile: path.join(appRoot, 'vite.config.ts') }, 'build');
        expect(named(serve.plugins)).toBe(true);
        expect(named(build.plugins)).toBe(false);
    }, 30_000);
});
