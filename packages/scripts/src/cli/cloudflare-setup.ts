import checkbox from '@inquirer/checkbox';
import { execSync } from 'child_process';
import { escapeRegExp, resolveCfApp, type CfResource, type CfResourceKind } from './cf-app';

const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const NC = '\x1b[0m';

const KIND_LABELS: Record<CfResourceKind, string> = {
    d1: 'D1 Database',
    kv: 'KV namespace',
    r2: 'R2 Bucket',
    queue: 'Queue',
};

/** `--json`: the ids go to stdout as one JSON object at the end; everything else goes to stderr. */
const jsonMode = process.argv.includes('--json');

function log(msg: string, color: string = NC) {
    (jsonMode ? console.error : console.log)(`${color}${msg}${NC}`);
}

function runCommand(command: string, ignoreError = false): string {
    try {
        return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error: unknown) {
        if (ignoreError) return '';
        const err = error as { stderr?: string; stdout?: string; message?: string };
        const stderr = (err.stderr || '').toString().trim();
        const msg = stderr || err.message || String(error);
        throw new Error(msg);
    }
}

/** Strip ANSI escape codes and extract JSON from wrangler output (Wrangler 4+ may prefix JSON with warnings). */
function extractJson<T>(output: string): T {
    // Find first [ or { and parse from there to handle wrangler warnings before JSON
    const start = output.search(/[[{]/);
    if (start === -1) throw new Error('No JSON found in output');
    let depth = 0;
    const open = output[start];
    const close = open === '[' ? ']' : '}';
    for (let i = start; i < output.length; i++) {
        if (output[i] === open) depth++;
        else if (output[i] === close) {
            depth--;
            if (depth === 0) return JSON.parse(output.slice(start, i + 1)) as T;
        }
    }
    throw new Error('Malformed JSON in output');
}

/** Extract database_id from d1 create output. Wrangler v4+ removed --json. */
function parseD1CreateOutput(output: string): string {
    const m = output.match(/"database_id":\s*"([a-f0-9-]{36})"/);
    if (!m) throw new Error('Could not parse database_id from d1 create output');
    return m[1];
}

/** Extract id from kv namespace create output. Wrangler v4+ removed --json. */
function parseKvCreateOutput(output: string): string {
    const m = output.match(/"id":\s*"([a-f0-9]{32})"/);
    if (!m) throw new Error('Could not parse id from kv create output');
    return m[1];
}

/** Returns true if stdin is a TTY (interactive). */
function isInteractive(): boolean {
    return process.stdin.isTTY === true;
}

/** The declared resources to create: all of them, or the kinds ticked in the list. */
async function selectResources(force: boolean, declared: CfResource[]): Promise<CfResource[]> {
    if (declared.length === 0) {
        log('Nothing to create: wrangler.jsonc declares no D1, KV, R2 or Queue here, or their ids are given.', YELLOW);
        return [];
    }
    if (force || !isInteractive()) {
        log('Force/non-interactive mode: selecting everything wrangler.jsonc declares.', YELLOW);
        return declared;
    }

    const kinds = [...new Set(declared.map(({ kind }) => kind))];
    const selected = await checkbox({
        message: 'Select resources to create (↑↓ move, space toggle, enter confirm)',
        choices: kinds.map((kind) => {
            const names = declared.filter((resource) => resource.kind === kind).map(({ name }) => name);
            return { name: `${KIND_LABELS[kind]} (${names.join(', ')})`, value: kind, checked: true };
        }),
        required: true,
        theme: {
            icon: {
                checked: '[x]',
                unchecked: '[ ]',
                cursor: '>',
            },
        },
    });

    return declared.filter(({ kind }) => selected.includes(kind));
}

/** Finds the resource in the account, or creates it. Gives its id, for the kinds that have one. */
function ensureResource(wranglerCmd: string, { kind, name }: CfResource): { id?: string; existed: boolean } {
    const wrangler = (args: string, ignoreError = false) => runCommand(`${wranglerCmd} ${args}`, ignoreError);

    if (kind === 'd1') {
        // Wrangler v4+: d1 create/info --json removed, use d1 list --json or parse create output
        const list = wrangler('d1 list --json', true);
        const existing = list
            ? extractJson<{ uuid: string; name: string }[]>(list).find((db) => db.name === name)
            : undefined;
        if (existing) return { id: existing.uuid, existed: true };
        return { id: parseD1CreateOutput(wrangler(`d1 create ${name}`)), existed: false };
    }

    if (kind === 'kv') {
        // Wrangler v4+: kv namespace list/create --json removed, parse text output
        const find = () => {
            const list = wrangler('kv namespace list', true);
            return list
                ? extractJson<{ id: string; title: string }[]>(list).find((ns) => ns.title === name)
                : undefined;
        };
        const existing = find();
        if (existing) return { id: existing.id, existed: true };
        // With --preview Wrangler puts `_preview` behind the title itself
        const title = name.replace(/_preview$/, '');
        try {
            const output = wrangler(`kv namespace create ${title}${title === name ? '' : ' --preview'}`);
            return { id: parseKvCreateOutput(output), existed: false };
        } catch (error) {
            // Create failed (e.g. already exists) - re-fetch list
            const found = find();
            if (found) return { id: found.id, existed: true };
            throw error;
        }
    }

    if (kind === 'r2') {
        // The name to its end, so that "files" is not found in "files-preview"
        const exists = new RegExp(`name:\\s*${escapeRegExp(name)}(?![a-z0-9-])`);
        if (exists.test(wrangler('r2 bucket list', true))) return { existed: true };
        wrangler(`r2 bucket create ${name}`);
        return { existed: false };
    }

    const exists = new RegExp(`[|\\u2502]\\s*${escapeRegExp(name)}\\s*[|\\u2502]`);
    if (exists.test(wrangler('queues list', true))) return { existed: true };
    try {
        wrangler(`queues create ${name}`);
        return { existed: false };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('already taken') || message.includes('11009')) return { existed: true };
        throw error;
    }
}

/**
 * The declared resources whose id this run has to find. `--given=A,B` names the ids `otta deploy` was handed. For a
 * database or namespace after the first, a value in the environment counts too: the app has its own then, and one made
 * here would take its place.
 */
function stillWanted(declared: CfResource[], given: string[]): CfResource[] {
    return declared.filter(
        ({ idName, extra }) => !idName || !(given.includes(idName) || (extra && process.env[idName])),
    );
}

async function main() {
    const force = process.argv.includes('--force') || jsonMode;
    const envFlag = process.argv.find((arg) => arg.startsWith('--env='))?.slice('--env='.length);
    const given = process.argv.find((arg) => arg.startsWith('--given='))?.slice('--given='.length);

    log('', NC);
    log(`${BOLD}cf:setup - Cloudflare Resource Creation${NC}`);
    log('', NC);

    // Resolve the app + its resource names from wrangler.jsonc (single source of truth).
    const { appName, packageName, wranglerCmd, resources: declared } = resolveCfApp({ env: envFlag });
    log(`App: ${appName} (${packageName})${envFlag ? `, env ${envFlag}` : ''}`, NC);
    log('', NC);

    // Check wrangler and auth first (fail fast before any prompts)
    try {
        runCommand(`${wranglerCmd} --version`);
    } catch (e) {
        log('Error: wrangler is not installed in the app. Please run "pnpm install" first.', RED);
        process.exit(1);
    }

    log('Checking Cloudflare authentication...', YELLOW);
    const whoamiResult = runCommand(`${wranglerCmd} whoami`, true);
    if (!whoamiResult || whoamiResult.includes('not authenticated')) {
        log('Not logged in to Cloudflare. Run: pnpm cf:login', RED);
        process.exit(1);
    }
    log(`Authenticated as: ${whoamiResult.split('\n')[0]}`, GREEN);
    log('', NC);

    const resources = await selectResources(force, stillWanted(declared, given?.split(',') ?? []));
    log('', NC);

    /** The ids by the names wrangler.jsonc has for them, those of production and those of the preview copies. */
    const ids: Record<'production' | 'preview', Record<string, string>> = { production: {}, preview: {} };
    const failed: string[] = [];
    for (const resource of resources) {
        const label = `${KIND_LABELS[resource.kind]}${resource.preview ? ' (preview copy)' : ''} '${resource.name}'`;
        log(`Setting up ${label}${resource.binding ? ` for ${resource.binding}` : ''}...`, YELLOW);
        try {
            const { id, existed } = ensureResource(wranglerCmd, resource);
            log(`${existed ? 'Already exists.' : 'Created.'}${id ? ` ID: ${id}` : ''}`, GREEN);
            if (id && resource.idName) ids[resource.preview ? 'preview' : 'production'][resource.idName] = id;
        } catch (e) {
            failed.push(label);
            log(`Error setting up ${label}: ${e instanceof Error ? e.message : String(e)}`, RED);
        }
    }

    // Analytics Engine: Workers Analytics Engine (OBCF_ANALYTICS_*)
    log('', NC);
    log('Analytics Engine (OBCF_ANALYTICS_*):', YELLOW);
    log('  - Dataset is auto-created on first write. No setup is needed.', NC);
    log('  - For /analytics page, set `CLOUDFLARE_ACCOUNT_ID` (vars) and', NC);
    log('    `CLOUDFLARE_ANALYTICS_API_TOKEN` (secret) with `Account Analytics` Read permission.', NC);

    // Output the resource IDs CI needs (the names are wrangler.jsonc's env.* placeholders): Workers Builds
    // build variables for the production deploy, GitHub secrets for deploy.yml and the PR previews.
    log('', NC);
    if (failed.length === 0) log('Setup Complete!', GREEN);
    else {
        log(`Setup is NOT complete. These could not be set up: ${failed.join(', ')}`, RED);
        // Not for `otta deploy` (--json): a login that may not list buckets fails here with all of them in place. It
        // stops by itself for an id that is missing, and Wrangler checks the rest.
        if (!jsonMode) process.exitCode = 1;
    }
    log('', NC);
    const print = (title: string, values: Record<string, string>) => {
        if (Object.keys(values).length === 0) return;
        log(title, YELLOW);
        for (const [name, id] of Object.entries(values)) log(`  ${name}=${id}`);
        log('', NC);
    };
    print('Production (Workers Builds build variables, or GitHub secrets for deploy.yml):', ids.production);
    print('Preview (GitHub secrets for the PR previews):', ids.preview);

    // Regenerate cloudflare-env.d.ts so TypeScript types reflect the new/updated bindings
    log('Generating cloudflare-env.d.ts (wrangler types)...', YELLOW);
    try {
        runCommand(`${wranglerCmd} types`);
        log('cloudflare-env.d.ts updated.', GREEN);
    } catch (e) {
        log(`Warning: could not generate cloudflare-env.d.ts: ${e instanceof Error ? e.message : String(e)}`, YELLOW);
        log(`Run manually: cd apps/${appName} && npx wrangler types`, YELLOW);
    }

    // The ids, machine-readable, for `otta deploy`: keyed by the placeholder names of the env block.
    if (jsonMode) console.log(JSON.stringify({ ...ids.production, ...ids.preview }));
}

main().catch((err) => {
    console.error('cf:setup failed:', err);
    process.exit(1);
});
