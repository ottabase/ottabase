import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoInit, planInit } from '../auto-init';
import type { Migration } from '../index';
import { withMigrationLease } from '../lease';

/** A real SQLite database behind the two calls the migrations make. */
function sqlite(...setup: string[]) {
    const db = new DatabaseSync(':memory:');
    for (const sql of setup) db.exec(sql);
    const executed: string[] = [];
    const executeRaw = async (sql: string, params: unknown[] = []) => {
        executed.push(sql.trim());
        await null; // D1 answers later, which is what lets two runs cross each other
        return { results: db.prepare(sql).all(...(params as string[])) };
    };
    const executeBatch = async (statements: string[]) => {
        db.exec('BEGIN');
        try {
            for (const sql of statements) db.exec(sql);
            db.exec('COMMIT');
        } catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    };
    const everything = () =>
        JSON.stringify(db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all());
    return { db, driver: { executeRaw, executeBatch } as never, executed, everything };
}

const postsTable = sqliteTable(
    'posts',
    {
        id: text('id').primaryKey(),
        title: text('title').notNull(),
        subtitle: text('subtitle'),
        views: integer('views').notNull().default(0),
        slug: text('slug').notNull(),
    },
    (t) => ({ titleIdx: index('posts_title_idx').on(t.title), gone: uniqueIndex('posts_gone_ux').on(t.title) }),
);
const tagsTable = sqliteTable('tags', { id: text('id').primaryKey() }, (t) => ({ idx: index('tags_idx').on(t.id) }));
const schema = { postsTable, tagsTable };

const OLD_POSTS = 'CREATE TABLE posts (id TEXT PRIMARY KEY, title TEXT NOT NULL, mood TEXT)';
const migration = (name: string, up = vi.fn(async () => {}), affectedTables?: string[]): Migration => ({
    name,
    up,
    affectedTables,
});

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('planInit', () => {
    it('says what a run would do, and changes nothing', async () => {
        const { driver, executed, everything } = sqlite(OLD_POSTS, 'CREATE TABLE visitors (id TEXT)');
        const before = everything();
        const up = vi.fn(async () => {});

        const plan = await planInit({
            driver,
            schema,
            customMigrations: [migration('m1', up)],
            suppressIndexes: ['posts_gone_ux'],
        });

        expect(plan.tables).toEqual(['posts', 'tags']);
        expect(plan.otherTables).toEqual(['visitors']);
        expect(plan.createTables).toMatchObject([{ table: 'tags', columns: ['id'] }]);
        expect(plan.addColumns.map(({ table, column, type }) => [table, column, type])).toEqual([
            ['posts', 'subtitle', 'text'],
            ['posts', 'views', 'integer'],
        ]);
        expect(plan.addColumns[1].sql).toBe('ALTER TABLE "posts" ADD COLUMN "views" integer DEFAULT 0 NOT NULL');
        // The suppressed one is a migration's to drop, not a difference
        expect(plan.createIndexes.map(({ index }) => index)).toEqual(['posts_title_idx', 'tags_idx']);
        expect(plan.blockedColumns).toEqual([{ table: 'posts', column: 'slug', type: 'text' }]);
        expect(plan.leftoverColumns).toEqual([{ table: 'posts', columns: ['mood'] }]);
        expect(plan.rebuildTables).toEqual([]);
        expect(plan.runMigrations).toEqual(['m1']);

        expect(everything()).toBe(before);
        expect(up).not.toHaveBeenCalled();
        expect(executed.every((sql) => /^(SELECT|PRAGMA table_info)/.test(sql))).toBe(true);
    });

    it('is what the run then does, and nothing is left to plan after it', async () => {
        const { driver } = sqlite();
        const config = { driver, schema, customMigrations: [migration('m1')] };
        const plan = await planInit(config);
        const { success, details } = await autoInit(config);

        expect(success).toBe(true);
        expect(details.tablesCreated).toEqual(plan.createTables.map(({ table }) => table));
        expect(details.indexesCreated).toEqual(plan.createIndexes.map(({ table, index }) => `${table}.${index}`));
        expect(details.customMigrationsRun).toEqual(plan.runMigrations);

        expect(await planInit(config)).toMatchObject({
            createTables: [],
            addColumns: [],
            createIndexes: [],
            runMigrations: [],
            doneMigrations: ['m1'],
        });
        const again = await autoInit(config);
        expect(again.message).toMatch(/^No changes detected/);
        expect(again.details.indexesCreated).toEqual([]);
        expect(again.details.indexesEnsured).toContain('posts.posts_title_idx');
    });

    it('drops a column only with leave to, and says so before and after', async () => {
        const { db, driver, everything } = sqlite(
            'CREATE TABLE tags (id TEXT PRIMARY KEY, colour TEXT)',
            'CREATE INDEX tags_idx ON tags (id)',
            "INSERT INTO tags VALUES ('a', 'red')",
        );
        const before = everything();
        const swap = migration('swap', undefined, ['tags']);
        const config = { driver, schema: { tagsTable }, customMigrations: [swap] };
        await autoInit(config);
        expect(everything()).toContain('colour');
        expect(before).toContain('colour');

        const plan = await planInit({ ...config, allowDestructive: true });
        expect(plan.rebuildTables).toMatchObject([{ table: 'tags', dropped: ['colour'] }]);
        expect(plan.runMigrations).toEqual(['swap']);
        expect(everything()).toContain('colour');

        const { success, message, details } = await autoInit({ ...config, allowDestructive: true });
        expect(success).toBe(true);
        expect(message).toBe('Successfully applied 2 change(s). Deleted columns: tags.colour');
        expect(details).toMatchObject({ tablesRebuilt: ['tags'], columnsDropped: ['tags.colour'] });
        expect(details.customMigrationsRun).toEqual(['swap']);
        expect(everything()).not.toContain('colour');
        expect(everything()).toContain('tags_idx');
        expect(db.prepare('SELECT * FROM tags').all()).toEqual([{ id: 'a' }]);
    });

    it('does not take a read that fails for an empty database', async () => {
        const driver = { executeRaw: async () => Promise.reject(new Error('D1 is away')) } as never;
        await expect(planInit({ driver, schema })).rejects.toThrow('D1 is away');
        const { success, details } = await autoInit({ driver, schema });
        expect(success).toBe(false);
        expect(details.errors).toEqual(['Auto-migration failed: D1 is away']);
    });
});

