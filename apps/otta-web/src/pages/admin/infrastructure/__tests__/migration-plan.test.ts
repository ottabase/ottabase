import type { MigrationPlan } from '@ottabase/ottaorm';
import { describe, expect, it } from 'vitest';
import {
    definitionOf,
    missingIndexes,
    planSql,
    planTitle,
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
        addColumns: [],
        createIndexes: [],
        runMigrations: [],
        doneMigrations: [],
        blockedColumns: [],
        leftoverColumns: [],
        rebuildTables: [],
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
        const drop = preview({ rebuildTables: [{ table: 'todos', dropped: ['mood'], sql: ['DROP TABLE x'] }] });
        expect(words(drop)).toEqual(['One column is left over', 'Delete 1 column']);
        expect(stepsOf(drop)[0].deletes).toBe(true);
        expect(planTitle(preview({ blockedColumns: [{ table: 'posts', column: 'slug', type: 'text' }] }))).toBe(
            'One column cannot be added',
        );
        expect(planTitle(preview({ leftoverColumns: [{ table: 'todos', columns: ['mood'] }] }))).toBe(
            'Nothing is missing',
        );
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
