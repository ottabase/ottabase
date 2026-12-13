import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findNodeAtLocation, getNodeValue, type JSONPath } from 'jsonc-parser';
import { describe, expect, it } from 'vitest';
import { parseWrangler } from '../commands/deploy.js';

// The web template's assets blocks. `/` matches the static index.html, and Cloudflare serves a
// matching asset without running the Worker unless `run_worker_first` covers the path. The Worker is
// what adds the Turnstile site key, the brand CSS and the kill-switch and bootstrap gates to HTML.

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const tree = parseWrangler(fs.readFileSync(path.join(REPO, 'apps/otta-web/wrangler.jsonc'), 'utf8'));

// The asset router's rule: `*` is any run of characters, anchored at both ends.
function ruleMatches(rule: string, pathname: string): boolean {
    const pattern = rule
        .split('*')
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*');
    return new RegExp(`^${pattern}$`).test(pathname);
}

// True, or a positive rule matching the path and no negative rule matching it (negatives win).
function runsWorkerFirst(value: unknown, pathname: string): boolean {
    if (value === true) return true;
    if (!Array.isArray(value)) return false;
    const rules = value.filter((rule): rule is string => typeof rule === 'string');
    if (rules.some((rule) => rule.startsWith('!/') && ruleMatches(rule.slice(1), pathname))) return false;
    return rules.some((rule) => rule.startsWith('/') && ruleMatches(rule, pathname));
}

const valueAt = (location: JSONPath) => {
    const node = findNodeAtLocation(tree, location);
    return node ? (getNodeValue(node) as unknown) : undefined;
};

const envNames = Object.keys((valueAt(['env']) as Record<string, unknown> | undefined) ?? {});
// `assets` is inheritable: a named env without its own block serves with the top-level one.
const blocks: Array<[string, Record<string, unknown> | undefined]> = [
    ['top level', valueAt(['assets']) as Record<string, unknown> | undefined],
    ...envNames.map((name): [string, Record<string, unknown> | undefined] => [
        `env.${name}`,
        (valueAt(['env', name, 'assets']) ?? valueAt(['assets'])) as Record<string, unknown> | undefined,
    ]),
];

describe('the web template serves / through the Worker', () => {
    it('reads an assets block at the top level and for every named env', () => {
        expect(envNames.length).toBeGreaterThan(0);
        for (const [where, assets] of blocks) expect(assets?.binding, where).toBe('OBCF_ASSETS');
    });

    it('matches rules the way the asset router does', () => {
        expect(runsWorkerFirst(['/'], '/')).toBe(true);
        expect(runsWorkerFirst(['/'], '/register')).toBe(false);
        expect(runsWorkerFirst(['/*', '!/'], '/')).toBe(false);
        expect(runsWorkerFirst(true, '/')).toBe(true);
        expect(runsWorkerFirst(undefined, '/')).toBe(false);
    });

    it.each(blocks)('%s runs the Worker first for /', (_where, assets) => {
        expect(runsWorkerFirst(assets?.run_worker_first, '/')).toBe(true);
    });
});
