// What `cf:setup --force --json` creates, which is what `otta deploy` runs: the resources the env block declares, and a
// preview copy only where the file declares one. Wrangler is a stand-in here: nothing talks to Cloudflare.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declaredResources, parseJsonc } from '../cli/cf-app';

const execSync = vi.hoisted(() => vi.fn());
vi.mock('child_process', async (original) => ({ ...(await original<typeof import('child_process')>()), execSync }));

const REPO = path.resolve(__dirname, '../../../..');
const roots: string[] = [];

/** The account: what exists in it, by wrangler's words for the kind. */
let account: { d1: Map<string, string>; kv: Map<string, string>; r2: Set<string>; queues: Set<string> };
let created: string[];
let nextId: number;

/** Answers as Wrangler 4 does, in the words cf:setup reads. */
function wrangler(line: string): string {
    const args = line.split(' exec wrangler ')[1] ?? '';
    const name = args.split(' ').find((_word, at, words) => words[at - 1] === 'create') ?? '';
    const hex = (length: number) => (++nextId).toString(16).padStart(length, '0');
    if (args === 'whoami') return 'me@example.com';
    if (args === 'd1 list --json') return JSON.stringify([...account.d1].map(([db, uuid]) => ({ name: db, uuid })));
    if (args === 'kv namespace list') return JSON.stringify([...account.kv].map(([title, id]) => ({ title, id })));
    if (args === 'r2 bucket list') return [...account.r2].map((bucket) => `name:           ${bucket}`).join('\n');
    if (args === 'queues list') return [...account.queues].map((queue) => `│ id │ ${queue} │ 1 │`).join('\n');
    if (args.includes(' create ')) created.push(args);
    if (args.startsWith('d1 create ')) {
        account.d1.set(name, `00000000-0000-0000-0000-${hex(12)}`);
        return `"database_id": "${account.d1.get(name)}"`;
    }
    if (args.startsWith('kv namespace create ')) {
        account.kv.set(name, hex(32));
        return `"id": "${account.kv.get(name)}"`;
    }
    if (args.startsWith('r2 bucket create ')) account.r2.add(name);
    if (args.startsWith('queues create ')) account.queues.add(name);
    return '';
}

function appRoot(config: unknown): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-setup-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'apps/shop'), { recursive: true });
    fs.writeFileSync(path.join(root, 'apps/shop/package.json'), JSON.stringify({ name: 'shop' }));
    fs.writeFileSync(path.join(root, 'apps/shop/wrangler.jsonc'), JSON.stringify(config));
    return root;
}

/** Runs the script the way `otta deploy` does, and gives its last line: the ids. */
async function setUp(root: string, app: string, ...flags: string[]): Promise<Record<string, string>> {
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    const argv = process.argv;
    process.argv = ['node', 'cloudflare-setup', '--force', '--json', `--app=${app}`, ...flags];
    const print = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    created = [];
    try {
        vi.resetModules();
        await import('../cli/cloudflare-setup');
        await vi.waitFor(() => expect(print).toHaveBeenCalled());
        return JSON.parse(String(print.mock.lastCall?.[0]));
    } finally {
        process.argv = argv;
        vi.restoreAllMocks();
        execSync.mockImplementation(wrangler);
    }
}

