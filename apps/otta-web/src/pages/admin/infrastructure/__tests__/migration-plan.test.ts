import type { MigrationPlan } from '@ottabase/ottaorm';
import { describe, expect, it } from 'vitest';
import {
    definitionOf,
    missingIndexes,
    planSql,
    planTitle,
    renamedWords,
    runLabel,
    stepsOf,
    tablesLine,
    type MigrationPreview,
} from '../migration-plan';

const preview = (
    plan: Partial<MigrationPlan> = {},
    pending: Partial<MigrationPreview['pending']> = {},
): MigrationPreview => ({
    dryRun: true,
    plan: {
        tables: ['posts', 'tags', 'todos'],
        otherTables: [],
        createTables: [],
        renameColumns: [],
        addColumns: [],
        createIndexes: [],
        dropIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        blockedIndexes: [],
        leftoverColumns: [],
        refusingColumns: [],
        rebuildTables: [],
        problems: [],
        ...plan,
    },
    pending: { tasks: [], packages: [], ...pending },
    destructive: { allowed: false, always: false },
    timestamp: 1,
});
const column = (name: string) => ({
    table: 'posts',
    column: name,
    type: 'text',
    sql: `ALTER TABLE "posts" ADD COLUMN "${name}" text DEFAULT '' NOT NULL`,
});
const rename = (from: string, copy = false) => ({
    table: 'posts',
    from,
    to: 'content',
    copy,
    sql: [copy ? 'UPDATE posts' : 'ALTER TABLE posts RENAME'],
});
const drop = { table: 'todos', dropped: ['mood'], lost: [], sql: ['DROP TABLE x'] };
const words = (answer: MigrationPreview) => [planTitle(answer), runLabel(stepsOf(answer))];

describe('what the Migrations page says', () => {
    it('names the change on the button, and the lack in the title', () => {
        expect(words(preview())).toEqual(['The database matches the code', 'Run migrations']);
        expect(words(preview({ addColumns: [column('a')] }))).toEqual(['One column is missing', 'Add 1 column']);
        expect(words(preview({ addColumns: [column('a'), column('b')] }))).toEqual([
            'Two columns are missing',
            'Add 2 columns',
        ]);
        expect(words(preview({ addColumns: [column('a')], runMigrations: ['x', 'y'] }))).toEqual([
            'The database is 3 steps behind the code',
            'Add 1 column and run 2 migrations',
        ]);
        expect(
            words(preview({ addColumns: [column('a')], runMigrations: ['x'] }, { tasks: ['audit:prune', 'b'] }))[1],
        ).toBe('Make all 4 changes');
    });

    it('says delete when it deletes, and never calls a column nobody can add a match', () => {
        const deleting = preview({ rebuildTables: [drop] });
        expect(words(deleting)).toEqual(['One column is left over', 'Delete 1 column']);
        expect(stepsOf(deleting)[0].deletes).toBe(true);
        expect(planTitle(preview({ blockedColumns: [{ table: 'posts', column: 'slug', type: 'text' }] }))).toBe(
            'One column cannot be added',
        );
        expect(planTitle(preview({ leftoverColumns: [{ table: 'todos', columns: ['mood'] }] }))).toBe(
            'Nothing is missing',
        );
    });

    it('names a rename for what it is, and one that cannot be right before anything else', () => {
        expect(words(preview({ renameColumns: [rename('body')] }))).toEqual([
            'One column still has its old name',
            'Rename 1 column',
        ]);
        expect(words(preview({ renameColumns: [rename('body', true)] }))).toEqual([
            'One column is not copied yet',
            'Copy 1 column',
        ]);
        const wrong = { problems: [{ table: 'posts', message: 'Failed to rename columns on posts: no' }] };
        expect(words(preview({ ...wrong, leftoverColumns: [{ table: 'posts', columns: ['body'] }] }))).toEqual([
            'One rename needs a look',
            'Run migrations',
        ]);
    });

    it('says what a run did to a renamed column', () => {
        expect(renamedWords('notes.body -> content')).toEqual({
            name: 'notes.body',
            detail: 'is now content, with its data',
        });
        expect(renamedWords('notes.body -> content (copied, old column kept)')).toEqual({
            name: 'notes.body',
            detail: 'was copied to content, and the old column is still there',
        });
    });

    it('goes in the order of the run: a column is deleted after everything that may move its data', () => {
        const all = preview({
            renameColumns: [rename('body')],
            addColumns: [column('a')],
            createIndexes: [
                { table: 'posts', index: 'posts_ux', sql: 'CREATE INDEX b' },
                { table: 'todos', index: 'todos_ux', sql: 'CREATE INDEX c' },
            ],
            dropIndexes: [{ table: 'posts', index: 'posts_ux', sql: 'DROP INDEX b' }],
            runMigrations: ['x'],
            rebuildTables: [{ ...drop, sql: ['DROP TABLE x', 'CREATE INDEX c'] }],
        });
        expect(stepsOf(all).map(({ act }) => act.split(' ')[0])).toEqual(['rename', 'add', 'create', 'run', 'delete']);
        expect(planSql(all.plan).split(';\n')).toEqual([
            'DROP INDEX b',
            'ALTER TABLE posts RENAME',
            column('a').sql,
            'CREATE INDEX b',
            'DROP TABLE x',
            'CREATE INDEX c;',
        ]);
    });

    it('counts an index only where the table was there before it', () => {
        const { plan } = preview({
            createTables: [{ table: 'tags', columns: ['id'], sql: 'CREATE TABLE tags (id)' }],
            createIndexes: [
                { table: 'tags', index: 'tags_ux', sql: 'CREATE INDEX a' },
                { table: 'posts', index: 'posts_ux', sql: 'CREATE INDEX b' },
            ],
        });
        expect(missingIndexes(plan).map(({ index }) => index)).toEqual(['posts_ux']);
        expect(planSql(plan)).toBe('CREATE TABLE tags (id);\nCREATE INDEX a;\nCREATE INDEX b;');
    });

    it('accounts for every table there is', () => {
        const line = (plan: Partial<MigrationPlan>) => tablesLine(preview(plan).plan);
        expect(line({})).toBe('3 tables, all of them in the code.');
        expect(line({ otherTables: ['_ottabase_meta', '_ottabase_migrations'] })).toBe(
            "3 of the 5 tables belong to the code; the other 2 hold Ottabase's own notes.",
        );
        expect(line({ otherTables: ['_ottabase_meta', 'visitors'] })).toBe(
            "3 of the 5 tables belong to the code; 1 holds Ottabase's own notes and 1 the code does not know, and no run touches it.",
        );
    });

    it('takes the definition out of the statement', () => {
        expect(definitionOf(column('subtitle').sql)).toBe("text DEFAULT '' NOT NULL");
    });
});
