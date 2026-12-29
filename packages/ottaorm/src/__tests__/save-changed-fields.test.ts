import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseModel, type UpdateMutationContext } from '../base/BaseModel';
import { clearConnection, registerConnection } from '../context';
import { ValidationError } from '../validation';

// `save()` on a record that was read from the database writes what was set or changed since, not the whole row, so a
// column somebody else changed in the meantime keeps their value. Real SQL over node:sqlite, with every statement
// recorded.

const notesTable = sqliteTable('scf_notes', {
    id: text('id').primaryKey(),
    title: text('title'),
    body: text('body'),
    slug: text('slug'),
    count: integer('count'),
    pinned: integer('pinned', { mode: 'boolean' }),
    dueAt: integer('due_at'),
    // Plain text that the model's casts turn into an array and an object
    tags: text('tags'),
    options: text('options'),
    // Drizzle reads and writes this one as JSON by itself
    meta: text('meta', { mode: 'json' }),
    createdAt: integer('created_at'),
    updatedAt: integer('updated_at'),
    deletedAt: integer('deleted_at'),
});

/** The values the hook was given, for the tests that look at them. */
let hookSaw: Array<{ data: Record<string, any>; context: UpdateMutationContext }> = [];

class Note extends BaseModel {
    static entity = 'scf_notes';
    static table = notesTable;
    static softDeletes = true;
    static casts = {
        count: 'number' as const,
        pinned: 'boolean' as const,
        dueAt: 'date' as const,
        tags: 'array' as const,
        options: 'json' as const,
        meta: 'json' as const,
        createdAt: 'date' as const,
        updatedAt: 'date' as const,
    };
    protected static fields = {
        id: { type: 'id' as const, primaryKey: true, editable: false },
        title: { type: 'string' as const, validation: { rules: 'required|max:20' } },
        body: { type: 'string' as const },
        // Stored as NULL below. Validation turns that into false, which is not a change anybody made.
        pinned: { type: 'boolean' as const },
        dueAt: { type: 'date' as const },
    };

    async sibling() {
        return Note.find('other');
    }

    /** The note whose id this one's slug holds: a record reached through a relation. */
    async twin() {
        return this.belongsTo(Note as never, 'slug') as Promise<Note | null>;
    }
}

/** A model with a static update of its own: its saves still go through it. */
let ownUpdateSaw: Array<Record<string, any>> = [];
class GuardedNote extends Note {
    static async update(id: string | number, data: Record<string, any>, ...rest: any[]): Promise<any> {
        ownUpdateSaw.push({ ...data });
        return super.update(id, data, ...rest);
    }
}

/** Its hook makes one field out of another, like the blog's slug and word count. */
class SluggedNote extends Note {
    protected static async prepareUpdateMutation(data: Record<string, any>, context: UpdateMutationContext) {
        hookSaw.push({ data: { ...data }, context });
        return data.title === undefined ? data : { ...data, slug: String(data.title).toLowerCase() };
    }
}

const stampedTable = sqliteTable('scf_stamped', {
    id: text('id').primaryKey(),
    title: text('title'),
    updatedAt: integer('updated_at').$onUpdateFn(() => Date.now()),
});

/** The column stamps itself and the model has no casts, like several package tables. */
class StampedNote extends BaseModel {
    static entity = 'scf_stamped';
    static table = stampedTable;
}

const LONG_AGO = 1_000;

