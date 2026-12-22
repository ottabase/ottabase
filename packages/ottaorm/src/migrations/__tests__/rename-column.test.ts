import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoInit, type AutoInitConfig } from '../auto-init';

// A renamed column must keep its data on every way through init. Runs on a real SQLite database, because
// what matters is the rows that are left, not the statements that were sent.

const notesTable = sqliteTable('notes', { id: text('id').primaryKey(), content: text('content') });
const renameMap = { notes: { body: 'content' } };

function database(...statements: string[]) {
    // D1 reads a double-quoted name it does not know as text, instead of refusing the statement
    const db = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true });
    for (const sql of statements) db.exec(sql);
    let failing: RegExp | null = null;
    const run = (sql: string, params: unknown[] = []) => {
        if (failing?.test(sql)) {
            failing = null;
            throw new Error('D1_ERROR: network connection lost');
        }
        return { results: db.prepare(sql).all(...(params as string[])) };
    };
    const driver = {
        executeRaw: async (sql: string, params?: unknown[]) => run(sql, params),
        // One transaction, as D1's batch() is
        executeBatch: async (batch: string[]) => {
            db.exec('BEGIN');
            try {
                batch.forEach((sql) => run(sql));
                db.exec('COMMIT');
            } catch (error) {
                db.exec('ROLLBACK');
                throw error;
            }
        },
    };
    return {
        exec: (sql: string) => db.exec(sql),
        /** The next statement like this one fails, once. */
        failOnce: (sql: RegExp) => {
            failing = sql;
        },
        rows: (sql = 'SELECT * FROM notes ORDER BY id') => run(sql).results.map((row) => ({ ...row })),
        init: (options: Partial<AutoInitConfig> = {}) =>
            autoInit({ driver: driver as never, schema: { notesTable }, verbose: false, ...options }),
    };
}

const oldNotes = [
    'CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT)',
    "INSERT INTO notes VALUES ('1', 'hello'), ('2', NULL)",
];
const indexNames = "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name";

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('a column declared in renameMap', () => {
    it.each([false, true])('is renamed with its data (allowDestructive: %s)', async (allowDestructive) => {
        const db = database(...oldNotes);

        const result = await db.init({ renameMap, allowDestructive });

        expect(result).toMatchObject({ success: true, message: 'Successfully applied 1 change(s)' });
        expect(result.details.columnsRenamed).toEqual(['notes.body -> content']);
        expect(result.details.columnsDropped).toEqual([]);
        expect(db.rows()).toEqual([
            { id: '1', content: 'hello' },
            { id: '2', content: null },
        ]);
        await expect(db.init({ renameMap, allowDestructive })).resolves.toMatchObject({
            success: true,
            message: 'No changes detected - database is up to date',
        });
    });

    it('is renamed when it is NOT NULL without a default, which init could not add as a new column', async () => {
        const strict = sqliteTable('notes', { id: text('id').primaryKey(), content: text('content').notNull() });
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT NOT NULL)',
            "INSERT INTO notes VALUES ('1', 'hello')",
        );

        await expect(db.init({ schema: { strict }, renameMap })).resolves.toMatchObject({ success: true });
        expect(db.rows()).toEqual([{ id: '1', content: 'hello' }]);
        expect(() => db.exec("INSERT INTO notes (id) VALUES ('2')")).toThrow(/NOT NULL/);
    });

    it('keeps its index', async () => {
        const db = database(...oldNotes, 'CREATE UNIQUE INDEX notes_body ON notes (body)');

        await db.init({ renameMap });

        expect(db.rows(indexNames)).toEqual([{ name: 'notes_body' }]);
        expect(() => db.exec("INSERT INTO notes VALUES ('3', 'hello')")).toThrow(/UNIQUE/);
    });

    it.each(['a', 'b'])('reaches its present name from "%s", after two renames', async (name) => {
        const db = database(
            `CREATE TABLE notes (id TEXT PRIMARY KEY, ${name} TEXT)`,
            "INSERT INTO notes VALUES ('1', 'hello')",
        );

        await db.init({ renameMap: { notes: { a: 'b', b: 'content' } }, allowDestructive: true });

        expect(db.rows()).toEqual([{ id: '1', content: 'hello' }]);
    });

    it('changes nothing on a new database', async () => {
        const db = database();

        await expect(db.init({ renameMap })).resolves.toMatchObject({ success: true });
        await expect(db.init({ renameMap })).resolves.toMatchObject({ success: true });
        expect(db.rows()).toEqual([]);
    });
});

