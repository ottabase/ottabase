// ============================================================
// @ottabase/vault: rows whose parent is gone
// ============================================================
// A backup reads one table after another, so it can hold a row whose parent was deleted before
// the parent's table was read. Where the database has a foreign key, one such row makes the
// whole restore fail. So before anything is written these rows are taken out, or kept with an
// empty link where the key says ON DELETE SET NULL, as the database does when a parent goes.
// The result names both. Only the database's own foreign keys are known here: without one nothing is checked.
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
    /** Columns that may not be empty. */
    required: string[];
    rows: Row[];
}

export interface TableShape {
    columns: string[];
    key: string[];
    required: string[];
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

/** `name` as `names` spells it. Capitals do not count in SQLite, and a foreign key may be written with others. */
function spelledIn(names: string[], name: string): string | undefined {
    if (names.includes(name)) return name;
    return names.find((other) => other.toLowerCase() === name.toLowerCase());
}

interface Link {
    child: LoadedTable;
    parent: string;
    from: string[];
    to: string[];
    /** The row may stay without its parent: ON DELETE SET NULL, and every column of the key may be empty. */
    mayStay: boolean;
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
            const named = String(lines[0].table);
            const parent = spelledIn([...loaded.keys()], named) ?? named;
            const own = await shape(parent);
            const known = loaded.get(parent)?.columns ?? own.columns;
            const from = lines.flatMap((line) => spelledIn(child.columns, String(line.from)) ?? []);
            // A key that names no column means the parent's primary key
            const to = lines.flatMap((line, i) => spelledIn(known, String(line.to ?? own.key[i])) ?? []);
            // A column or a table that is not there: nothing to compare, the database decides
            if (from.length < lines.length || to.length < lines.length) continue;
            const live = new Set<string | null>();
            if (!truncate || !loaded.has(parent)) {
                // ponytail: every parent key at once; page it when a parent table outgrows the Worker's heap.
                const sql = `SELECT DISTINCT ${to.map(quoteIdent).join(', ')} FROM ${quoteIdent(parent)}`;
                for (const row of (await driver.executeRaw(sql)).results ?? []) live.add(valuesOf(row, to));
            }
            const mayStay =
                String(lines[0].on_delete).toUpperCase() === 'SET NULL' &&
                !from.some((name) => child.required.includes(name));
            links.push({ child, parent, from, to, mayStay, live });
        }
    }
    return links;
}

/** Take the rows without a parent out of `loaded`, or empty their link where they may stay, and name them all. */
export async function takeOrphans(
    driver: RawDriver,
    loaded: Map<string, LoadedTable>,
    shape: (table: string) => Promise<TableShape>,
    truncate: boolean,
): Promise<Pick<RestoreResult, 'withoutParent' | 'keptWithoutParent'>> {
    const links = await linksOf(driver, loaded, shape, truncate);
    const found = new Map<Link, Row[]>();
    // Without one row, or one value, others may lose their parent, so look again until nothing changes
    for (let again = true; again; ) {
        again = false;
        for (const link of links) {
            const { child, parent, from, to, mayStay, live } = link;
            const parents = new Set(loaded.get(parent)?.rows.map((row) => valuesOf(row, to)));
            const kept: Row[] = [];
            const orphans: Row[] = [];
            for (const row of child.rows) {
                const values = valuesOf(row, from);
                (values === null || parents.has(values) || live.has(values) ? kept : orphans).push(row);
            }
            if (orphans.length === 0) continue;
            again = true;
            found.set(link, [...(found.get(link) ?? []), ...orphans]);
            if (mayStay) for (const row of orphans) for (const column of from) row[column] = null;
            else child.rows = kept;
        }
    }

    const result: Pick<RestoreResult, 'withoutParent' | 'keptWithoutParent'> = {
        withoutParent: [],
        keptWithoutParent: [],
    };
    for (const [{ child, parent, from, mayStay }, orphans] of found) {
        // One that lost its link and was then left out for another parent is not kept
        const left = new Set(child.rows);
        const names = child.key.length > 0 ? child.key : child.columns;
        const rows = orphans
            .filter((row) => !mayStay || left.has(row))
            .map((row) => encodeRow(Object.fromEntries(names.map((name) => [name, row[name]]))));
        if (rows.length === 0) continue;
        if (mayStay) result.keptWithoutParent.push({ table: child.name, parent, columns: from, rows });
        else result.withoutParent.push({ table: child.name, parent, rows });
    }
    return result;
}