describe('withMigrationLease', () => {
    it('lets two runs of the same moment do the work once', async () => {
        const { driver } = sqlite(OLD_POSTS);
        const up = vi.fn(async () => new Promise<void>((resolve) => setTimeout(resolve, 30)));
        const run = () =>
            withMigrationLease(driver, () => autoInit({ driver, schema, customMigrations: [migration('m1', up)] }), {
                pollMs: 5,
            });

        const [one, two] = await Promise.all([run(), run()]);
        expect(up).toHaveBeenCalledTimes(1);
        const added = [one, two].map((result) => (result.ran ? result.value.details.columnsAdded.length : -1));
        expect(added.sort()).toEqual([0, 2]);
        // `slug` cannot be added and `mood` is left over, which is said and is no failure of a step
        for (const result of [one, two]) {
            expect(result.ran && result.value.details).toMatchObject({
                failures: [],
                columnsBlocked: ['posts.slug'],
                columnsKept: ['posts.mood'],
            });
        }
    });

    it('gives up when the other run does not end, and takes over what a dead one left behind', async () => {
        const { db, driver } = sqlite();
        const work = vi.fn(async () => 'done');
        expect(await withMigrationLease(driver, work)).toEqual({ ran: true, value: 'done' });

        const until = Date.now() + 60_000;
        db.exec(`INSERT INTO _ottabase_migration_lease VALUES (1, 'somebody', ${until})`);
        expect(await withMigrationLease(driver, work, { waitMs: 20, pollMs: 5 })).toEqual({ ran: false });
        expect(work).toHaveBeenCalledTimes(1);

        db.exec('UPDATE _ottabase_migration_lease SET expires_at = 1');
        expect(await withMigrationLease(driver, work, { waitMs: 0 })).toEqual({ ran: true, value: 'done' });
        expect(db.prepare('SELECT * FROM _ottabase_migration_lease').all()).toEqual([]);
    });

    it('is given back when the work throws', async () => {
        const { driver } = sqlite();
        await expect(withMigrationLease(driver, async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
        expect(await withMigrationLease(driver, async () => 1, { waitMs: 0 })).toEqual({ ran: true, value: 1 });
    });
});
