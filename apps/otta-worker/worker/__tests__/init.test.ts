// The two ways to create the tables, POST /api/admin/init and POST /api/fleet/init, over a real SQLite database with the
// template's own tables. The status has to say whether the database is complete.
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';
import { resetDbConnectionForTests } from '../lib/db-utils';

/** A D1 binding over an in-memory SQLite database: the calls Drizzle and the migrations make. */
function sqliteD1(db: DatabaseSync): D1Database {
    const prepare = (sql: string) => {
        let params: any[] = [];
        const statement = {
            bind: (...values: unknown[]) => {
                params = values.map((value) => (typeof value === 'boolean' ? Number(value) : (value ?? null)));
                return statement;
            },
            all: async () => ({ results: db.prepare(sql).all(...params), success: true, meta: {} }),
            raw: async () =>
                db
                    .prepare(sql)
                    .all(...params)
                    .map((row) => Object.values(row as object)),
            first: async () => db.prepare(sql).get(...params) ?? null,
            run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
        };
        return statement;
    };
    const batch = async (statements: Array<{ all(): Promise<unknown> }>) => Promise.all(statements.map((s) => s.all()));
    return { prepare, batch } as unknown as D1Database;
}

let db: DatabaseSync;
let env: CloudflareEnv;
beforeEach(() => {
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
    resetDbConnectionForTests();
    db = new DatabaseSync(':memory:');
    env = {
        APP_ID: 'test-app',
        ENVIRONMENT: 'production',
        ADMIN_TOKEN: 'operator-secret',
        FLEET_TOKEN: 'beacon',
        OBCF_D1: sqliteD1(db),
    } as unknown as CloudflareEnv;
});
afterEach(() => vi.restoreAllMocks());

async function post(path: string, token: string) {
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const request = new Request(`https://worker.test${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
    });
    const response = await worker.fetch(request, env, ctx);
    return { status: response.status, data: ((await response.json()) as { data: any }).data };
}
const init = () => post('/api/admin/init', 'operator-secret');
const fleetInit = () => post('/api/fleet/init', 'beacon');

describe('POST /api/admin/init', () => {
    it('answers 200 on an empty database and again when there is nothing left to do', async () => {
        const first = await init();
        expect(first).toMatchObject({ status: 200, data: { success: true } });
        expect(first.data.seededSchedules).toContain('vault:backup');
        expect(await init()).toMatchObject({
            status: 200,
            data: { success: true, message: 'No changes detected - database is up to date' },
        });
    });

    it('answers 200 while a table keeps a column the code no longer has, and names it', async () => {
        await init();
        db.exec('ALTER TABLE scheduled_tasks ADD COLUMN mood TEXT');
        for (let time = 0; time < 2; time++) {
            const { status, data } = await init();
            expect(status).toBe(200);
            expect(data.message).toMatch(/Kept columns the code no longer has: scheduled_tasks\.mood$/);
        }
        const fleet = await fleetInit();
        expect(fleet).toMatchObject({ status: 200, data: { success: true } });
        expect(fleet.data.details.columnsKept).toEqual(['scheduled_tasks.mood']);
    });

    it('answers 500 while a column the code needs is missing, and names it', async () => {
        await init();
        db.exec('ALTER TABLE scheduled_tasks DROP COLUMN schedule');
        const { status, data } = await init();
        expect(status).toBe(500);
        expect(data).toMatchObject(WITHOUT_SCHEDULE);
    });
});

// NOT NULL without a default, so no run can add it. The schedules cannot be read without it either
const WITHOUT_SCHEDULE = {
    success: false,
    message: 'No changes made. Missing columns (NOT NULL without a default): scheduled_tasks.schedule',
    details: { failures: ['The schedules were not seeded. What `errors` says may be why'] },
    seededSchedules: [],
};

describe('a kept column that must have a value', () => {
    it('makes POST /api/admin/init answer 500, because the table refuses new rows', async () => {
        await init();
        db.exec('ALTER TABLE scheduled_tasks RENAME TO old_tasks');
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'old_tasks'").get() as any;
        db.exec(`${sql.replace(/old_tasks/, 'scheduled_tasks').replace('(', '(mood TEXT NOT NULL, ')}`);
        const columns = db
            .prepare('PRAGMA table_info(old_tasks)')
            .all()
            .map((row: any) => `"${row.name}"`)
            .join(', ');
        // Every schedule is there already, so nothing after the tables fails
        db.exec(
            `INSERT INTO scheduled_tasks (mood, ${columns}) SELECT 'fine', ${columns} FROM old_tasks; DROP TABLE old_tasks`,
        );
        const { status, data } = await init();
        expect(status).toBe(500);
        expect(data).toMatchObject({
            success: false,
            details: { failures: [], columnsRefusing: ['scheduled_tasks.mood'] },
        });
        expect(data.message).toMatch(
            /New rows are refused, because these old columns must have a value: scheduled_tasks\.mood/,
        );
    });
});

describe('POST /api/fleet/init', () => {
    it('gives the same result as the admin route, also when the schedules cannot be seeded', async () => {
        const first = await fleetInit();
        expect(first).toMatchObject({ status: 200, data: { success: true } });
        expect(first.data.seededSchedules).toContain('vault:backup');

        db.exec('ALTER TABLE scheduled_tasks DROP COLUMN schedule');
        const { status, data } = await fleetInit();
        // The package answers 200 once init has run to its end; `success` tells how it went
        expect(status).toBe(200);
        expect(data).toMatchObject(WITHOUT_SCHEDULE);
        expect((await init()).data).toEqual({ ...data, timestamp: expect.any(Number) });
    });

    it('names a kept column that must have a value, when no schedule can be written because of it', async () => {
        await init();
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'scheduled_tasks'").get() as any;
        db.exec(`DROP TABLE scheduled_tasks; ${sql.replace('(', '(mood TEXT NOT NULL, ')}`);
        for (const run of [init, fleetInit]) {
            const { data } = await run();
            expect(data.success).toBe(false);
            expect(data.message).toMatch(/Kept columns the code no longer has: scheduled_tasks\.mood$/);
            expect(data.details.errors.join()).toMatch(/refuses new rows, because mood must have a value/);
            expect(data.details.failures).toEqual(WITHOUT_SCHEDULE.details.failures);
        }
    });
});
