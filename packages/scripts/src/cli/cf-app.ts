// ============================================================
// @ottabase/scripts - Cloudflare app context resolver
// ============================================================
//
// Resolves the target app and its Cloudflare resource names from that app's
// `wrangler.jsonc` (the single source of truth) so the cf:* scripts never
// hardcode an app name, a pnpm filter, or resource names (ottabase-db, OBCF_KV,
// ...). Each app therefore provisions/validates exactly the resources its own
// wrangler config declares, and multiple apps in one Cloudflare account get
// distinct, non-colliding resource titles.
// ============================================================

import fs from 'fs';
import path from 'path';
import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';

const APPS_DIR = 'apps';
const WRANGLER_FILE = 'wrangler.jsonc';

export type CfResourceKind = 'd1' | 'kv' | 'r2' | 'queue';

/** One thing in the Cloudflare account that the app's wrangler.jsonc declares. */
export interface CfResource {
    kind: CfResourceKind;
    /** The binding the Worker's code uses. Empty for a queue the Worker only consumes. */
    binding: string;
    /**
     * Its name in the account. A KV namespace has none in wrangler.jsonc, so it is made from the Worker's name, which
     * is unique in the account as well.
     */
    name: string;
    /** A copy for `wrangler dev --remote` and the PR previews. */
    preview: boolean;
    /** For d1 and kv: the placeholder that stands for its id, which is also the name CI gives the value. */
    idName?: string;
    /** For d1 and kv: not the first binding of its kind. */
    extra?: boolean;
}

export interface CfAppContext {
    appName: string; // directory name under apps/, e.g. "otta-web"
    appDir: string; // absolute path to apps/<appName>
    packageName: string; // package.json "name", e.g. "@ottabase/otta-web" (for `pnpm --filter`)
    wranglerCmd: string; // `pnpm --filter <packageName> exec wrangler`
    wranglerPath: string; // absolute path to wrangler.jsonc
    workerName: string; // wrangler.jsonc "name"
    /** What the target declares, the preview copies after the rest. */
    resources: CfResource[];
}

