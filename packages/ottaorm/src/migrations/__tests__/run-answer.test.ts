// What the answer of a run says when the database still differs from the code: a column that stays behind (#291) is no
// failure, and a column that could not be added (#290) is never "up to date".
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoInit, planInit, type AutoInitConfig } from '../auto-init';

function database(...setup: string[]) {
    const db = new DatabaseSync(':memory:');
    for (const sql of setup) db.exec(sql);
    const driver = {
        executeRaw: async (sql: string, params: string[] = []) => ({ results: db.prepare(sql).all(...params) }),
        executeBatch: async (statements: string[]) => statements.forEach((sql) => db.exec(sql)),
    } as never;
    return (config: Omit<AutoInitConfig, 'driver'>) => autoInit({ driver, verbose: false, ...config });
}

const notes = sqliteTable('notes', { id: text('id').primaryKey(), name: text('name') });
const withTitle = sqliteTable('notes', { id: text('id').primaryKey(), title: text('title').notNull() });

beforeEach(() => {
    for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('a column the code no longer has', () => {
    const init = () => database('CREATE TABLE notes (id TEXT PRIMARY KEY, name TEXT, extra TEXT)');

    it('is kept, named, and no failure, on every run', async () => {
        const run = init();
        for (let time = 0; time < 2; time++) {
            const { success, message, details } = await run({ schema: { notes } });
            expect(success).toBe(true);
            expect(message).toBe(
                'No changes detected - database is up to date. Kept columns the code no longer has: notes.extra',
            );
            expect(details.failures).toEqual([]);
            expect(details.columnsKept).toEqual(['notes.extra']);
            expect(details.errors).toEqual([expect.stringContaining('removed columns on notes: extra')]);
        }
    });

    it('makes the run unsuccessful when it must have a value, because the table refuses new rows', async () => {
        const run = database('CREATE TABLE notes (id TEXT PRIMARY KEY, name TEXT, extra TEXT NOT NULL)');
        const { success, message, details } = await run({ schema: { notes } });
        expect(success).toBe(false);
        expect(message).toBe(
            'No changes made. New rows are refused, because these old columns must have a value: notes.extra. Kept columns the code no longer has: notes.extra',
        );
        expect(details.columnsRefusing).toEqual(['notes.extra']);
        // No step failed: what an app does after its tables still goes ahead
        expect(details.failures).toEqual([]);
        expect(details.errors).toEqual([expect.stringMatching(/the table refuses new rows, because extra must/)]);
        expect((await init()({ schema: { notes } })).details.errors[0]).not.toMatch(/refuses/);
    });

    it.each(['DEFAULT NULL', 'default (null)'])('counts %s as no default', async (none) => {
        const run = database(`CREATE TABLE notes (id TEXT PRIMARY KEY, name TEXT, extra TEXT NOT NULL ${none})`);
        const { success, details } = await run({ schema: { notes } });
        expect(success).toBe(false);
        expect(details.columnsRefusing).toEqual(['notes.extra']);
    });

    it.each(["''", "'null'"])('is no failure when it must have a value and has a default: %s', async (value) => {
        const run = database(
            `CREATE TABLE notes (id TEXT PRIMARY KEY, name TEXT, extra TEXT NOT NULL DEFAULT ${value})`,
        );
        const { success, details } = await run({ schema: { notes } });
        expect(success).toBe(true);
        expect(details.columnsRefusing).toEqual([]);
    });

    it('is no failure when SQLite fills it in itself: the only key, an integer', async () => {
        const tags = sqliteTable('tags', { name: text('name') });
        const run = database('CREATE TABLE tags (id integer PRIMARY KEY NOT NULL, name TEXT)');
        const { success, details } = await run({ schema: { tags } });
        expect(success).toBe(true);
        expect(details).toMatchObject({ columnsKept: ['tags.id'], columnsRefusing: [] });
    });

    it('is in the plan as one that stops new rows', async () => {
        const db = new DatabaseSync(':memory:');
        db.exec('CREATE TABLE notes (id TEXT PRIMARY KEY, name TEXT, extra TEXT NOT NULL, old TEXT)');
        const driver = {
            executeRaw: async (sql: string, params: string[] = []) => ({ results: db.prepare(sql).all(...params) }),
        } as never;
        const plan = await planInit({ driver, schema: { notes } });
        expect(plan.leftoverColumns).toEqual([{ table: 'notes', columns: ['extra', 'old'] }]);
        expect(plan.refusingColumns).toEqual([{ table: 'notes', columns: ['extra'] }]);
    });

    it('does not hide a step that failed in the same run', async () => {
        const up = async () => Promise.reject(new Error('no such row'));
        const { success, message } = await init()({ schema: { notes }, customMigrations: [{ name: 'm1', up }] });
        expect(success).toBe(false);
        expect(message).toBe('Migrations completed with 1 error(s). Kept columns the code no longer has: notes.extra');
    });
});

describe('a column that cannot be added', () => {
    it('makes the run unsuccessful, and the message names it', async () => {
        const run = database('CREATE TABLE notes (id TEXT PRIMARY KEY)');
        const { success, message, details } = await run({ schema: { notes: withTitle } });
        expect(success).toBe(false);
        expect(message).toBe('No changes made. Missing columns (NOT NULL without a default): notes.title');
        expect(details.columnsBlocked).toEqual(['notes.title']);
        expect(details.errors).toEqual([expect.stringContaining('Missing columns on notes: title')]);
        // No step failed: what an app does after its tables still goes ahead
        expect(details.failures).toEqual([]);
    });

    it('is named beside the changes the run did make', async () => {
        const more = sqliteTable('notes', {
            id: text('id').primaryKey(),
            title: text('title').notNull(),
            views: integer('views').notNull().default(0),
        });
        const { success, message } = await database('CREATE TABLE notes (id TEXT PRIMARY KEY)')({
            schema: { notes: more },
        });
        expect(success).toBe(false);
        expect(message).toBe('Applied 1 change(s). Missing columns (NOT NULL without a default): notes.title');
    });

    it('is not missing once a migration of the same run has added it', async () => {
        const indexed = sqliteTable('notes', { id: text('id').primaryKey(), title: text('title').notNull() }, (t) => [
            index('notes_title').on(t.title),
        ]);
        for (const table of [withTitle, indexed]) {
            const { success, message, details } = await database('CREATE TABLE notes (id TEXT PRIMARY KEY)')({
                schema: { notes: table },
                customMigrations: [
                    {
                        name: 'add_title',
                        up: async (db) => {
                            await db.executeRaw("ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT ''");
                        },
                    },
                ],
            });
            expect(details.columnsBlocked).toEqual([]);
            expect(success).toBe(true);
            expect(message).toMatch(/^Successfully applied \d change\(s\)$/);
        }
    });
});