beforeEach(() => {
    account = { d1: new Map(), kv: new Map(), r2: new Set(), queues: new Set() };
    nextId = 0;
    execSync.mockImplementation(wrangler);
});
afterEach(() => {
    vi.unstubAllEnvs();
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const d1 = (name: string, id: string, more = {}) => ({
    binding: 'DB',
    database_name: name,
    database_id: id,
    ...more,
});

describe('cf:setup --force', () => {
    it('creates one database for an app that declares one database (#288)', async () => {
        const root = appRoot({ name: 'shop', env: { production: { d1_databases: [d1('shop-db', 'SHOP_DB_ID')] } } });
        const ids = await setUp(root, 'shop', '--env=production');
        expect(created).toEqual(['d1 create shop-db']);
        expect(ids).toEqual({ SHOP_DB_ID: account.d1.get('shop-db') });

        expect(await setUp(root, 'shop', '--env=production')).toEqual(ids);
        expect(created).toEqual([]);
    });

    it('creates nothing, and still answers with JSON, for an app that declares nothing', async () => {
        const root = appRoot({ name: 'shop', env: { production: { vars: {} } } });
        expect(await setUp(root, 'shop', '--env=production')).toEqual({});
        expect(created).toEqual([]);
    });

    it('goes by the env block, because an env inherits no binding from the top level', async () => {
        const root = appRoot({
            name: 'shop',
            d1_databases: [d1('shop-db', 'YOUR_ID')],
            queues: { producers: [{ binding: 'Q', queue: 'shop-queue' }] },
            env: { staging: { d1_databases: [d1('shop-db-staging', 'STAGING_ID')] } },
        });
        await setUp(root, 'shop', '--env=staging');
        expect(created).toEqual(['d1 create shop-db-staging']);
    });

    it('makes a preview copy where a binding or env.preview names one, and nowhere else', async () => {
        const root = appRoot({
            name: 'shop',
            r2_buckets: [{ binding: 'FILES', bucket_name: 'files', preview_bucket_name: 'files-try' }],
            env: {
                production: {
                    d1_databases: [d1('shop-db', 'SHOP_DB_ID')],
                    kv_namespaces: [{ binding: 'KV', id: 'SHOP_KV_ID', preview_id: 'SHOP_KV_PREVIEW_ID' }],
                    r2_buckets: [
                        { binding: 'FILES', bucket_name: 'files' },
                        { binding: 'BACKUPS', bucket_name: 'backups' },
                    ],
                    queues: { producers: [{ binding: 'Q', queue: 'jobs' }], consumers: [{ queue: 'jobs' }] },
                },
                preview: { queues: { producers: [{ binding: 'Q', queue: 'jobs-pr' }] } },
            },
        });
        const ids = await setUp(root, 'shop', '--env=production');
        expect([...created].sort()).toEqual([
            'd1 create shop-db',
            'kv namespace create shop-kv',
            'kv namespace create shop-kv-preview',
            'queues create jobs',
            'queues create jobs-pr',
            'r2 bucket create backups',
            'r2 bucket create files',
            'r2 bucket create files-try',
        ]);
        expect(Object.keys(ids).sort()).toEqual(['SHOP_DB_ID', 'SHOP_KV_ID', 'SHOP_KV_PREVIEW_ID']);
    });

    it('finds a preview copy that only env.production names, with and without --env', async () => {
        const root = appRoot({
            name: 'shop',
            d1_databases: [d1('shop-db', 'YOUR_ID')],
            r2_buckets: [{ binding: 'FILES', bucket_name: 'files' }],
            env: {
                production: {
                    d1_databases: [d1('shop-db', 'SHOP_ID', { preview_database_id: 'SHOP_PREVIEW_ID' })],
                    r2_buckets: [{ binding: 'FILES', bucket_name: 'files', preview_bucket_name: 'files-try' }],
                },
            },
        });
        for (const flags of [[], ['--env=production']]) {
            account = { d1: new Map(), kv: new Map(), r2: new Set(), queues: new Set() };
            const ids = await setUp(root, 'shop', ...flags);
            expect(created.sort()).toEqual([
                'd1 create shop-db',
                'd1 create shop-db-preview',
                'r2 bucket create files',
                'r2 bucket create files-try',
            ]);
            expect(Object.keys(ids)).toEqual(['SHOP_ID', 'SHOP_PREVIEW_ID']);
        }
    });

    it('never gives a preview copy without a name the name of what it copies', async () => {
        const root = appRoot({
            name: 'shop',
            env: {
                production: {
                    d1_databases: [d1('orders', 'DB_ID')],
                    r2_buckets: [{ binding: 'FILES', bucket_name: 'files' }],
                },
                preview: {
                    d1_databases: [{ binding: 'DB', database_id: 'DB_PREVIEW_ID' }],
                    r2_buckets: [{ binding: 'FILES' }],
                },
            },
        });
        const ids = await setUp(root, 'shop', '--env=production');
        expect(created).toEqual([
            'd1 create orders',
            'r2 bucket create files',
            'd1 create orders-preview',
            'r2 bucket create files-preview',
        ]);
        expect(ids.DB_PREVIEW_ID).not.toBe(ids.DB_ID);
    });

    it("takes one placeholder in production and preview for one resource, which is production's", async () => {
        const root = appRoot({
            name: 'shop',
            env: {
                production: { d1_databases: [d1('shop-db', 'DB_ID')], kv_namespaces: [{ binding: 'KV', id: 'KV_ID' }] },
                preview: {
                    d1_databases: [d1('shop-db-try', 'DB_ID')],
                    kv_namespaces: [{ binding: 'KV', id: 'KV_ID' }],
                },
            },
        });
        const ids = await setUp(root, 'shop', '--env=production');
        expect(created).toEqual(['d1 create shop-db', 'kv namespace create shop-kv']);
        expect(ids).toEqual({ DB_ID: account.d1.get('shop-db'), KV_ID: account.kv.get('shop-kv') });
    });

    it('finds with --env=preview the copies that the setup of production made', async () => {
        const root = appRoot({
            name: 'shop',
            env: {
                production: {
                    d1_databases: [{ binding: 'DB', database_id: 'DB_ID' }],
                    kv_namespaces: [
                        { binding: 'KV', id: 'KV_ID' },
                        { binding: 'CACHE', id: 'CACHE_ID' },
                    ],
                },
                preview: {
                    d1_databases: [{ binding: 'DB', database_id: 'DB_PREVIEW_ID' }],
                    // In another order: a name goes by the binding, not by its place
                    kv_namespaces: [
                        { binding: 'CACHE', id: 'CACHE_PREVIEW_ID' },
                        { binding: 'KV', id: 'KV_PREVIEW_ID' },
                    ],
                },
            },
        });
        const made = await setUp(root, 'shop', '--env=production');
        expect([...account.kv.keys()].sort()).toEqual([
            'shop-kv',
            'shop-kv-cache',
            'shop-kv-cache-preview',
            'shop-kv-preview',
        ]);
        const found = await setUp(root, 'shop', '--env=preview');
        expect(created).toEqual([]);
        expect(made).toMatchObject(found);
        expect(Object.keys(found).sort()).toEqual(['CACHE_PREVIEW_ID', 'DB_PREVIEW_ID', 'KV_PREVIEW_ID']);
    });

    it('never gives an env without names the names of production', async () => {
        const unnamed = (id: string) => ({
            d1_databases: [{ binding: 'DB', database_id: id }],
            r2_buckets: [{ binding: 'FILES' }],
            queues: { producers: [{ binding: 'JOBS' }] },
        });
        const config = {
            name: 'shop',
            env: {
                production: { ...unnamed('DB_ID'), d1_databases: [d1('orders', 'DB_ID')] },
                preview: unnamed('DB_PREVIEW_ID'),
                staging: unnamed('DB_STAGING_ID'),
            },
        };
        const names = (env: string, preview: boolean) =>
            declaredResources(config, env)
                .filter((resource) => resource.preview === preview)
                .map(({ name }) => name);
        const previews = ['orders-preview', 'shop-bucket-preview', 'shop-queue-preview'];
        expect(names('production', false)).toEqual(['orders', 'shop-bucket', 'shop-queue']);
        expect(names('production', true)).toEqual(previews);
        expect(names('preview', false)).toEqual(previews);
        expect(names('staging', false)).toEqual(['shop-staging-db', 'shop-staging-bucket', 'shop-staging-queue']);
    });

    it('leaves alone what has a real id, and creates no preview copy for one id used twice', async () => {
        const root = appRoot({
            name: 'shop',
            env: {
                production: {
                    d1_databases: [d1('shop-db', 'SHOP_DB_ID', { preview_database_id: 'SHOP_DB_ID' })],
                    kv_namespaces: [
                        { binding: 'KV', id: '0123456789abcdef0123456789abcdef' },
                        { binding: 'KV_CACHE', id: 'CACHE_ID' },
                    ],
                },
            },
        });
        vi.stubEnv('CACHE_ID', 'the one it has');
        await setUp(root, 'shop', '--env=production');
        expect(created).toEqual(['d1 create shop-db']);
    });

    it('creates every database, namespace and queue the block names, but none whose id was given', async () => {
        const root = appRoot({
            name: 'shop',
            env: {
                production: {
                    d1_databases: [d1('one', 'ONE_ID'), { ...d1('two', 'TWO_ID'), binding: 'DB_TWO' }],
                    kv_namespaces: [
                        { binding: 'KV', id: 'KV_ID' },
                        { binding: 'KV_CACHE', id: 'CACHE_ID' },
                    ],
                    queues: { producers: [{ binding: 'Q', queue: 'a' }], consumers: [{ queue: 'a' }, { queue: 'b' }] },
                },
            },
        });
        const ids = await setUp(root, 'shop', '--env=production');
        expect(created).toEqual([
            'd1 create one',
            'd1 create two',
            'kv namespace create shop-kv',
            'kv namespace create shop-kv-kv-cache',
            'queues create a',
            'queues create b',
        ]);
        expect(Object.keys(ids)).toEqual(['ONE_ID', 'TWO_ID', 'KV_ID', 'CACHE_ID']);

        // An app that has run with its own second namespace all along keeps it
        account = { d1: new Map(), kv: new Map(), r2: new Set(), queues: new Set() };
        vi.stubEnv('CACHE_ID', 'the one it has');
        const rest = await setUp(root, 'shop', '--env=production', '--given=ONE_ID');
        expect(Object.keys(rest)).toEqual(['TWO_ID', 'KV_ID']);
        expect(created).toEqual(['d1 create two', 'kv namespace create shop-kv', 'queues create a', 'queues create b']);
    });
});

describe('cf:setup when Cloudflare refuses one', () => {
    it.each([
        ['by hand, ends with an error', [], 1],
        ['for otta deploy, still gives the ids', ['--json'], undefined],
    ])('%s, makes the rest and names what is missing', async (_what, flags, code) => {
        const production = {
            r2_buckets: [{ binding: 'FILES', bucket_name: 'files' }],
            queues: { producers: [{ binding: 'Q', queue: 'jobs' }] },
        };
        vi.spyOn(process, 'cwd').mockReturnValue(appRoot({ name: 'shop', env: { production } }));
        execSync.mockImplementation((line: string) => {
            if (line.includes('r2 bucket create')) throw new Error('R2 is not enabled');
            return wrangler(line);
        });
        const lines: string[] = [];
        const keep = (line: unknown) => void lines.push(String(line));
        vi.spyOn(console, 'log').mockImplementation(keep);
        vi.spyOn(console, 'error').mockImplementation(keep);
        const { argv, exitCode } = process;
        process.argv = ['node', 'cloudflare-setup', '--force', '--app=shop', ...flags];
        created = [];
        try {
            vi.resetModules();
            await import('../cli/cloudflare-setup');
            await vi.waitFor(() => expect(lines.join('\n')).toContain('cloudflare-env.d.ts updated'));
            expect(process.exitCode).toBe(code);
        } finally {
            process.argv = argv;
            process.exitCode = exitCode;
            vi.restoreAllMocks();
        }
        expect(created).toEqual(['queues create jobs']);
        expect(lines.join('\n')).toContain("NOT complete. These could not be set up: R2 Bucket 'files'");
        expect(lines.join('\n')).not.toContain('Setup Complete!');
    });
});

describe('cf:validate', () => {
    /** Runs it to its end, and gives the exit code and what it printed. */
    async function validate(root: string): Promise<{ code: unknown; text: string }> {
        vi.spyOn(process, 'cwd').mockReturnValue(root);
        const argv = process.argv;
        process.argv = ['node', 'cloudflare-validate', '--force', '--app=shop'];
        const lines: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));
        const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
        try {
            vi.resetModules();
            await import('../cli/cloudflare-validate');
            await vi.waitFor(() => expect(exit).toHaveBeenCalled());
            return { code: exit.mock.calls[0][0], text: lines.join('\n') };
        } finally {
            process.argv = argv;
            vi.restoreAllMocks();
            execSync.mockImplementation(wrangler);
        }
    }

    it('looks for what is declared, and is content without the rest', async () => {
        const root = appRoot({ name: 'shop', env: { production: { d1_databases: [d1('shop-db', 'SHOP_DB_ID')] } } });
        account.d1.set('shop-db-preview', 'other');
        const missing = await validate(root);
        expect(missing.code).toBe(1);
        expect(missing.text).toContain('D1 Database: shop-db (DB) not found');

        account.d1.set('shop-db', 'id');
        const found = await validate(root);
        expect(found.code).toBe(0);
        expect(found.text).not.toMatch(/Queue:|R2 Bucket:|KV namespace:/);
    });
});