/** Escape a string for safe literal use inside a RegExp. */
export function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse JSONC (JSON with // and block comments and trailing commas).
 *
 * Thin wrapper over jsonc-parser so this repo has exactly one implementation of the
 * format that every wrangler.jsonc is written in - @ottabase/cli parses the same files.
 */
export function parseJsonc<T = unknown>(text: string): T {
    const errors: ParseError[] = [];
    const value = parse(text, errors, { allowTrailingComma: true }) as T;
    if (errors.length > 0) {
        const first = errors[0] as ParseError;
        throw new Error(`Invalid JSONC at character ${first.offset}: ${printParseErrorCode(first.error)}`);
    }
    return value;
}

/** Walk up from `start` until a directory containing `apps/` is found (the monorepo root). */
function findMonorepoRoot(start: string): string {
    let dir = start;
    for (let i = 0; i < 8; i++) {
        if (fs.existsSync(path.join(dir, APPS_DIR))) return dir;
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    return start;
}

/** App directories (under apps/) that have a wrangler.jsonc. */
function discoverApps(appsRoot: string): string[] {
    if (!fs.existsSync(appsRoot)) return [];
    return fs
        .readdirSync(appsRoot, { withFileTypes: true })
        .filter((e) => e.isDirectory() && fs.existsSync(path.join(appsRoot, e.name, WRANGLER_FILE)))
        .map((e) => e.name)
        .sort();
}

function getFlag(name: string): string | undefined {
    const prefix = `--${name}=`;
    const hit = process.argv.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : undefined;
}

/**
 * Optional default app the consuming monorepo declares in its root package.json:
 *   { "ottabase": { "defaultApp": "otta-web" } }
 * Lets `pnpm cf:setup` stay zero-config in a multi-app repo without the reusable scripts
 * hardcoding any app name.
 */
function readDefaultApp(root: string): string | undefined {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
        const value = pkg && pkg.ottabase && pkg.ottabase.defaultApp;
        return typeof value === 'string' && value ? value : undefined;
    } catch {
        return undefined;
    }
}

type Binding = Record<string, any>;

/** The bindings of one kind in a block of wrangler.jsonc: the top level, or an `env.<name>`. */
const BINDINGS: Record<CfResourceKind, (block: any) => Binding[]> = {
    d1: (block) => block?.d1_databases ?? [],
    kv: (block) => block?.kv_namespaces ?? [],
    r2: (block) => block?.r2_buckets ?? [],
    // A Worker can also consume a queue it never writes to, and that has to exist too
    queue: (block) => [...(block?.queues?.producers ?? []), ...(block?.queues?.consumers ?? [])],
};

/** The kinds bound by id: the key of the id, and what the placeholders are called when the file does not say. */
const ID_KEYS = {
    d1: { id: 'database_id', previewId: 'preview_database_id', fill: ['D1_DATABASE_ID', 'D1_PREVIEW_DATABASE_ID'] },
    kv: { id: 'id', previewId: 'preview_id', fill: ['KV_NAMESPACE_ID', 'KV_PREVIEW_NAMESPACE_ID'] },
} as const;

/** An id Cloudflare gave (32 hex digits, or a uuid), not a placeholder: what it stands for exists already. */
const isRealId = (id: unknown) => /^[0-9a-f]{32}$/i.test(String(id ?? '').replace(/-/g, ''));

const sameBinding = (list: Binding[], binding: string | undefined) =>
    binding ? list.find((entry) => entry.binding === binding) : undefined;

/**
 * What one deployment target needs in the account: what wrangler.jsonc declares for it, and nothing else.
 *
 * - With `envName` that is the `env.<name>` block alone, because an env inherits no binding from the top level.
 *   Without it, the top level, or `env.production` for a kind the top level does not have.
 * - Preview copies come with production only. There is one for each binding of `env.preview`, and for a binding that
 *   has a `preview_database_id`, `preview_id` or `preview_bucket_name`, in its own block or at the top level.
 * - What has a real id is left out: it exists, and there is no placeholder to fill.
 */
export function declaredResources(cfg: any, envName?: string): CfResource[] {
    const worker: string = cfg?.name || 'app';
    const isProduction = !envName || envName === 'production';
    const found: CfResource[] = [];
    const add = (resource: CfResource) => {
        // One placeholder gets one id, so it is one resource. Production's comes first: a preview never takes its place
        const same = ({ kind, name, idName }: CfResource) =>
            kind === resource.kind && idName === resource.idName && (Boolean(idName) || name === resource.name);
        if (!found.some(same)) found.push(resource);
    };

    for (const kind of ['d1', 'kv', 'r2', 'queue'] as const) {
        const topLevel = BINDINGS[kind](cfg);
        const production = BINDINGS[kind](cfg?.env?.production);
        const own = envName ? BINDINGS[kind](cfg?.env?.[envName]) : topLevel.length > 0 ? topLevel : production;
        const previews = isProduction ? BINDINGS[kind](cfg?.env?.preview) : [];

        // The first binding of a kind has the plain name, and each other one says which it is
        const first = (own[0] ?? previews[0])?.binding;
        // What a preview is a copy of. Its names go by that, so `--env=preview` finds what production's setup made
        const copied = isProduction ? own : production.length > 0 ? production : topLevel;
        const plain = envName === 'preview' ? (copied[0]?.binding ?? first) : first;
        const suffix = ({ binding }: Binding) =>
            binding === plain
                ? ''
                : `-${String(binding)
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')}`;
        const givenName = (entry: Binding): string | undefined =>
            kind === 'd1' ? entry.database_name : kind === 'r2' ? entry.bucket_name : entry.queue;
        const nameIn = (target: string, entry: Binding): string => {
            const made = `${target}-${kind === 'd1' ? 'db' : kind === 'r2' ? 'bucket' : kind}${suffix(entry)}`;
            return (kind !== 'kv' && givenName(entry)) || made;
        };
        /**
         * The name of a copy in `env.preview`. One that gives no name gets that of the binding it copies with
         * `-preview`, never the same name: previews would then write to production's data.
         */
        const previewNameOf = (entry: Binding): string =>
            givenName(entry) || `${nameIn(worker, sameBinding(copied, entry.binding) ?? entry)}-preview`;
        /** A made-up name says which env it is for: without that, `--env=staging` would find production's data. */
        const nameOf = (entry: Binding): string => {
            if (isProduction) return nameIn(worker, entry);
            return envName === 'preview' ? previewNameOf(entry) : nameIn(`${worker}-${envName}`, entry);
        };

        if (kind === 'r2' || kind === 'queue') {
            for (const entry of own) add({ kind, binding: entry.binding ?? '', name: nameOf(entry), preview: false });
            if (!isProduction) continue;
            for (const entry of own) {
                const blocks = [entry, sameBinding(production, entry.binding), sameBinding(topLevel, entry.binding)];
                for (const name of blocks.map((block) => block?.preview_bucket_name)) {
                    if (name) add({ kind, binding: entry.binding, name, preview: true });
                }
            }
            for (const entry of previews)
                add({ kind, binding: entry.binding ?? '', name: previewNameOf(entry), preview: true });
            continue;
        }

        const keys = ID_KEYS[kind];
        const extra = ({ binding }: Binding) => (binding === first ? {} : { extra: true });
        const fillName = (entry: Binding, preview: 0 | 1) =>
            entry.binding === first ? keys.fill[preview] : `${entry.binding}_${keys.fill[preview]}`;

        for (const entry of own) {
            // The ids at the top level are local stand-ins (YOUR_...): the placeholder to fill is production's
            const id = (envName ? entry : sameBinding(production, entry.binding))?.[keys.id];
            if (isRealId(id) || isRealId(entry[keys.id])) continue;
            add({
                kind,
                binding: entry.binding,
                name: nameOf(entry),
                preview: false,
                idName: id || fillName(entry, 0),
                ...extra(entry),
            });
        }

        if (!isProduction) continue;
        for (const entry of previews) {
            if (isRealId(entry[keys.id])) continue;
            add({
                kind,
                binding: entry.binding,
                name: previewNameOf(entry),
                preview: true,
                idName: entry[keys.id] || fillName(entry, 1),
                ...extra(entry),
            });
        }
        for (const entry of own) {
            if (sameBinding(previews, entry.binding)) continue;
            // Without `--env` it is production's too: `own` may be the top level then
            const deployed = envName ? entry : sameBinding(production, entry.binding);
            const inBlock = deployed?.[keys.previewId];
            const from = inBlock ? deployed : sameBinding(topLevel, entry.binding);
            const id = from?.[keys.previewId];
            // The same id twice is one database for both, on purpose
            if (!id || isRealId(id) || id === from?.[keys.id]) continue;
            add({
                kind,
                binding: entry.binding,
                name: `${nameOf(entry)}-preview`,
                preview: true,
                idName: inBlock || fillName(entry, 1),
                ...extra(entry),
            });
        }
    }
    return found.sort((a, b) => Number(a.preview) - Number(b.preview));
}

/**
 * Resolve the target app and its Cloudflare resource names from `apps/<app>/wrangler.jsonc`.
 *
 * App selection order: explicit `opts.app` > `--app=<name>` flag > OTTABASE_APP env >
 * root package.json `ottabase.defaultApp` > the single app present. With multiple apps and no
 * selection it throws, listing the choices.
 */
export function resolveCfApp(opts: { app?: string; env?: string } = {}): CfAppContext {
    const root = findMonorepoRoot(process.cwd());
    const appsRoot = path.join(root, APPS_DIR);
    const apps = discoverApps(appsRoot);

    if (apps.length === 0) {
        throw new Error(`No app with a ${WRANGLER_FILE} found under "${appsRoot}". Run this from the monorepo root.`);
    }

    const requested = opts.app || getFlag('app') || process.env.OTTABASE_APP || readDefaultApp(root);
    let appName: string;
    if (requested) {
        const base = path.basename(requested);
        if (!apps.includes(base)) {
            throw new Error(`App "${requested}" has no ${WRANGLER_FILE}. Available: ${apps.join(', ')}`);
        }
        appName = base;
    } else if (apps.length === 1) {
        appName = apps[0] as string;
    } else {
        throw new Error(`Multiple apps found (${apps.join(', ')}). Pass --app=<name> or set OTTABASE_APP.`);
    }

    const appDir = path.join(appsRoot, appName);
    const wranglerPath = path.join(appDir, WRANGLER_FILE);

    let packageName = appName;
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
        if (pkg && typeof pkg.name === 'string' && pkg.name) packageName = pkg.name;
    } catch {
        // fall back to the directory name for the pnpm filter
    }

    const cfg = parseJsonc<any>(fs.readFileSync(wranglerPath, 'utf8'));
    const envName = opts.env || getFlag('env');
    if (envName && !(cfg && cfg.env && cfg.env[envName])) {
        throw new Error(`${WRANGLER_FILE} of ${appName} has no env.${envName} block.`);
    }

    return {
        appName,
        appDir,
        packageName,
        wranglerCmd: `pnpm --filter ${packageName} exec wrangler`,
        wranglerPath,
        workerName: (cfg && cfg.name) || appName,
        resources: declaredResources(cfg, envName),
    };
}