describe('save() on a loaded record', () => {
    let sqlite: any;
    let statements: string[];

    const writes = () => statements.filter((sql) => /^(insert|update|delete)/i.test(sql));
    /** The columns the last UPDATE wrote. */
    const writtenColumns = () => {
        const sql = writes().at(-1) ?? '';
        const set = /^update .+? set (.+?) where /i.exec(sql)?.[1] ?? '';
        return [...set.matchAll(/"([a-z_]+)" = /g)].map((match) => match[1]).sort();
    };
    const row = (id = 'n1') => sqlite.prepare('SELECT * FROM scf_notes WHERE id = ?').get(id) as Record<string, any>;
    const load = async <T extends typeof Note>(Model: T = Note as T, id = 'n1') => {
        const record = await Model.find(id);
        statements.length = 0;
        return record as Note;
    };

    beforeEach(() => {
        const { DatabaseSync } = process.getBuiltinModule('node:sqlite' as 'fs') as any;
        sqlite = new DatabaseSync(':memory:');
        sqlite.exec(`
            CREATE TABLE scf_notes (
                id TEXT PRIMARY KEY, title TEXT, body TEXT, slug TEXT, count INTEGER, pinned INTEGER, due_at INTEGER, tags TEXT,
                options TEXT, meta TEXT, created_at INTEGER, updated_at INTEGER, deleted_at INTEGER
            );
            CREATE TABLE scf_stamped (id TEXT PRIMARY KEY, title TEXT, updated_at INTEGER);
            INSERT INTO scf_notes VALUES
                ('n1', 'First', 'Text', 'first', 1, NULL, 5000, '["a"]', '{"color":"red"}', '{"seen":1}', ${LONG_AGO}, ${LONG_AGO}, NULL),
                ('other', 'Other', NULL, 'other', 0, NULL, NULL, NULL, NULL, NULL, ${LONG_AGO}, ${LONG_AGO}, NULL);
            INSERT INTO scf_stamped VALUES ('s1', 'First', ${LONG_AGO});
        `);
        statements = [];
        hookSaw = [];
        const db = drizzle(async (sql, params) => {
            statements.push(sql);
            return {
                rows: sqlite
                    .prepare(sql)
                    .all(...params)
                    .map((found: object) => Object.values(found)),
            };
        });
        registerConnection('default', { getDb: () => db, executeRaw: vi.fn() } as never);
    });
    afterEach(() => {
        clearConnection('default');
        sqlite.close();
    });

    describe('two copies of one row', () => {
        it('each changes a different field and both changes survive', async () => {
            const first = await load();
            const second = await load();
            first.set('title', 'New title');
            second.set('body', 'New text');
            await first.save();
            await second.save();
            expect(row()).toMatchObject({ title: 'New title', body: 'New text' });
        });

        it('a save does not bring back a row that was deleted in the meantime', async () => {
            const copy = await load();
            await Note.delete('n1');
            copy.set('body', 'New text');
            await copy.save();
            expect(row().deleted_at).not.toBeNull();
        });

        it('a second save of the same copy does not put an old value back either', async () => {
            const copy = await load();
            copy.set('title', 'Mine');
            await copy.save();
            await Note.update('n1', { body: 'Theirs' });
            copy.set('count', 2);
            await copy.save();
            expect(row()).toMatchObject({ title: 'Mine', body: 'Theirs', count: 2 });
        });

        it('a refreshed copy starts again from the row it just read', async () => {
            const copy = await load();
            copy.set('title', 'Thrown away');
            await Note.update('n1', { body: 'Theirs' });
            await copy.refresh();
            copy.set('count', 2);
            await copy.save();
            expect(row()).toMatchObject({ title: 'First', body: 'Theirs', count: 2 });
            expect(writtenColumns()).toEqual(['count']);
        });

        it('a record that was just created counts as loaded', async () => {
            const fresh = await Note.create({ title: 'Fresh', body: 'Text' });
            const id = fresh.get('id') as string;
            await Note.update(id, { body: 'Theirs' });
            fresh.set('count', 2);
            await fresh.save();
            expect(row(id)).toMatchObject({ body: 'Theirs', count: 2 });
        });

        it('so does one built by hand, once it has been inserted', async () => {
            const fresh = new Note({ entity: Note.entity, data: { title: 'Fresh', body: 'Text' } });
            await fresh.save();
            const id = fresh.get('id') as string;
            await Note.update(id, { body: 'Theirs' });
            fresh.set('count', 2);
            await fresh.save();
            expect(row(id)).toMatchObject({ body: 'Theirs', count: 2 });
        });

        it('a record reached through a relation writes what changed too', async () => {
            sqlite.exec("UPDATE scf_notes SET slug = 'other' WHERE id = 'n1'");
            const twin = (await (await load()).twin())!;
            expect(twin.get('id')).toBe('other');
            await Note.update('other', { count: 99 });
            statements.length = 0;
            twin.set('title', 'Renamed');
            await twin.save();
            expect(writtenColumns()).toEqual(['title']);
            expect(row('other')).toMatchObject({ title: 'Renamed', count: 99 });
        });

        it('for the same field the last save wins', async () => {
            const first = await load();
            const second = await load();
            first.set('title', 'One');
            second.set('title', 'Two');
            await first.save();
            await second.save();
            expect(row().title).toBe('Two');
        });

        it('after a save the copy holds the row as it is now stored', async () => {
            const copy = await load();
            sqlite.exec("UPDATE scf_notes SET slug = 'theirs' WHERE id = 'n1'");
            copy.set('title', 'Mine');
            await copy.save();
            expect(copy.get('title')).toBe('Mine');
            expect(copy.get('slug')).toBe(row().slug);
        });
    });

    describe('nothing changed', () => {
        it('writes nothing', async () => {
            const copy = await load();
            await copy.save();
            expect(writes()).toEqual([]);
        });

        it('a field that is set is written, also to the value it already has, and nothing else is', async () => {
            const copy = await load();
            // Somebody else changed the title in the meantime: setting it says what it should be
            await Note.update('n1', { title: 'Theirs', body: 'Theirs' });
            statements.length = 0;
            copy.set('title', 'First');
            copy.set('tags', ['a']);
            await copy.save();
            expect(writtenColumns()).toEqual(['tags', 'title']);
            expect(row()).toMatchObject({ title: 'First', body: 'Theirs' });
        });

        it('a loaded relation is not a change', async () => {
            const copy = await load();
            await copy.load('sibling');
            await copy.save();
            expect(writes()).toEqual([]);
        });

        it('succeeds, gives back the same record and leaves updatedAt alone', async () => {
            const copy = await load();
            await expect(copy.save()).resolves.toBe(copy);
            expect(row().updated_at).toBe(LONG_AGO);
            expect((copy.get('updatedAt') as Date).getTime()).toBe(LONG_AGO);
        });
    });

    describe('what counts as a change', () => {
        it('only the changed column is written', async () => {
            const copy = await load();
            copy.set('body', 'New text');
            await copy.save();
            expect(writtenColumns()).toEqual(['body']);
        });

        it.each([
            ['an array in a text column', 'tags', (value: any) => value.push('b'), ['a', 'b']],
            [
                'an object in a text column',
                'options',
                (value: any) => (value.size = 'big'),
                { color: 'red', size: 'big' },
            ],
            ['an object in a JSON column', 'meta', (value: any) => (value.seen = 2), { seen: 2 }],
        ])('%s changed in place is saved', async (_name, field, change, expected) => {
            const copy = await load();
            change(copy.get(field));
            await copy.save();
            expect(JSON.parse(row()[field])).toEqual(expected);
        });

        it('an object changed in place and then set again is saved', async () => {
            const copy = await load();
            const meta = copy.get('meta');
            meta.seen = 3;
            copy.set('meta', meta);
            await copy.save();
            expect(JSON.parse(row().meta)).toEqual({ seen: 3 });
        });

        it('a change in place after a save is saved by the next one', async () => {
            const copy = await load();
            copy.get('meta').seen = 2;
            await copy.save();
            copy.get('meta').seen = 3;
            await copy.save();
            expect(JSON.parse(row().meta)).toEqual({ seen: 3 });
        });

        it('a text field set to null is saved', async () => {
            const copy = await load();
            copy.set('body', null);
            await copy.save();
            expect(row().body).toBeNull();
        });

        it('a save whose only change the validation leaves without a value writes nothing and does not fail', async () => {
            const copy = await load();
            // A date set to null comes out of the validation without a value, as it does for update()
            copy.set('dueAt', null);
            await expect(copy.save()).resolves.toBe(copy);
            expect(writes()).toEqual([]);
        });

        it('a loaded relation is not a column, and does not stop the save', async () => {
            const copy = await load();
            await copy.load('sibling');
            await copy.save();
            copy.set('body', 'New text');
            await copy.save();
            expect(row().body).toBe('New text');
        });

        it('a change is kept after a save that failed', async () => {
            const copy = await load();
            copy.set('body', 'New text');
            copy.set('title', 'x'.repeat(21));
            await expect(copy.save()).rejects.toThrow(ValidationError);
            copy.set('title', 'First');
            await copy.save();
            expect(row()).toMatchObject({ title: 'First', body: 'New text' });
        });
    });

    describe('hooks and validation', () => {
        it('a field the hook changes is saved', async () => {
            const copy = await load(SluggedNote);
            copy.set('title', 'Renamed');
            await copy.save();
            expect(row()).toMatchObject({ title: 'Renamed', slug: 'renamed' });
        });

        it('the hook sees the whole record', async () => {
            const copy = await load(SluggedNote);
            copy.set('body', 'New text');
            await copy.save();
            expect(hookSaw).toHaveLength(1);
            expect(hookSaw[0].data).toMatchObject({ id: 'n1', title: 'First', body: 'New text', count: 1 });
        });

        it('the hook is given the record as it is now, as it always was', async () => {
            const copy = await load(SluggedNote);
            copy.set('title', 'Renamed');
            await copy.save();
            expect(hookSaw[0].context.currentData?.title).toBe('Renamed');
        });

        it('a field the hook changes is saved when nothing else was', async () => {
            sqlite.exec("UPDATE scf_notes SET slug = 'stale' WHERE id = 'n1'");
            const copy = await load(SluggedNote);
            await copy.save();
            expect(writtenColumns()).toEqual(['slug']);
            expect(row().slug).toBe('first');
        });

        it('validation looks at the whole record, not only at what changed', async () => {
            sqlite.exec("UPDATE scf_notes SET title = '' WHERE id = 'n1'");
            const copy = await load();
            copy.set('body', 'New text');
            await expect(copy.save()).rejects.toThrow(ValidationError);
            expect(row().body).toBe('Text');
        });
    });

    describe('updatedAt', () => {
        it('stays as the database has it after a save, as before', async () => {
            const copy = await load();
            // Somebody else's change moved it in the meantime: a save does not put the loaded one back
            sqlite.exec("UPDATE scf_notes SET updated_at = 3000 WHERE id = 'n1'");
            copy.set('body', 'New text');
            await copy.save();
            expect(row().updated_at).toBe(3000);
        });

        it('stays as it is when the column stamps itself, as before', async () => {
            const copy = (await StampedNote.find('s1'))!;
            copy.set('title', 'Renamed');
            await copy.save();
            const stored = sqlite.prepare('SELECT title, updated_at FROM scf_stamped').get();
            expect(stored).toEqual({ title: 'Renamed', updated_at: LONG_AGO });
        });

        it('moves for a record that was read without it, as before', async () => {
            const [copy] = await Note.where({ id: 'n1' }, { select: ['title'] });
            copy.set('title', 'Partial');
            await copy.save();
            expect(row()).toMatchObject({ title: 'Partial', body: 'Text' });
            expect(row().updated_at).toBeGreaterThan(LONG_AGO);
        });

        it('a value the caller sets is the one that is stored', async () => {
            const copy = await load();
            copy.set('body', 'New text');
            copy.set('updatedAt', 7_000);
            await copy.save();
            expect(row().updated_at).toBe(7_000);
        });

        it('moves for the static update()', async () => {
            await Note.update('n1', { body: 'New text' });
            expect(row().updated_at).toBeGreaterThan(LONG_AGO);
        });
    });

    describe('a model with a static update of its own', () => {
        it('still saves through it, with the whole record, as before', async () => {
            ownUpdateSaw = [];
            const copy = await load(GuardedNote);
            copy.set('body', 'New text');
            await copy.save();
            expect(ownUpdateSaw).toHaveLength(1);
            expect(ownUpdateSaw[0]).toMatchObject({ id: 'n1', title: 'First', body: 'New text', count: 1 });
            expect(row().body).toBe('New text');
        });
    });

    describe('records that were not loaded', () => {
        const build = (data: Record<string, any>) => new Note({ entity: Note.entity, data }) as Note;

        it('a new record inserts every field', async () => {
            const fresh = build({
                title: 'Brand new',
                body: 'Words',
                tags: ['x'],
                options: { a: 1 },
                meta: { b: 2 },
                count: 4,
            });
            await fresh.save();
            const stored = row(fresh.get('id') as string);
            expect(stored).toMatchObject({ title: 'Brand new', body: 'Words', count: 4 });
            expect([stored.tags, stored.options, stored.meta].map((value) => JSON.parse(value))).toEqual([
                ['x'],
                { a: 1 },
                { b: 2 },
            ]);
        });

        it('one built by hand with an id writes all it was given', async () => {
            await build({ id: 'n1', title: 'By hand', count: 9 }).save();
            expect(row()).toMatchObject({ title: 'By hand', count: 9, body: 'Text' });
        });

        it('one built by hand with an id nobody has is refused, not inserted', async () => {
            await expect(build({ id: 'nobody', title: 'By hand' }).save()).rejects.toThrow('Failed to update');
            expect(row('nobody')).toBeUndefined();
        });

        it('fill() on a loaded record is a change like set()', async () => {
            const copy = await load();
            copy.fill({ title: 'Filled', count: 3 });
            await copy.save();
            expect(row()).toMatchObject({ title: 'Filled', count: 3 });
        });

        it('a record read with only some columns leaves the others alone', async () => {
            const [copy] = await Note.where({ id: 'n1' }, { select: ['title'] });
            copy.set('title', 'Partial');
            await copy.save();
            expect(row()).toMatchObject({ title: 'Partial', body: 'Text', count: 1 });
        });
    });
});
