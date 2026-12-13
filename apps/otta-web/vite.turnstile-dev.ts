// ============================================================
// The Turnstile site key on pages the Vite dev server serves
// ============================================================
// In production the Worker adds `<meta name="turnstile-site-key">` to every page. In development
// Vite serves the pages, so with both keys set the local Worker checked every public form while no
// page rendered a widget, and registering or signing in was refused. This plugin adds the same tag
// in development, from the same places `wrangler dev` reads the Worker's variables.
//
// Only the site key reaches the page. The secret is read to know that checks are on, nothing more.
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { turnstileMetaTag, type TurnstileKeys } from './worker/lib/turnstile-meta';

const NAMES = ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const;

/** JSON with comments and trailing commas (wrangler.jsonc), parsed without a dependency. Null when unreadable. */
function parseJsonc(source: string): unknown {
    // Some editors start the file with a byte order mark, which JSON.parse refuses.
    const text = source.replace(/^\uFEFF/, '');
    let json = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === '"') {
            // Copy a string whole, so a `//` or a comma inside it is left alone.
            const start = i;
            for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
            json += text.slice(start, i + 1);
        } else if (char === '/' && text[i + 1] === '/') {
            while (i < text.length && text[i] !== '\n') i++;
        } else if (char === '/' && text[i + 1] === '*') {
            const end = text.indexOf('*/', i + 2);
            i = end < 0 ? text.length : end + 1;
        } else if (char === '}' || char === ']') {
            json = json.replace(/,\s*$/, '') + char;
        } else {
            json += char;
        }
    }
    try {
        return JSON.parse(json);
    } catch {
        return null;
    }
}

/** The two names from a `KEY=value` file (`.env`, `.dev.vars`): quotes and a trailing `# comment` dropped, `#` lines skipped. */
function readDotenv(file: string): TurnstileKeys {
    const found: TurnstileKeys = {};
    if (!fs.existsSync(file)) return found;
    for (const line of fs
        .readFileSync(file, 'utf8')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)) {
        const match = /^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
        const name = NAMES.find((candidate) => candidate === match?.[1]);
        if (!match || !name) continue;
        const value = match[2];
        const quoted = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(value);
        found[name] = quoted ? quoted[2] : value.replace(/\s+#.*$/, '');
    }
    return found;
}

/**
 * The Turnstile keys the local Worker runs with, read the way `wrangler dev` reads them: the
 * top-level `vars` of wrangler.jsonc, then `.dev.vars` alone when that file exists, else `.env`
 * and `.env.local` (the later file wins).
 */
export function devTurnstileKeys(appDir: string): TurnstileKeys {
    const keys: TurnstileKeys = {};
    const configFile = path.join(appDir, 'wrangler.jsonc');
    if (fs.existsSync(configFile)) {
        const config = parseJsonc(fs.readFileSync(configFile, 'utf8')) as { vars?: Record<string, unknown> } | null;
        for (const name of NAMES) {
            const value = config?.vars?.[name];
            if (typeof value === 'string') keys[name] = value;
        }
    }
    const devVars = path.join(appDir, '.dev.vars');
    const files = fs.existsSync(devVars) ? [devVars] : [path.join(appDir, '.env'), path.join(appDir, '.env.local')];
    for (const file of files) Object.assign(keys, readDotenv(file));
    return keys;
}

/** Dev server only: adds the Turnstile site key tag to the page, as the Worker does in production. */
export function turnstileDev(appDir: string): Plugin {
    return {
        name: 'turnstile-dev',
        apply: 'serve',
        // Read on each page load, so a key added to .env.local shows without a restart.
        transformIndexHtml(html) {
            const tag = turnstileMetaTag(devTurnstileKeys(appDir));
            return tag && html.includes('</head>') ? html.replace('</head>', `${tag}</head>`) : html;
        },
    };
}