describe('a rename in a run that is cut short', () => {
    it.each([
        ['the list of tables', /FROM sqlite_master/],
        ['the columns of the table', /table_info\("notes"\)/],
        ['the rename itself', /RENAME COLUMN/],
    ])('is done by the next run when %s failed', async (_name, statement) => {
        for (const ranBefore of [false, true]) {
            const db = database(...oldNotes);
            if (ranBefore) await db.init();
            db.failOnce(statement);
            const first = await db.init({ renameMap, allowDestructive: true });
            expect(first.success).toBe(false);

            await db.init({ renameMap, allowDestructive: true });

            expect(db.rows()[0]).toMatchObject({ id: '1', content: 'hello' });
        }
    });

    it.each(['a renamed', 'a new'])(
        'takes over what an older version wrote after a rollback, on %s database',
        async (kind) => {
            const old = { notes: sqliteTable('notes', { id: text('id').primaryKey(), body: text('body') }) };
            const db = kind === 'a new' ? database() : database(...oldNotes);
            await db.init({ renameMap });
            // Roll back: the old version's init adds its column again, and new notes go there
            await db.init({ schema: old });
            db.exec("INSERT INTO notes (id, body) VALUES ('7', 'from the old version')");

            await db.init({ renameMap, allowDestructive: true });
            await db.init({ renameMap, allowDestructive: true });

            expect(db.rows().at(-1)).toEqual({ id: '7', content: 'from the old version' });
        },
    );
});

