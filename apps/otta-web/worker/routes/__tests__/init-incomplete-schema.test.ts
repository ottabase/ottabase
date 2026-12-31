// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Init on a database that differs from the code in a way a run leaves alone: a column the code needs and the run cannot
// add (NOT NULL without a default), and a column the code no longer has. Through the Worker's own fetch handler, both
// ways in: POST /api/ottaorm/init, which goes on with the seeds that follow the tables, and the setup wizard's step.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { resetDbConnectionForTests } from '../../lib/db-utils';

const ORIGIN = 'https://app.test';
const SECRET = 'a-secret-for-the-test';
const MISSING = /Missing columns \(NOT NULL without a default\): .*user_groups\.name/;

let env: CloudflareEnv;
beforeEach(() => {
    for (const method of ['log', 'warn', 'info', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation(() => undefined);
    }
    resetDbConnectionForTests();
    env = {
        OBCF_D1: sqliteD1(),
        OBCF_KV: memoryKv(),
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        MIGRATION_SECRET: SECRET,
        BOOTSTRAP_OWNER_SECRET: SECRET,
    } as unknown as CloudflareEnv;
});
afterEach(() => vi.restoreAllMocks());

async function post(path: string) {
    const waiting: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => waiting.push(work), passThroughOnException: () => undefined };
    const request = new Request(`${ORIGIN}${path}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${SECRET}`,
            'X-Bootstrap-Secret': SECRET,
        },
        body: '{}',
    });
    const response = await workerHandler.fetch!(request, env, ctx as unknown as ExecutionContext);
    const body = (await response.json()) as any;
    await Promise.all(waiting);
    return { status: response.status, body };
}
const init = () => post('/api/ottaorm/init');
const setUp = () => post('/__bootstrap__/api/init');
const exec = (sql: string) => env.OBCF_D1.prepare(sql).run();

describe('a column the code needs and a run cannot add', () => {
    // user_groups.name is NOT NULL without a default
    beforeEach(() =>
        exec('CREATE TABLE user_groups (id TEXT PRIMARY KEY, organization_id TEXT, slug TEXT, created_by TEXT)'),
    );

    it('is named by the run, which still does what follows the tables', async () => {
        const { status, body } = await init();
        expect(status).toBe(200);
        expect(body.success).toBe(false);
        expect(body.message).toMatch(MISSING);
        expect(body.failures).toEqual([]);
        expect(body.packages.seededTasks).toContain('audit:prune');
    });

    it('is named by the run also when it stops what follows the tables', async () => {
        await init();
        await exec('ALTER TABLE scheduled_tasks DROP COLUMN schedule');
        const { status, body } = await init();
        expect(status).toBe(200);
        expect(body.success).toBe(false);
        expect(body.message).toMatch(/Missing columns .*scheduled_tasks\.schedule/);
        expect(body.failures).toEqual(['What follows the tables did not finish. What `errors` says may be why']);
    });

    it('is named by the setup wizard, which may go on', async () => {
        const { status, body } = await setUp();
        expect(status).toBe(200);
        expect(body.success).toBe(true);
        expect(body.message).toMatch(MISSING);
        expect(body.autoInit.columnsBlocked).toContain('user_groups.name');
    });
});

describe('a column the code no longer has', () => {
    it('is named by the run when nothing can be written because of it', async () => {
        await init();
        const table = await env.OBCF_D1.prepare("SELECT sql FROM sqlite_master WHERE name = 'scheduled_tasks'").first<{
            sql: string;
        }>();
        await exec('DROP TABLE scheduled_tasks');
        await exec(table!.sql.replace('(', '(mood TEXT NOT NULL, '));
        const { status, body } = await init();
        expect(status).toBe(200);
        expect(body.success).toBe(false);
        expect(body.message).toMatch(/Kept columns the code no longer has: scheduled_tasks\.mood$/);
        expect(body.details.errors.join()).toMatch(/refuses new rows, because mood must have a value/);
        expect(body.failures).toEqual(['What follows the tables did not finish. What `errors` says may be why']);
    });

    it('is kept without a failure, by the run and by the setup wizard', async () => {
        await init();
        await exec('ALTER TABLE user_groups ADD COLUMN mood text');
        for (const run of [init, setUp]) {
            const { status, body } = await run();
            expect(status).toBe(200);
            expect(body.success).toBe(true);
            expect(body.message).toMatch(/Kept columns the code no longer has: user_groups\.mood$/);
        }
    });
});
