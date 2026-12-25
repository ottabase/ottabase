// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Admin > Migrations asks what a run would do before it runs anything. This drives the Worker's own fetch handler over
// SQLite with the app's real tables, packages and migrations: the question (`dryRun`) writes nothing, the run does what
// the question said, and the audit log has a row only for a run that changed something.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { clearConnection, hasConnection } from '@ottabase/ottaorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { resetDbConnectionForTests } from '../../lib/db-utils';
import type { MigrationPreview } from '../ottaorm-init';

const ORIGIN = 'https://my-app.test';
const MIGRATION_SECRET = 'a-migration-secret-for-the-test';

let env: CloudflareEnv;
let kv: ReturnType<typeof memoryKv>;

beforeEach(() => {
    for (const method of ['log', 'warn', 'info', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation(() => undefined);
    }
    resetDbConnectionForTests();
    if (hasConnection('default')) clearConnection('default');
    kv = memoryKv();
    env = {
        OBCF_D1: sqliteD1(),
        OBCF_KV: kv,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        MIGRATION_SECRET,
    } as unknown as CloudflareEnv;
});

async function init(body: Record<string, unknown> = {}, secret = MIGRATION_SECRET) {
    const waiting: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => waiting.push(work), passThroughOnException: () => undefined };
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}/api/ottaorm/init`, {
            method: 'POST',
            headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        env,
        ctx as unknown as ExecutionContext,
    );
    const answer = await response.json();
    await Promise.all(waiting);
    return { status: response.status, body: answer as any };
}
const preview = async (body: Record<string, unknown> = {}) =>
    (await init({ ...body, dryRun: true })).body as MigrationPreview;

const db = () => createD1Driver(env.OBCF_D1);
const rows = async (sql: string) => ((await db().executeRaw(sql)).results ?? []) as Record<string, any>[];
const shape = () => rows('SELECT type, name, sql FROM sqlite_master ORDER BY name');
const audited = () => rows("SELECT status, changes FROM audit_logs WHERE action = 'migrate' ORDER BY created_at");

describe('POST /api/ottaorm/init', () => {
    it('says what an empty database is missing and creates none of it', async () => {
        const answer = await preview();
        expect(answer.dryRun).toBe(true);
        expect(answer.plan.createTables.map(({ table }) => table)).toEqual(answer.plan.tables);
        expect(answer.plan.tables.length).toBeGreaterThan(15);
        expect(answer.pending.tasks).toContain('audit:prune');
        expect(answer.pending.packages.find(({ key }) => key === 'core')).toMatchObject({ transition: 'install' });
        expect(answer.destructive).toEqual({ allowed: false, always: false });

        expect((await shape()).filter(({ name }) => !String(name).startsWith('_ottabase'))).toEqual([]);
        expect([...kv.store.keys()].filter((key) => key.includes(':packages:'))).toEqual([]);
    });

    it('asks the same secret for the question as for the run', async () => {
        expect((await init({ dryRun: true }, 'a guess')).status).toBe(401);
        expect((await init({}, 'a guess')).status).toBe(401);
    });

    it('runs what the plan said, once, and then has nothing left to say', async () => {
        const before = await preview();
        const ran = await init();
        expect(ran.body.success).toBe(true);
        expect(ran.body.changes['tables created']).toEqual(before.plan.createTables.map(({ table }) => table));
        expect(ran.body.changes['migrations run'] ?? []).toEqual(before.plan.runMigrations);
        expect(ran.body.changes['tasks scheduled']).toEqual(before.pending.tasks);
        expect(ran.body.changes['packages set up']).toEqual(before.pending.packages.map(({ key }) => key));

        const { plan, pending } = await preview();
        expect(plan).toMatchObject({
            createTables: [],
            addColumns: [],
            createIndexes: [],
            runMigrations: [],
            blockedColumns: [],
            leftoverColumns: [],
        });
        expect(plan.otherTables.every((name) => name.startsWith('_ottabase_'))).toBe(true);
        expect(pending).toEqual({ tasks: [], packages: [] });

        expect((await init()).body.changes).toEqual({});
        // The run that built the database, and neither the questions nor the run that found nothing
        expect(await audited()).toHaveLength(1);
    });

    it('names the column it adds, on the page and in the audit log', async () => {
        await init();
        await db().executeRaw('ALTER TABLE user_groups DROP COLUMN description');
        const { plan } = await preview();
        expect(plan.addColumns.map(({ table, column }) => `${table}.${column}`)).toEqual(['user_groups.description']);

        // Two people press at the same moment
        const [one, two] = await Promise.all([init(), init()]);
        expect([one, two].map(({ status }) => status)).toEqual([200, 200]);
        const added = [one, two].flatMap(({ body }) => body.changes['columns added'] ?? []);
        expect(added).toEqual(['user_groups.description']);

        const last = (await audited()).at(-1)!;
        expect(await audited()).toHaveLength(2);
        expect(last.status).toBe('success');
        expect(JSON.parse(last.changes)).toMatchObject({ 'columns added': { to: 'user_groups.description' } });
    });

    it('drops what the code no longer has only when told to, and leaves a trail when it does', async () => {
        await init();
        await db().executeRaw('ALTER TABLE user_groups ADD COLUMN mood text');
        expect((await preview()).plan).toMatchObject({
            leftoverColumns: [{ table: 'user_groups', columns: ['mood'] }],
            rebuildTables: [],
        });
        await init();
        expect(JSON.stringify(await shape())).toContain('mood');
        expect(await audited()).toHaveLength(1);

        const asked = await preview({ allowDestructive: true });
        expect(asked.plan.rebuildTables).toMatchObject([{ table: 'user_groups', dropped: ['mood'] }]);
        expect(asked.destructive).toEqual({ allowed: true, always: false });
        expect(JSON.stringify(await shape())).toContain('mood');

        const { body } = await init({ allowDestructive: true });
        expect(body.changes).toEqual({ 'columns dropped': ['user_groups.mood'] });
        expect(JSON.stringify(await shape())).not.toContain('mood');
        expect(JSON.parse((await audited()).at(-1)!.changes)).toEqual({
            'columns dropped': { to: 'user_groups.mood' },
        });
    });

    it('says when the server lets every run delete', async () => {
        env.MIGRATION_ALLOW_DESTRUCTIVE = 'true';
        expect((await preview()).destructive).toEqual({ allowed: true, always: true });
    });

    it('answers 409 and does nothing while another run is going', async () => {
        await init();
        await db().executeRaw(
            `INSERT INTO _ottabase_migration_lease (id, holder, expires_at) VALUES (1, 'x', ${Date.now() + 86_400_000})`,
        );
        // Every look at the clock is four seconds later, so the wait is over after a few
        const start = Date.now();
        let looks = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => start + 4000 * looks++);
        const { status, body } = await init();
        vi.mocked(Date.now).mockRestore();
        expect(status).toBe(409);
        expect(body.code).toBe('MIGRATION_RUNNING');
        expect(await audited()).toHaveLength(1);
    });
});