describe('a rename declared after init already added the new, empty column', () => {
    it('fills the empty rows once, keeps what was written since, and keeps the old column', async () => {
        const db = database(...oldNotes, "INSERT INTO notes VALUES ('3', 'old')");
        await db.init();
        db.exec("UPDATE notes SET content = 'new' WHERE id = '3'");

        // Not deleted in the run that copied, so that someone can look at the rows first
        const result = await db.init({ renameMap, allowDestructive: true });

        expect(result.details.columnsDropped).toEqual([]);
        expect(result.details.errors).toEqual([expect.stringContaining('the next destructive run deletes body')]);
        expect(result.details.columnsRenamed).toEqual(['notes.body -> content (copied, old column kept)']);
        expect(db.rows()).toEqual([
            { id: '1', body: 'hello', content: 'hello' },
            { id: '2', body: null, content: null },
            { id: '3', body: 'old', content: 'new' },
        ]);

        // Someone clears a note. Neither the next init nor the destructive one brings the old text back.
        db.exec("UPDATE notes SET content = NULL WHERE id = '1'");
        await db.init({ renameMap });
        const last = await db.init({ renameMap, allowDestructive: true });

        expect(last).toMatchObject({
            success: true,
            message: 'Successfully applied 1 change(s). Deleted columns: notes.body',
        });
        expect(db.rows()).toEqual([
            { id: '1', content: null },
            { id: '2', content: null },
            { id: '3', content: 'new' },
        ]);
    });

    it('treats a row at the default of the new column as empty', async () => {
        const withDefault = sqliteTable('notes', {
            id: text('id').primaryKey(),
            content: text('content').default("it's empty").notNull(),
            pinned: integer('pinned').default(0).notNull(),
        });
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT, sticky INTEGER)',
            "INSERT INTO notes VALUES ('1', 'hello', 1)",
        );
        await db.init({ schema: { withDefault } });

        await db.init({ schema: { withDefault }, renameMap: { notes: { body: 'content', sticky: 'pinned' } } });

        expect(db.rows()).toMatchObject([{ id: '1', content: 'hello', pinned: 1 }]);
    });

    it('uses the default the database has, also when the model has a newer one', async () => {
        const model = (value: string) => ({
            notes: sqliteTable('notes', {
                id: text('id').primaryKey(),
                content: text('content').default(value).notNull(),
            }),
        });
        const db = database(...oldNotes);
        await db.init({ schema: model('first') });

        await db.init({ schema: model('second'), renameMap });

        expect(db.rows()[0]).toMatchObject({ id: '1', content: 'hello' });
    });

    it('does not bring a cleared value back when the column is renamed again', async () => {
        const named = (name: string) => ({
            notes: sqliteTable('notes', { id: text('id').primaryKey(), content: text(name) }),
        });
        const db = database(...oldNotes);
        await db.init({ schema: named('middle') });
        await db.init({ schema: named('middle'), renameMap: { notes: { body: 'middle' } } });
        db.exec("UPDATE notes SET middle = NULL WHERE id = '1'");

        await db.init({ renameMap: { notes: { body: 'middle', middle: 'content' } } });

        expect(db.rows()[0]).toEqual({ id: '1', body: 'hello', content: null });
    });

    it('renames in place when the new column could not be added, and leaves no index on a missing column', async () => {
        const strict = {
            notes: sqliteTable('notes', { id: text('id').primaryKey(), content: text('content').notNull() }, (t) => [
                uniqueIndex('notes_content').on(t.content),
                index('notes_filled')
                    .on(t.id)
                    .where(sql`${t.content} <> ''`),
            ]),
        };
        const db = database(...oldNotes, "DELETE FROM notes WHERE id = '2'");

        const first = await db.init({ schema: strict });
        expect(first.details.errors.join('\n')).toMatch(
            /index notes_content on notes: the table has no column content/,
        );
        expect(first.details.errors.join('; ')).toContain('index notes_filled on notes: the table has no column');
        expect(db.rows(indexNames)).toEqual([]);
        // An index an older init made on the column that is not there. D1 then refuses the rename.
        db.exec('CREATE UNIQUE INDEX notes_content ON notes ("content")');
        db.exec(`CREATE INDEX notes_filled ON notes (id) WHERE "content" <> ''`);

        const second = await db.init({ schema: strict, renameMap });

        expect(second).toMatchObject({ success: true });
        expect(db.rows()).toEqual([{ id: '1', content: 'hello' }]);
        expect(() => db.exec("INSERT INTO notes VALUES ('9', 'hello')")).toThrow(/UNIQUE/);
    });
});

