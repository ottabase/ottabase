import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { autoInit } from '../auto-init';

const notesTable = sqliteTable('notes', { id: text('id').primaryKey(), name: text('name') });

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

describe('autoInit verbose option (#289)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('does not print migration statements when verbose is false', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const driver = recordingDriver();

        const result = await autoInit({ driver: driver as never, schema: { notesTable }, verbose: false });

        expect(result.success).toBe(true);
        expect(driver.executed.join('\n')).toContain('CREATE TABLE IF NOT EXISTS "notes"');
        const printed = log.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
        expect(printed).not.toContain('CREATE TABLE');
        expect(printed).not.toContain('Creating table');
        expect(log).not.toHaveBeenCalled();
    });

    it('still prints migration statements by default', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const driver = recordingDriver();

        const result = await autoInit({ driver: driver as never, schema: { notesTable } });

        expect(result.success).toBe(true);
        const printed = log.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
        expect(printed).toContain('CREATE TABLE IF NOT EXISTS "notes"');
    });
});
