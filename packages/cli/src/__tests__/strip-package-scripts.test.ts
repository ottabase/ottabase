import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { readFootprints } from '../commands/footprints.js';
import { scaffoldApp } from '../commands/new.js';
import { applyStrip, planStrip, type StripPlan } from '../commands/strip.js';

// `otta strip` against the REAL otta-web template (copied into a temp monorepo, never into the repo's own apps/):
// a package.json script must not outlive the file or the package it runs.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const SKIP = new Set(['node_modules', 'dist', '.wrangler', '.turbo', 'coverage', 'tmp', '.next']);
const roots: string[] = [];

/** A temp monorepo holding the real otta-web template and every package's package.json. */
function realTemplateRoot(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'otta-strip-scripts-'));
    roots.push(root);
    fs.copySync(path.join(REPO, 'pnpm-workspace.yaml'), path.join(root, 'pnpm-workspace.yaml'));
    fs.copySync(path.join(REPO, 'apps/otta-web'), path.join(root, 'apps/otta-web'), {
        filter: (src) => {
            const name = path.basename(src);
            if (SKIP.has(name)) return false;
            return !(name.startsWith('.env') && name !== '.env.example');
        },
    });
    // Pro packages too, where the repo has them: the template may be wired to them.
    for (const base of ['packages', 'packages/pro']) {
        if (!fs.existsSync(path.join(REPO, base))) continue;
        for (const name of fs.readdirSync(path.join(REPO, base))) {
            const pkg = path.join(REPO, base, name, 'package.json');
            if (fs.existsSync(pkg)) fs.copySync(pkg, path.join(root, base, name, 'package.json'));
        }
    }
    return root;
}

afterEach(() => {
    for (const root of roots.splice(0)) fs.removeSync(root);
});

type Pkg = {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
};

/** The package a bare import specifier names: `@scope/name/sub` → `@scope/name`, `name/sub` → `name`. */
const packageOf = (specifier: string) =>
    specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];

/**
 * What is wrong with each script after a strip, given which app files exist and which dependencies remain:
 * a `node <file>` whose file is gone, or whose file imports a package the app no longer depends on.
 */
function brokenScripts(appDir: string, pkg: Pkg, exists: (rel: string) => boolean, readRel: (rel: string) => string) {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const broken: string[] = [];
    for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
        for (const match of command.matchAll(/\bnode\s+([^\s"]+\.[cm]?[jt]s)\b/g)) {
            const file = match[1];
            if (!exists(file)) {
                broken.push(`${name}: runs ${file}, which is gone`);
                continue;
            }
            const source = readRel(file);
            for (const imp of source.matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
                const spec = imp[1];
                if (spec.startsWith('.') || spec.startsWith('node:')) continue;
                if (!deps[packageOf(spec)]) broken.push(`${name}: ${file} imports ${spec}, no longer a dependency`);
            }
        }
    }
    return broken;
}

/** brokenScripts after applying the strip on disk. */
function brokenOnDisk(appDir: string) {
    const pkg = fs.readJsonSync(path.join(appDir, 'package.json')) as Pkg;
    return brokenScripts(
        appDir,
        pkg,
        (rel) => fs.existsSync(path.join(appDir, rel)),
        (rel) => fs.readFileSync(path.join(appDir, rel), 'utf8'),
    );
}

/** brokenScripts for a plan, without applying it: its deletes and its package.json edit. */
function brokenInPlan(root: string, plan: StripPlan) {
    const appDir = plan.appDir;
    const rel = (file: string) => path.relative(root, path.join(appDir, file)).split(path.sep).join('/');
    const deleted = plan.steps.filter((s) => s.action === 'delete').map((s) => s.file);
    const gone = (file: string) => deleted.some((d) => file === d || file.startsWith(d + '/'));
    const pkgEdit = plan.steps.find((s) => s.action === 'edit' && s.file === rel('package.json'));
    const pkg = (
        pkgEdit?.content ? JSON.parse(pkgEdit.content) : fs.readJsonSync(path.join(appDir, 'package.json'))
    ) as Pkg;
    return brokenScripts(
        appDir,
        pkg,
        (file) => !gone(rel(file)) && fs.existsSync(path.join(appDir, file)),
        (file) => fs.readFileSync(path.join(appDir, file), 'utf8'),
    );
}

// Each test copies the whole template: seconds, not the default 5.
describe('otta strip takes a package.json script out with what it runs', { timeout: 120_000 }, () => {
    it('control: the fresh app has no broken script', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        expect(brokenOnDisk(path.join(root, 'apps/my-app'))).toEqual([]);
    });

    it('strip demo: gen:screenshots does not outlive scripts/gen-screenshots.mjs', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const appDir = path.join(root, 'apps/my-app');
        applyStrip(root, planStrip(root, 'my-app', ['demo']));
        expect(fs.existsSync(path.join(appDir, 'scripts/gen-screenshots.mjs'))).toBe(false);
        expect(brokenOnDisk(appDir)).toEqual([]);
    });

    it('strip screenshot: gen:screenshots does not outlive @ottabase/screenshot', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const appDir = path.join(root, 'apps/my-app');
        applyStrip(root, planStrip(root, 'my-app', ['screenshot']));
        expect(fs.readJsonSync(path.join(appDir, 'package.json')).dependencies['@ottabase/screenshot']).toBeUndefined();
        expect(brokenOnDisk(appDir)).toEqual([]);
    });

    it('the minimal preset leaves no broken script', () => {
        const root = realTemplateRoot();
        const made = scaffoldApp(root, 'web', 'my-min', { preset: 'minimal' });
        expect(brokenOnDisk(path.join(root, 'apps/my-min'))).toEqual([]);
        // What otta new reports as dropped dependencies (presets check scans for their imports) is npm
        // packages only; the script goes in the plan's own list.
        expect(made.dependenciesDropped.length).toBeGreaterThan(0);
        expect(made.dependenciesDropped.filter((name) => !/^(@[a-z0-9-]+\/)?[a-z0-9.-]+$/.test(name))).toEqual([]);
    });

    it('strip reports the scripts it drops apart from the dependencies', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const plan = planStrip(root, 'my-app', ['screenshot']);
        expect(plan.scriptsDropped).toEqual(['gen:screenshots']);
        expect(plan.dependenciesDropped).toContain('@ottabase/screenshot');
        expect(plan.dependenciesDropped).not.toContain('gen:screenshots');
    });

    it('no footprint key, stripped alone, leaves a broken script (sweep)', () => {
        const root = realTemplateRoot();
        scaffoldApp(root, 'web', 'my-app');
        const keys = Object.keys(readFootprints(path.join(root, 'apps/my-app')));
        const broken: Record<string, string[]> = {};
        for (const key of keys) {
            const found = brokenInPlan(root, planStrip(root, 'my-app', [key]));
            if (found.length) broken[key] = found;
        }
        expect(broken).toEqual({});
    });
});