describe('a rename that cannot be right', () => {
    it.each([false, true])('reports an old name the table does not have (init ran before: %s)', async (ranBefore) => {
        const db = database(...oldNotes.map((sql) => sql.replace('body', 'body_text')));
        if (ranBefore) await db.init();

        const result = await db.init({ renameMap: { notes: { bodyText: 'content' } }, allowDestructive: true });

        expect(result.details.errors.join('\n')).toMatch(/no column "bodyText", but it has body_text/);
        expect(result.details.columnsDropped).toEqual([]);
        expect(db.rows()[0]).toMatchObject({ id: '1', body_text: 'hello' });
    });

    it('still adds the new columns, so that the app can run', async () => {
        const db = database(...oldNotes, 'ALTER TABLE notes RENAME COLUMN body TO other');
        await db.init({ renameMap });
        expect(db.rows()[0]).toEqual({ id: '1', other: 'hello', content: null });
    });

    it('is not suspected when one of the earlier names is there', async () => {
        const db = database(...oldNotes, 'ALTER TABLE notes ADD COLUMN leftover TEXT');
        const chain = { notes: { body: 'middle', middle: 'content' } };

        for (const _run of [1, 2]) {
            const result = await db.init({ renameMap: chain });
            expect(result.details.errors).toEqual([expect.stringContaining('removed columns on notes: leftover')]);
        }
        expect(db.rows()[0]).toMatchObject({ id: '1', content: 'hello' });
    });

    it('is not suspected after a late copy, when another column leaves the model later', async () => {
        const extra = sqliteTable('notes', {
            id: text('id').primaryKey(),
            content: text('content'),
            extra: text('extra'),
        });
        const db = database(...oldNotes);
        await db.init({ schema: { extra } });
        await db.init({ schema: { extra }, renameMap });
        await db.init({ schema: { extra }, renameMap, allowDestructive: true });

        await expect(db.init({ renameMap, allowDestructive: true })).resolves.toMatchObject({
            success: true,
            message: 'Successfully applied 1 change(s). Deleted columns: notes.extra',
        });
        expect(db.rows()[0]).toEqual({ id: '1', content: 'hello' });
    });

    it('is quiet about an entry that changes only the case, once that is done', async () => {
        const db = database(...oldNotes, 'ALTER TABLE notes RENAME COLUMN body TO Content');
        const upper = { notes: { Content: 'content' } };
        await db.init({ renameMap: upper });
        await expect(db.init({ renameMap: upper })).resolves.toMatchObject({
            message: 'No changes detected - database is up to date',
        });
        expect(db.rows()[0]).toEqual({ id: '1', content: 'hello' });
    });

    it('takes the old name in any case', async () => {
        const db = database(...oldNotes);
        await db.init({ renameMap: { notes: { Body: 'content' } }, allowDestructive: true });
        expect(db.rows()[0]).toEqual({ id: '1', content: 'hello' });
    });

    it.each(['a renamed', 'a new'])(
        'does not mistake a column removed later for a wrong name, on %s database',
        async (kind) => {
            const extra = sqliteTable('notes', {
                id: text('id').primaryKey(),
                content: text('content'),
                extra: text('extra'),
            });
            const db = kind === 'a new' ? database() : database(...oldNotes);
            await db.init({ schema: { extra }, renameMap });

            const result = await db.init({ renameMap, allowDestructive: true });

            expect(result).toMatchObject({ success: true });
            expect(result.details.columnsDropped).toEqual(['notes.extra']);
        },
    );

    it.each([
        ['a new name that is not in the model', { notes: { body: 'contents' } }, /"contents", which is not a column/],
        ['a circle', { notes: { body: 'text', text: 'body' } }, /not a column of the model/],
        ['a table no model has', { note: { body: 'content' } }, /"note", which no model has/],
    ])('reports %s and deletes nothing', async (_name, wrong, message) => {
        const db = database(...oldNotes);

        const result = await db.init({ renameMap: wrong, allowDestructive: true });

        expect(result.success).toBe(false);
        expect(result.details.errors.join('\n')).toMatch(message);
        expect(result.details.columnsDropped).toEqual([]);
        expect(db.rows()[0]).toMatchObject({ id: '1', body: 'hello' });
    });

    it('does not rename a column the model still has', async () => {
        const both = sqliteTable('notes', {
            id: text('id').primaryKey(),
            body: text('body'),
            content: text('content'),
        });
        const db = database(...oldNotes);

        const result = await db.init({ schema: { both }, renameMap, allowDestructive: true });

        expect(result.details.errors.join('\n')).toMatch(/notes\.body is still a column of the model/);
        expect(db.rows()[0]).toEqual({ id: '1', body: 'hello' });
    });
});