describe('the apps in this repository', () => {
    const apps = fs
        .readdirSync(path.join(REPO, 'apps'))
        .filter((app) => fs.existsSync(path.join(REPO, 'apps', app, 'wrangler.jsonc')));
    const read = (app: string) =>
        parseJsonc<any>(fs.readFileSync(path.join(REPO, 'apps', app, 'wrangler.jsonc'), 'utf8'));

    it.each(apps)('%s gets everything its env blocks bind, and every id they ask for', async (app) => {
        for (const [env, block] of Object.entries<any>(read(app).env)) {
            account = { d1: new Map(), kv: new Map(), r2: new Set(), queues: new Set() };
            const ids = await setUp(REPO, app, `--env=${env}`);
            for (const db of block.d1_databases ?? []) {
                expect(ids[db.database_id]).toBe(account.d1.get(db.database_name));
                expect(ids[db.database_id]).toBeTruthy();
            }
            for (const kv of block.kv_namespaces ?? []) expect(ids[kv.id]).toBeTruthy();
            for (const { bucket_name } of block.r2_buckets ?? []) expect(account.r2).toContain(bucket_name);
            for (const { queue } of block.queues?.producers ?? []) expect(account.queues).toContain(queue);
            for (const { queue } of block.queues?.consumers ?? []) expect(account.queues).toContain(queue);
        }
    });

    it('otta-web keeps the preview copies its env.preview declares, whose ids CI needs', async () => {
        const ids = await setUp(REPO, 'otta-web', '--env=production');
        expect(Object.keys(ids).sort()).toEqual([
            'D1_DATABASE_ID',
            'D1_PREVIEW_DATABASE_ID',
            'KV_NAMESPACE_ID',
            'KV_PREVIEW_NAMESPACE_ID',
        ]);
        expect([...account.r2].filter((bucket) => bucket.endsWith('-preview'))).toHaveLength(3);
        expect([...account.queues].sort()).toEqual(['ottabase-queue', 'ottabase-queue-preview']);
    });

    it('otta-worker gets a database, a namespace and a bucket: no queue and no preview copy', async () => {
        await setUp(REPO, 'otta-worker', '--env=production');
        expect(created).toEqual([
            'd1 create otta-worker',
            'kv namespace create otta-worker-kv',
            'r2 bucket create otta-worker',
        ]);
    });
});
