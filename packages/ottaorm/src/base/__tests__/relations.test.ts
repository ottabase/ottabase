import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearConnection, registerConnection } from '../../context';
import { BaseModel } from '../BaseModel';

const postsTable = sqliteTable('posts', { id: text('id').primaryKey() });
const tagsTable = sqliteTable('tags', { id: text('id').primaryKey() });
// Pivot columns follow the singular convention: postId / tagId (never postsId / tagsId).
const postTagsTable = sqliteTable('post_tags', {
    postId: text('post_id'),
    tagId: text('tag_id'),
});

class RelTag extends BaseModel {
    static entity = 'tags';
    static table = tagsTable;
}

class RelPost extends BaseModel {
    static entity = 'posts';
    static table = postsTable;

    tags(driver: never) {
        return this.belongsToMany(RelTag, postTagsTable, { driver });
    }
}

describe('belongsToMany', () => {
    it('infers singular pivot keys from plural entity names', async () => {
        const chain = {
            from: () => chain,
            where: () => Promise.resolve([]),
        };
        const driver = { getDb: () => ({ select: vi.fn(() => chain) }) };
        const post = new (RelPost as any)({ entity: 'posts', data: { id: 'p1' } }) as RelPost;

        // With plural inference (postsId/tagsId) this throws "Pivot table column(s) not found".
        await expect(post.tags(driver as never)).resolves.toEqual([]);
    });
});

const authorsTable = sqliteTable('rel_authors', { id: text('id').primaryKey(), deletedAt: integer('deleted_at') });
const notesTable = sqliteTable('rel_notes', {
    id: text('id').primaryKey(),
    authorId: text('author_id'),
    deletedAt: integer('deleted_at'),
});

class RelAuthor extends BaseModel {
    static entity = 'rel_authors';
    static table = authorsTable;
    static softDeletes = true;

    notes() {
        return this.hasMany(RelNote, 'authorId', { orderBy: 'id' });
    }

    firstNote() {
        return this.hasOne(RelNote, 'authorId');
    }
}

class RelNote extends BaseModel {
    static entity = 'rel_notes';
    static table = notesTable;
    static softDeletes = true;

    author() {
        return this.belongsTo(RelAuthor, 'authorId');
    }
}

describe('relationships and deleted rows', () => {
    beforeEach(() => {
        // A real SQLite database, so the rows that come back are the ones the SQL picked
        const { DatabaseSync } = process.getBuiltinModule('node:sqlite' as 'fs') as any;
        const sqlite = new DatabaseSync(':memory:');
        sqlite.exec(`
            CREATE TABLE rel_authors (id TEXT PRIMARY KEY, deleted_at INTEGER);
            CREATE TABLE rel_notes (id TEXT PRIMARY KEY, author_id TEXT, deleted_at INTEGER);
            INSERT INTO rel_authors VALUES ('here', NULL), ('gone', 5);
            INSERT INTO rel_notes VALUES ('n1', 'here', 5), ('n2', 'here', NULL), ('n3', 'here', NULL), ('n4', 'gone', NULL);
        `);
        const db = drizzle(async (sql, params) => ({
            rows: sqlite
                .prepare(sql)
                .all(...params)
                .map((row: object) => Object.values(row)),
        }));
        registerConnection('default', { getDb: () => db, executeRaw: vi.fn() } as never);
    });
    afterEach(() => clearConnection('default'));

    it('hasMany and hasOne leave them out, like every other read', async () => {
        const author = (await RelAuthor.find('here'))!;
        expect((await author.notes()).map((note) => note.get('id'))).toEqual(['n2', 'n3']);
        expect((await author.firstNote())?.get('id')).toBe('n2');
    });

    it('belongsTo answers null for one', async () => {
        expect((await (await RelNote.find('n2'))!.author())?.get('id')).toBe('here');
        expect(await (await RelNote.find('n4'))!.author()).toBeNull();
        // Still there for a caller that asks for it
        expect((await RelAuthor.withTrashed().find('gone'))?.get('id')).toBe('gone');
    });

    it('so does with()', async () => {
        const [note] = await RelNote.query().where('id', 'n4').with('author').get();
        expect(note.get('author')).toBeNull();
    });
});
