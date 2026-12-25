import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import * as models from '../../models';
import { autoInit, collectTableSchemas } from '../auto-init';

const notesTable = sqliteTable('notes', { id: text('id').primaryKey(), name: text('name') });
const tagsTable = sqliteTable('tags', { id: text('id').primaryKey(), uses: integer('uses') });

/** An empty database that records what it is told to run. */
function recordingDriver() {
    const executed: string[] = [];
    return {
        executed,
        getDb: () => drizzle(async () => ({ rows: [] })),
        executeRaw: async (sql: string) => {
            executed.push(sql.trim());
            return { results: [] };
        },
    };
}

describe('collectTableSchemas', () => {
    it('collects the tables of a schema module and nothing else', () => {
        expect(
            collectTableSchemas({
                notesTable,
                tagsTable,
                notes: notesTable,
                fakeTable: { name: 'fake' },
                Model: class {},
                helper: () => 'x',
            }),
        ).toEqual({ notesTable, tagsTable });
        expect(collectTableSchemas(null)).toEqual({});
        expect(collectTableSchemas([])).toEqual({});
    });

    it("collects OttaORM's own tables from its models", () => {
        const tables = collectTableSchemas(models);
        expect(Object.keys(tables)).toEqual(expect.arrayContaining(['usersTable', 'organizationsTable', 'rolesTable']));
    });

    it('gives autoInit what it creates', async () => {
        const driver = recordingDriver();
        const result = await autoInit({
            driver: driver as never,
            schema: collectTableSchemas({ notesTable, tagsTable }),
            verbose: false,
        });
        expect(result.success).toBe(true);
        expect(result.details.tablesCreated).toEqual(expect.arrayContaining(['notes', 'tags']));
        expect(driver.executed.join('\n')).toContain('CREATE TABLE IF NOT EXISTS "notes"');
    });
});
