// ============================================================
// @ottabase/vault: rows whose parent is gone
// ============================================================
// A backup reads one table after another, so it can hold a row whose parent was deleted before
// the parent's table was read. Where the database has a foreign key, one such row makes the
// whole restore fail. These rows are taken out before anything is written, and named in the
// result. Only the database's own foreign keys are known here: without one nothing is checked.
// ============================================================

import { encodeRow, quoteIdent } from './codec';
import type { RawDriver, RestoreResult } from './types';

type Row = Record<string, unknown>;

/** A table of the backup, read and ready to go in. */
export interface LoadedTable {
    name: string;
    /** The columns that both the backup and the database have. */
    columns: string[];
    /** The primary key of the table in the database. */
    key: string[];
    rows: Row[];
}

export interface TableShape {
    columns: string[];
    key: string[];
}

/**
 * The values of some columns as one string, or null when any is empty: such a row needs no parent. Capitals and the
 * type (1 or '1') do not count, as they may not for SQLite. If in doubt a row stays, and the database decides.
 */
function valuesOf(row: Row, columns: string[]): string | null {
    const values = columns.map((column) => row[column] ?? null);
    if (values.includes(null)) return null;
    return JSON.stringify(
        values.map((value) => String(value instanceof ArrayBuffer ? new Uint8Array(value) : value).toLowerCase()),
    );
}

interface Link {
    child: LoadedTable;
    parent: string;
    from: string[];
    to: string[];
    /** Parents in the database that the restore leaves there. */
    live: Set<string | null>;
}

async function linksOf(
    driver: RawDriver,
    loaded: Map<string, LoadedTable>,
    shape: (table: string) => Promise<TableShape>,
    truncate: boolean,
): Promise<Link[]> {
    const links: Link[] = [];
    for (const child of loaded.values()) {
        const found = (await driver.executeRaw(`PRAGMA foreign_key_list(${quoteIdent(child.name)})`)).results ?? [];
        // One line for each column of a key; `id` says which key, `seq` the order
        const keys = new Map<unknown, Row[]>();
        for (const line of found) keys.set(line.id, [...(keys.get(line.id) ?? []), line]);
        for (const lines of keys.values()) {
            lines.sort((a, b) => Number(a.seq) - Number(b.seq));
            const parent = String(lines[0].table);
            const own = await shape(parent);
            const from = lines.map((line) => String(line.from));
            // A key that names no column means the parent's primary key
            const to = lines.map((line, i) => String(line.to ?? own.key[i]));
            const known = loaded.get(parent)?.columns ?? own.columns;
            // A column or a table that is not there: nothing to compare, the database decides
            if (!from.every((name) => child.columns.includes(name)) || !to.every((name) => known.includes(name))) {
                continue;
            }
            const live = new Set<string | null>();
            if (!truncate || !loaded.has(parent)) {
                // ponytail: every parent key at once; page it when a parent table outgrows the Worker's heap.
                const sql = `SELECT DISTINCT ${to.map(quoteIdent).join(', ')} FROM ${quoteIdent(parent)}`;
                for (const row of (await driver.executeRaw(sql)).results ?? []) live.add(valuesOf(row, to));
            }
            links.push({ child, parent, from, to, live });
        }
    }
    return links;
}

/** Take the rows without a parent out of `loaded`, and return what was taken. */
export async function takeOrphans(
    driver: RawDriver,
    loaded: Map<string, LoadedTable>,
    shape: (table: string) => Promise<TableShape>,
    truncate: boolean,
): Promise<RestoreResult['withoutParent']> {
    const links = await linksOf(driver, loaded, shape, truncate);
    const taken: RestoreResult['withoutParent'] = [];
    // A row taken out may be the parent of others, so look again until there are none
    for (let again = true; again; ) {
        again = false;
        for (const { child, parent, from, to, live } of links) {
            const parents = new Set(loaded.get(parent)?.rows.map((row) => valuesOf(row, to)));
            const kept: Row[] = [];
            const orphans: Row[] = [];
            for (const row of child.rows) {
                const values = valuesOf(row, from);
                (values === null || parents.has(values) || live.has(values) ? kept : orphans).push(row);
            }
            if (orphans.length === 0) continue;
            again = true;
            child.rows = kept;
            const names = child.key.length > 0 ? child.key : child.columns;
            const rows = orphans.map((row) => encodeRow(Object.fromEntries(names.map((name) => [name, row[name]]))));
            const entry = taken.find((one) => one.table === child.name && one.parent === parent);
            if (entry) entry.rows.push(...rows);
            else taken.push({ table: child.name, parent, rows });
        }
    }
    return taken;
}
