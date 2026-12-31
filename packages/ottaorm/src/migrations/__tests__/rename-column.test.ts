import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoInit, planInit, type AutoInitConfig } from '../auto-init';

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
    const rows = (sql = 'SELECT * FROM notes ORDER BY id') => run(sql).results.map((row) => ({ ...row }));
    const config = (options: Partial<AutoInitConfig>) => ({
        driver: driver as never,
        schema: { notesTable },
        verbose: false,
        ...options,
    });
    return {
        exec: (sql: string) => db.exec(sql),
        /** The next statement like this one fails, once. */
        failOnce: (sql: RegExp) => {
            failing = sql;
        },
        rows,
        /** Every table with its rows, and every index and trigger. */
        everything: () => {
            const schema = rows('SELECT type, name, sql FROM sqlite_master ORDER BY name');
            const tables = schema.filter(({ type }) => type === 'table');
            return { schema, tables: tables.map(({ name }) => rows(`SELECT * FROM "${name}"`)) };
        },
        plan: (options: Partial<AutoInitConfig> = {}) => planInit(config(options)),
        init: (options: Partial<AutoInitConfig> = {}) => autoInit(config(options)),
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
            // With both columns there the values are copied, so there is no rename to fail
            expect(first.success).toBe(ranBefore && statement.source === 'RENAME COLUMN');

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

    it('does not happen when an index could not be made', async () => {
        const unique = {
            notes: sqliteTable('notes', { id: text('id').primaryKey(), title: text('title') }, (t) => [
                uniqueIndex('notes_title').on(t.title),
            ]),
        };
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT, body TEXT)',
            "INSERT INTO notes VALUES ('1', 'same', 'hello'), ('2', 'same', NULL)",
        );

        const result = await db.init({ schema: unique, allowDestructive: true });

        expect(result.details.failures).toEqual([expect.stringMatching(/index notes_title on notes: UNIQUE/)]);
        expect(result.details.columnsDropped).toEqual([]);
        expect(db.rows()[0]).toEqual({ id: '1', title: 'same', body: 'hello' });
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

describe('the plan for a rename', () => {
    /** Asking changes nothing, and the run then does what the answer said. */
    async function planThenRun(db: ReturnType<typeof database>, options: Partial<AutoInitConfig>) {
        const before = db.everything();
        const plan = await db.plan(options);
        expect(db.everything()).toEqual(before);

        const { details } = await db.init(options);

        expect(details).toMatchObject({
            columnsRenamed: plan.renameColumns.map(
                ({ table, from, to, copy }) => `${table}.${from} -> ${to}${copy ? ' (copied, old column kept)' : ''}`,
            ),
            columnsAdded: plan.addColumns.map(({ table, column }) => `${table}.${column}`),
            columnsDropped: plan.rebuildTables.flatMap(({ table, dropped }) => dropped.map((c) => `${table}.${c}`)),
            columnsBlocked: plan.blockedColumns.map(({ table, column }) => `${table}.${column}`),
            tablesCreated: plan.createTables.map(({ table }) => table),
            tablesRebuilt: plan.rebuildTables.map(({ table }) => table),
            indexesCreated: plan.createIndexes.map(({ table, index }) => `${table}.${index}`),
            failures: [
                ...plan.problems.map(({ message }) => message),
                ...plan.rebuildTables.flatMap(({ table, lost }) =>
                    lost.map((item) => `The ${item} on ${table} is gone, because it names a deleted column`),
                ),
                ...plan.blockedIndexes.map(
                    ({ table, index, missing }) =>
                        `Failed to ensure index ${index} on ${table}: the table has no column ${missing.join(', ')}`,
                ),
            ],
        });
        return { plan, details };
    }
    const nothingToDo = {
        createTables: [],
        renameColumns: [],
        addColumns: [],
        createIndexes: [],
        dropIndexes: [],
        blockedColumns: [],
        blockedIndexes: [],
        leftoverColumns: [],
        rebuildTables: [],
        problems: [],
    };

    it('names the old and the new column, and calls neither missing nor left over', async () => {
        const db = database(...oldNotes);

        const { plan } = await planThenRun(db, { renameMap });

        expect(plan).toMatchObject({
            ...nothingToDo,
            renameColumns: [{ table: 'notes', from: 'body', to: 'content', copy: false }],
        });
        expect(plan.renameColumns[0].sql[0]).toBe('ALTER TABLE "notes" RENAME COLUMN "body" TO "content"');
        expect(await db.plan({ renameMap })).toMatchObject(nothingToDo);
    });

    it('follows a column through two renames', async () => {
        const chain = { notes: { a: 'b', b: 'content' } };
        const db = database(
            "CREATE TABLE notes (id TEXT PRIMARY KEY, a TEXT, b TEXT DEFAULT 'none')",
            "INSERT INTO notes VALUES ('1', 'oldest', 'newer'), ('2', 'oldest', 'none')",
        );

        const { plan } = await planThenRun(db, { renameMap: chain });

        // The name closest to today's first. The other is copied into it, by the default it had under its old name.
        expect(plan.renameColumns).toMatchObject([
            { from: 'b', to: 'content', copy: false },
            { from: 'a', to: 'content', copy: true },
        ]);
        expect(plan).toMatchObject({ addColumns: [], leftoverColumns: [{ table: 'notes', columns: ['a'] }] });
        expect(db.rows().map(({ content }) => content)).toEqual(['newer', 'oldest']);
    });

    it('says that a column is copied when both are there, and deletes the old one only in the run after', async () => {
        const db = database(...oldNotes);
        await db.init();
        const options = { renameMap, allowDestructive: true };

        const first = await planThenRun(db, options);
        expect(first.plan).toMatchObject({
            ...nothingToDo,
            renameColumns: [{ table: 'notes', from: 'body', to: 'content', copy: true }],
            leftoverColumns: [{ table: 'notes', columns: ['body'] }],
        });

        const second = await planThenRun(db, options);
        expect(second.plan).toMatchObject({
            renameColumns: [],
            rebuildTables: [{ table: 'notes', dropped: ['body'], lost: [] }],
        });
        expect(await db.plan(options)).toMatchObject(nothingToDo);
        expect(db.rows()[0]).toEqual({ id: '1', content: 'hello' });
    });

    it.each([
        ['an old name the table does not have', { notes: { bodyText: 'content' } }, /"bodyText", but it has body/],
        ['a new name that is not in the model', { notes: { body: 'contents' } }, /"contents", which is not a column/],
        ['a table no model has', { note: { body: 'content' } }, /"note", which no model has/],
    ])('says what is wrong with %s, and then plans no delete', async (_name, wrong, message) => {
        const db = database(...oldNotes);

        const { plan } = await planThenRun(db, { renameMap: wrong, allowDestructive: true });

        expect(plan.problems).toEqual([
            { table: Object.keys(wrong)[0], message: expect.stringMatching(message) as string },
        ]);
        expect(plan).toMatchObject({ renameColumns: [], rebuildTables: [] });
        expect(db.rows()[0]).toMatchObject({ id: '1', body: 'hello' });
    });

    it('does not take a name in another case for a column to add and one to delete', async () => {
        const db = database(...oldNotes, 'ALTER TABLE notes RENAME COLUMN body TO Content');

        const { plan } = await planThenRun(db, { allowDestructive: true });

        expect(plan).toMatchObject({
            ...nothingToDo,
            problems: [
                {
                    table: 'notes',
                    message: expect.stringMatching(/content as "Content".* Declare Content in renameMap/),
                },
            ],
        });
        expect(db.rows()[0]).toEqual({ id: '1', Content: 'hello' });
    });

    it.each([false, true])('comes with a column that left the model (allowDestructive: %s)', async (allowed) => {
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT, mood TEXT)',
            "INSERT INTO notes VALUES ('1', 'hello', 'fine')",
            `CREATE INDEX by_body ON notes (body) WHERE "body" <> 'body'`,
            'CREATE INDEX by_mood ON notes (mood)',
            "CREATE TRIGGER moody AFTER INSERT ON notes BEGIN UPDATE notes SET mood = 'new'; END",
        );

        const { plan, details } = await planThenRun(db, { renameMap, allowDestructive: allowed });

        expect(plan.renameColumns).toMatchObject([{ from: 'body', to: 'content', copy: false }]);
        expect(plan.leftoverColumns).toEqual([{ table: 'notes', columns: ['mood'] }]);
        const kept = db.rows("SELECT sql FROM sqlite_master WHERE name = 'by_body'")[0].sql;
        if (allowed) {
            expect(plan.rebuildTables).toMatchObject([{ dropped: ['mood'], lost: ['trigger moody'] }]);
            // The index is made again under the name the column has by then
            expect(plan.rebuildTables[0].sql).toContain(kept);
            expect(db.rows()).toEqual([{ id: '1', content: 'hello' }]);
        } else {
            expect(plan.rebuildTables).toEqual([]);
            expect(details.errors).toEqual([expect.stringContaining('removed columns on notes: mood')]);
            expect(db.rows()).toEqual([{ id: '1', content: 'hello', mood: 'fine' }]);
        }
        expect(kept).toContain('"content"');
    });

    it('keeps a copy from holding up the delete in another table, and lets a wrong name hold up all of them', async () => {
        const schema = { notesTable, tags: sqliteTable('tags', { id: text('id').primaryKey() }) };
        const db = database(
            'CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT, content TEXT)',
            'CREATE TABLE tags (id TEXT PRIMARY KEY, colour TEXT)',
        );

        const wrong = { schema, renameMap: { notes: { bodi: 'content' } }, allowDestructive: true };
        expect((await planThenRun(db, wrong)).plan.rebuildTables).toEqual([]);
        const { plan } = await planThenRun(db, { schema, renameMap, allowDestructive: true });
        expect(plan.rebuildTables).toMatchObject([{ table: 'tags', dropped: ['colour'] }]);
    });

    it('has nothing to rename on a new database', async () => {
        const db = database();

        const { plan } = await planThenRun(db, { renameMap });

        expect(plan).toMatchObject({ ...nothingToDo, createTables: [{ table: 'notes' }] });
        expect(await db.plan({ renameMap })).toMatchObject(nothingToDo);
    });

    it('makes an index again that an older init put on the missing column', async () => {
        const indexed = {
            notes: sqliteTable('notes', { id: text('id').primaryKey(), content: text('content') }, (t) => [
                index('notes_content').on(t.content),
            ]),
        };
        const early = 'CREATE INDEX notes_content ON notes ("content")';
        for (const options of [{ schema: indexed }, { schema: indexed, renameMap }]) {
            const db = database(...oldNotes, early);

            const { plan } = await planThenRun(db, options);

            expect(plan.dropIndexes).toMatchObject([{ table: 'notes', index: 'notes_content' }]);
            expect(plan.createIndexes).toMatchObject([{ table: 'notes', index: 'notes_content' }]);
            expect(db.rows('PRAGMA index_info("notes_content")')).toMatchObject([{ name: 'content' }]);
        }

        // One that stood on the column under its old name moves with it, and stays
        const db = database(...oldNotes, 'CREATE INDEX notes_content ON notes (body)');
        const { plan } = await planThenRun(db, { schema: indexed, renameMap });
        expect(plan).toMatchObject({ dropIndexes: [], createIndexes: [] });
    });

    it('does not promise an index on a column that cannot be added', async () => {
        const strict = {
            notes: sqliteTable('notes', { id: text('id').primaryKey(), content: text('content').notNull() }, (t) => [
                index('notes_content').on(t.content),
            ]),
        };

        const { plan } = await planThenRun(database(...oldNotes), { schema: strict });
        expect(plan).toMatchObject({
            createIndexes: [],
            blockedColumns: [{ table: 'notes', column: 'content' }],
            blockedIndexes: [{ table: 'notes', index: 'notes_content', missing: ['content'] }],
        });

        // A rebuild makes both
        const rebuilt = await planThenRun(database(oldNotes[0]), { schema: strict, allowDestructive: true });
        expect(rebuilt.plan).toMatchObject({
            createIndexes: [{ index: 'notes_content' }],
            blockedColumns: [],
            blockedIndexes: [],
        });
        expect(rebuilt.plan.rebuildTables[0].sql.at(-1)).toMatch(/^CREATE INDEX .*"notes_content"/);
    });
});
