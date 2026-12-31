import { describe, expect, it } from 'vitest';
import { backupVerdict, contents, dailyAt, formatBytes, plural, restoreReport } from '../react/words';
import type { BackupManifest, RestoreResult } from '../types';

describe('what the vault panel says', () => {
    it('says how big a backup is', () => {
        expect([formatBytes(900), formatBytes(2048), formatBytes(3 * 1024 * 1024)]).toEqual([
            '900 B',
            '2.0 KB',
            '3.0 MB',
        ]);
        expect([plural(1, 'row'), plural(1200, 'row')]).toEqual(['1 row', '1,200 rows']);
    });

    it('adds up tables and files, and tells no files from none taken', () => {
        const manifest = {
            tables: [
                { rows: 2, bytes: 10 },
                { rows: 3, bytes: 20 },
            ],
        } as BackupManifest;
        expect(contents(manifest)).toMatchObject({ tables: 2, rows: 5, bytes: 30, files: null });
        const files = { key: '', copied: 0 };
        expect(
            contents({
                ...manifest,
                objects: { a: { ...files, count: 4, bytes: 5 }, b: { ...files, count: 0, bytes: 0 } },
            }),
        ).toMatchObject({ files: 4, fileBytes: 5 });
    });

    it('is as loud about no backup as about an old one', () => {
        const now = Date.parse('2026-12-25T12:00:00Z');
        expect(backupVerdict(undefined, now)).toEqual({ title: 'There is no backup', tone: 'bad' });
        expect(backupVerdict('2026-12-24T02:23:00Z', now).tone).toBe('plain');
        expect(backupVerdict('2026-12-20T02:23:00Z', now).tone).toBe('bad');
        expect(backupVerdict(new Date(Date.now() - 3 * 3_600_000).toISOString()).title).toBe(
            'Last backed up 3 hours ago',
        );
    });

    it('reads a daily schedule aloud, and leaves any other to its expression', () => {
        expect(dailyAt('23 2 * * *')).toBe('Every day at 02:23 UTC');
        expect(dailyAt('*/5 * * * *')).toBeNull();
        expect(dailyAt('0 3 * * 1')).toBeNull();
    });

    it('reports what a restore could not put back', () => {
        const table = { name: 'posts', rows: 4, skippedColumns: [] as string[] };
        const clean: RestoreResult = {
            id: 'x',
            tables: [table],
            skippedTables: [],
            withoutParent: [],
            keptWithoutParent: [],
        };
        expect(restoreReport(clean)).toEqual({ done: '4 rows back in 1 table.', left: [] });
        const { done, left } = restoreReport({
            ...clean,
            tables: [{ ...table, skippedColumns: ['mood'] }],
            skippedTables: ['old_notes'],
            withoutParent: [{ table: 'comments', parent: 'posts', rows: [{ id: 'c1' }, { id: 'c2' }] }],
            keptWithoutParent: [{ table: 'audit_logs', parent: 'users', columns: ['user_id'], rows: [{ id: 'l1' }] }],
            objects: { files: { restored: 2, skipped: 1, missing: ['a.png'] } },
        });
        expect(done).toBe('4 rows back in 1 table, and 2 files replaced.');
        expect(left).toHaveLength(5);
        expect(left).toContain(
            '1 row of audit_logs kept with an empty user_id, because what it belongs to in users is gone: l1.',
        );
        expect(left.join(' ')).toMatch(/old_notes.*mood.*a\.png/);
        expect(left).toContain('2 rows of comments left out, because what they belong to in posts is gone: c1, c2.');
    });
});