describe('deleting the columns a model no longer has', () => {
    // The migration the README and the ottabase-migration skill show
    const copyBody = {
        name: '0003_notes_body_to_content',
        up: async (db: { executeRaw(sql: string): Promise<any> }) => {
            const { results } = await db.executeRaw('PRAGMA table_info("notes")');
            if (!results.some((column: { name: string }) => column.name === 'body')) return;
            await db.executeRaw("UPDATE notes SET content = trim(body) WHERE content IS NULL OR content = ''");
        },
    };

    it.each([
        ['no default', notesTable],
        ['a default', sqliteTable('notes', { id: text('id').primaryKey(), content: text('content').default('') })],
    ])('waits for the migration that copies the data, in one run (new column with %s)', async (_name, notes) => {
        const db = database(...oldNotes);

        const result = await db.init({
            schema: { notes },
            customMigrations: [copyBody],
            allowDestructive: true,
        });

        expect(result.success).toBe(true);
        expect(result.details.columnsDropped).toEqual(['notes.body']);
        expect(db.rows()[0]).toEqual({ id: '1', content: 'hello' });
    });

    it('works with that migration on a new database', async () => {
        const db = database();
        await expect(db.init({ customMigrations: [copyBody] })).resolves.toMatchObject({ success: true });
    });

    it('does not happen when a migration failed', async () => {
        const db = database(...oldNotes);
        const broken = { name: '0004_broken', up: async () => Promise.reject(new Error('no such function')) };

        const result = await db.init({ customMigrations: [broken], allowDestructive: true });

        expect(result.success).toBe(false);
        expect(result.details.errors).toEqual([
            'Failed to run migration 0004_broken: no such function',
            expect.stringContaining('Kept the removed columns on notes: body'),
        ]);
        expect(db.rows()[0]).toEqual({ id: '1', body: 'hello', content: null });
    });

    it('does not happen when a new column could not be added', async () => {
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, Content TEXT)',
            "INSERT INTO notes VALUES ('1', 'hello')",
        );
        const result = await db.init({ allowDestructive: true });
        expect(result.details.columnsDropped).toEqual([]);
        expect(db.rows()[0]).toEqual({ id: '1', Content: 'hello' });
    });

    it('keeps the indexes and triggers a migration made, and says which trigger it could not keep', async () => {
        const db = database(...oldNotes, 'CREATE TABLE log (note TEXT)');
        const make = {
            name: '0007_own_objects',
            up: async (d: { executeRaw(sql: string): Promise<any> }) => {
                await d.executeRaw('CREATE UNIQUE INDEX own_index ON notes (content)');
                await d.executeRaw('CREATE INDEX old_index ON notes (body)');
                await d.executeRaw("CREATE INDEX word_index ON notes (content) WHERE content <> 'body'");
                await d.executeRaw(
                    'CREATE TRIGGER own_trigger AFTER INSERT ON notes BEGIN INSERT INTO log VALUES (new.id); END',
                );
                await d.executeRaw(
                    'CREATE TRIGGER old_trigger AFTER INSERT ON notes BEGIN INSERT INTO log VALUES (new.body); END',
                );
            },
        };

        const result = await db.init({ customMigrations: [make], allowDestructive: true });

        expect(result.details.columnsDropped).toEqual(['notes.body']);
        expect(result.details.errors).toEqual([
            expect.stringContaining('index word_index on notes is gone'),
            expect.stringContaining('trigger old_trigger on notes is gone'),
        ]);
        expect(db.rows(indexNames)).toEqual([{ name: 'own_index' }]);
        db.exec("INSERT INTO notes VALUES ('3', 'x')");
        expect(db.rows('SELECT * FROM log')).toEqual([{ note: '3' }]);
    });

    it('names renameMap when it reports a removed column, before anyone allows the delete', async () => {
        const result = await database(...oldNotes).init();
        expect(result.details.errors.join('\n')).toMatch(/removed columns on notes: body .*renameMap/);
    });

    it('is not reported for a column a migration dropped itself', async () => {
        const db = database(...oldNotes);
        const drop = {
            name: '0005_drop_body',
            up: async (d: { executeRaw(sql: string): Promise<any> }) => {
                await d.executeRaw('ALTER TABLE notes DROP COLUMN body');
            },
        };
        await expect(db.init({ customMigrations: [drop] })).resolves.toMatchObject({ success: true });
    });

    it('restores declared indexes and those of a migration that ran first in the same run', async () => {
        const indexed = sqliteTable('notes', { id: text('id').primaryKey(), content: text('content') }, (t) => [
            index('notes_content').on(t.content),
        ]);
        const db = database(...oldNotes);
        const partial = {
            name: '0006_partial',
            affectedTables: ['notes'],
            up: async (d: { executeRaw(sql: string): Promise<any> }) => {
                await d.executeRaw('CREATE INDEX IF NOT EXISTS notes_partial ON notes (id) WHERE content IS NULL');
            },
        };

        const result = await db.init({
            schema: { indexed },
            customMigrations: [partial],
            allowDestructive: true,
        });

        expect(result.success).toBe(true);
        expect(result.details.customMigrationsRun).toEqual(['0006_partial']);
        expect(db.rows(indexNames)).toEqual([{ name: 'notes_content' }, { name: 'notes_partial' }]);
    });
});
