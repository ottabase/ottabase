import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { scaffoldApp } from '../commands/new.js';

// `otta new web <name>` run against the REAL otta-web template (copied into a temp monorepo, never into the
// repo's own apps/): what the new app calls itself outside ottabase.config.ts.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const SKIP = new Set(['node_modules', 'dist', '.wrangler', '.turbo', 'coverage', 'tmp', '.next']);
const roots: string[] = [];

/** A temp monorepo holding the real otta-web template and every package's package.json. */
function realTemplateRoot(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'otta-identity-'));
    roots.push(root);
    fs.copySync(path.join(REPO, 'pnpm-workspace.yaml'), path.join(root, 'pnpm-workspace.yaml'));
    fs.copySync(path.join(REPO, 'apps/otta-web'), path.join(root, 'apps/otta-web'), {
        filter: (src) => {
            const name = path.basename(src);
            if (SKIP.has(name)) return false;
            return !(name.startsWith('.env') && name !== '.env.example');
        },
    });
    for (const name of fs.readdirSync(path.join(REPO, 'packages'))) {
        const pkg = path.join(REPO, 'packages', name, 'package.json');
        if (fs.existsSync(pkg)) fs.copySync(pkg, path.join(root, 'packages', name, 'package.json'));
    }
    return root;
}

afterEach(() => {
    for (const root of roots.splice(0)) fs.removeSync(root);
});

// Each test copies the whole template: seconds, not the default 5.
describe('otta new web: the new app names itself outside ottabase.config.ts', { timeout: 120_000 }, () => {
    it('renames ottabase.config.ts (control: the part that already works)', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const config = fs.readFileSync(path.join(root, 'apps/my-app/ottabase/ottabase.config.ts'), 'utf8');
        expect(config).toContain("appName: 'My App'");
    });

    it("gives index.html the app's own title, not the template's", () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const html = fs.readFileSync(path.join(root, 'apps/my-app/index.html'), 'utf8');
        const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
        expect(title).not.toBe('Ottabase Template App');
        expect(title).toBe('My App');
    });

    it('opens on a plain spinner, not on the drawing of the template', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const marks = (app: string) => {
            const html = fs.readFileSync(path.join(root, 'apps', app, 'index.html'), 'utf8');
            return html.match(/--first-mark: url\('[^']*'\);/g) ?? [];
        };
        // Light, dark by choice, dark by the system
        expect(marks('my-app')).toHaveLength(3);
        expect(new Set(marks('my-app')).size).toBe(1);
        expect(marks('otta-web')).not.toContain(marks('my-app')[0]);
    });

    it("does not leave the framework's site URL in the new app's legal config", () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const legal = fs.readFileSync(path.join(root, 'apps/my-app/ottabase/legal.config.ts'), 'utf8');
        const siteUrl = /\bsiteUrl:\s*(['"])([^'"]*)\1/.exec(legal)?.[2];
        expect(siteUrl).toBeDefined();
        expect(siteUrl).not.toBe('https://ottabase.com');
    });
});
