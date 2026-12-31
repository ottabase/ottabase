// ============================================================
// @ottabase/vault/react: what the panel says
// ============================================================
// Plain functions, apart from the components, so the wording is tested without rendering.
// ============================================================

import { relativeTime } from '@ottabase/utils/timezone';
import type { BackupManifest, RestoreResult } from '../types';

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
    `${count.toLocaleString()} ${count === 1 ? one : many}`;

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

/** Everything in a backup: rows and bytes of its tables, and the files snapshotted with them. */
export function contents(manifest: BackupManifest) {
    const files = Object.values(manifest.objects ?? {});
    return {
        tables: manifest.tables.length,
        rows: sum(manifest.tables.map((table) => table.rows)),
        bytes: sum(manifest.tables.map((table) => table.bytes)),
        /** Null when the backup did not include files. */
        files: manifest.objects ? sum(files.map((snapshot) => snapshot.count)) : null,
        fileBytes: sum(files.map((snapshot) => snapshot.bytes)),
    };
}

/** "Every day at 02:23 UTC" for a daily cron expression; null for one it cannot say. */
export function dailyAt(schedule: string): string | null {
    const [minute, hour, ...rest] = schedule.trim().split(/\s+/);
    if (rest.join(' ') !== '* * *' || !/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(hour)) return null;
    return `Every day at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')} UTC`;
}

/** Two nights without one is the point where the health check speaks up too. */
const STALE_MS = 2 * 86_400_000;

/**
 * What the panel opens with: how old the newest backup is. None at all is as bad as an old one, which is what the health
 * check and the scheduled task say about it.
 */
export function backupVerdict(newest: string | undefined, now = Date.now()): { title: string; tone: 'plain' | 'bad' } {
    if (newest === undefined) return { title: 'There is no backup', tone: 'bad' };
    const at = Date.parse(newest);
    return { title: `Last backed up ${relativeTime(new Date(at))}`, tone: now - at > STALE_MS ? 'bad' : 'plain' };
}

/** "what they belong to in posts is gone: c1, c2", with the first few rows by their primary key. */
function goneFrom(parent: string, rows: Array<Record<string, unknown>>): string {
    const names = rows.slice(0, 5).map((row) => Object.values(row).join(' / '));
    const who = rows.length === 1 ? 'it belongs' : 'they belong';
    return `what ${who} to in ${parent} is gone: ${names.join(', ')}${rows.length > 5 ? ' and more' : ''}`;
}

/** What a restore did, and what it left alone: a table that is gone or a file that is lost must not pass in silence. */
export function restoreReport(result: RestoreResult | undefined): { done: string; left: string[] } {
    if (!result?.tables) return { done: 'Restored.', left: [] };
    const files = Object.values(result.objects ?? {});
    const missing = files.flatMap((bucket) => bucket.missing);
    const rows = plural(sum(result.tables.map((table) => table.rows)), 'row');
    const replaced = plural(sum(files.map((bucket) => bucket.restored)), 'file');
    return {
        done: `${rows} back in ${plural(result.tables.length, 'table')}${files.length > 0 ? `, and ${replaced} replaced` : ''}.`,
        left: [
            ...(result.skippedTables?.length
                ? [`Left alone, because the database no longer has them: ${result.skippedTables.join(', ')}.`]
                : []),
            ...result.tables
                .filter((table) => table.skippedColumns?.length)
                .map((table) => `Columns of ${table.name} that no longer exist: ${table.skippedColumns.join(', ')}.`),
            ...(result.withoutParent ?? []).map(
                ({ table, parent, rows }) =>
                    `${plural(rows.length, 'row')} of ${table} left out, because ${goneFrom(parent, rows)}.`,
            ),
            ...(result.keptWithoutParent ?? []).map(
                ({ table, parent, columns, rows }) =>
                    `${plural(rows.length, 'row')} of ${table} kept with an empty ${columns.join(', ')}, because ${goneFrom(parent, rows)}.`,
            ),
            ...(missing.length > 0
                ? [
                      `${plural(missing.length, 'file')} not found in the backup: ${missing.slice(0, 5).join(', ')}${
                          missing.length > 5 ? ' and more' : ''
                      }.`,
                  ]
                : []),
        ],
    };
}
