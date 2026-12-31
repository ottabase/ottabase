import {
    FILE_STORE,
    byteLength,
    decodeRow,
    encodeRow,
    isInternalTable,
    isValidBackupId,
    ndjsonLines,
    quoteIdent,
} from './codec';
import { contentKey, parseEntries, restoreObjects, snapshotObjects } from './objects';
import { takeOrphans, type LoadedTable, type TableShape } from './orphans';
import {
    VaultError,
    type BackupManifest,
    type BackupObjects,
    type BackupTable,
    type BucketLike,
    type RawDriver,
    type RawStatement,
    type RestoreResult,
    type Vault,
    type VaultOptions,
} from './types';

/** D1 binds at most 100 parameters per statement. */
const MAX_PARAMS = 100;

/**
 * How long an unfinished backup counts as still running. A scheduled run may last 15 minutes and a request has no fixed
 * end, so a day is far more than either needs; after it the backup is taken for dead and cleaned up.
 */
const UNFINISHED_MS = 24 * 3_600_000;

/** `20261016T022300Z-3f9a`: sorts chronologically, safe in a URL and an object key. */
export function defaultBackupId(at: Date): string {
    const stamp = at
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}Z$/, 'Z');
    return `${stamp}-${crypto.randomUUID().slice(0, 4)}`;
}

/** How far a table has been read. */
interface Place {
    /** The last rowid read; null when the table was empty. */
    rowid: number | null;
    /** The table has no rowids and was read in one go. */
    whole: boolean;
}

/** A table as the backup has read it, with what is needed to look at it once more. */
interface ReadTable {
    entry: BackupTable;
    key: string[];
    place: Place;
}

export function createVault<Env = unknown>(options: VaultOptions<Env>): Vault<Env> {
    const prefix = options.prefix ?? 'vault';
    const pageSize = options.pageSize ?? 1000;
    const now = options.now ?? (() => new Date());
    const makeId = options.id ?? defaultBackupId;
    const excluded = new Set(options.exclude ?? []);
    const skip = (name: string) => isInternalTable(name) || excluded.has(name);

    const bucketOf = (env: Env): BucketLike => {
        const bucket = options.bucket(env);
        if (!bucket) throw new VaultError('NO_BUCKET', 'No bucket is configured for backups');
        return bucket;
    };
    const appDir = (env: Env) => `${prefix}/${options.appId(env)}/`;
    const backupDir = (env: Env, id: string) => {
        if (!isValidBackupId(id)) throw new VaultError('VALIDATION', `Invalid backup id "${id}"`);
        return `${appDir(env)}${id}/`;
    };
    /** The content store: one object per etag, shared by every snapshot of the app. */
    const objectStore = (env: Env) => `${appDir(env)}${FILE_STORE}/`;
    /** The bound source buckets, by name. */
    const objectSources = (env: Env): Array<[string, BucketLike]> => {
        if (!options.objects) return [];
        const buckets = options.objects.buckets ?? { files: options.bucket };
        return Object.entries(buckets).flatMap(([name, bucket]) => {
            const bound = bucket(env);
            return bound ? [[name, bound] as [string, BucketLike]] : [];
        });
    };

    async function tables(env: Env): Promise<Array<{ name: string; sql: string }>> {
        const rows =
            (
                await options
                    .driver(env)
                    .executeRaw(`SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name`)
            ).results ?? [];
        return rows
            .map((row) => ({ name: String(row.name), sql: String(row.sql ?? '') }))
            .filter((table) => !skip(table.name));
    }

    /** A table's columns, those of its primary key in key order, and those that may not be empty. */
    async function shape(driver: RawDriver, table: string): Promise<TableShape> {
        const rows = (await driver.executeRaw(`PRAGMA table_info(${quoteIdent(table)})`)).results ?? [];
        return {
            columns: rows.map((row) => String(row.name)),
            key: rows
                .filter((row) => Number(row.pk) > 0)
                .sort((a, b) => Number(a.pk) - Number(b.pk))
                .map((row) => String(row.name)),
            required: rows.filter((row) => Number(row.notnull) || Number(row.pk)).map((row) => String(row.name)),
        };
    }

    /**
     * Rows in rowid order, a page at a time, so a large table never comes back in one result. `place` is kept at
     * the last rowid read, or `whole` for a table that has none.
     */
    async function* rows(
        driver: RawDriver,
        table: string,
        where?: { sql: string; params: unknown[] },
        place: Place = { rowid: null, whole: false },
    ): AsyncGenerator<Record<string, unknown>> {
        const from = quoteIdent(table);
        const filter = where ? ` AND ${where.sql}` : '';
        const filterParams = where?.params ?? [];
        let cursor: number | null = null;
        for (;;) {
            const sql =
                cursor === null
                    ? `SELECT rowid AS _rowid_, * FROM ${from} WHERE 1 = 1${filter} ORDER BY rowid LIMIT ?`
                    : `SELECT rowid AS _rowid_, * FROM ${from} WHERE rowid > ?${filter} ORDER BY rowid LIMIT ?`;
            const params = cursor === null ? [...filterParams, pageSize] : [cursor, ...filterParams, pageSize];
            let page: Array<Record<string, unknown>>;
            try {
                page = (await driver.executeRaw(sql, params)).results ?? [];
            } catch (error) {
                // ponytail: a WITHOUT ROWID table cannot be keyset-paged this way; read it whole.
                if (cursor === null && /rowid/i.test(error instanceof Error ? error.message : String(error))) {
                    const all =
                        (await driver.executeRaw(`SELECT * FROM ${from} WHERE 1 = 1${filter}`, filterParams)).results ??
                        [];
                    place.whole = true;
                    for (const row of all) yield row;
                    return;
                }
                throw error;
            }
            for (const row of page) {
                const { _rowid_, ...rest } = row;
                cursor = Number(_rowid_);
                place.rowid = cursor;
                yield rest;
            }
            if (page.length < pageSize) return;
        }
    }

    /**
     * What was added to the tables since each was read, all seen at one moment. A row and its parent that were both
     * written after the parent's table was read would otherwise be in the backup without the parent. It needs no
     * foreign keys. A row deleted meanwhile is not noticed, nor is one that took the rowid of a deleted row.
     */
    async function addNewRows(driver: RawDriver, bucket: BucketLike, read: ReadTable[]): Promise<void> {
        const statements = read.map(({ entry, place }): RawStatement => {
            const from = quoteIdent(entry.name);
            if (place.whole) return { sql: `SELECT * FROM ${from}` };
            if (place.rowid === null) return { sql: `SELECT * FROM ${from} ORDER BY rowid` };
            return { sql: `SELECT * FROM ${from} WHERE rowid > ? ORDER BY rowid`, params: [place.rowid] };
        });
        if (statements.length === 0) return;
        // ponytail: without a batch each table is seen at its own moment, and a row added in between can still be missed.
        const results = driver.batch ? await driver.batch(statements) : [];
        if (!driver.batch) {
            for (const statement of statements) results.push(await driver.executeRaw(statement.sql, statement.params));
        }
        for (const [i, { entry, key, place }] of read.entries()) {
            const added = (results[i].results ?? []).map(encodeRow);
            if (added.length === 0 && !place.whole) continue;
            let lines: string[] = [];
            if (!place.whole) {
                const object = await bucket.get(entry.key);
                if (!object) throw new Error(`[vault] ${entry.key} is gone while its backup is being written`);
                lines = [...ndjsonLines(await object.text())];
                // A row that was replaced has a new rowid: only the new one stays
                if (key.length > 0) {
                    const idOf = (row: Record<string, unknown>) => JSON.stringify(key.map((name) => row[name]));
                    const newer = new Set(added.map(idOf));
                    lines = lines.filter((line) => !newer.has(idOf(JSON.parse(line) as Record<string, unknown>)));
                }
            }
            for (const row of added) lines.push(JSON.stringify(row));
            Object.assign(entry, await putRows(bucket, entry.key, lines));
        }
    }

    async function putRows(bucket: BucketLike, key: string, lines: string[]): Promise<{ rows: number; bytes: number }> {
        const body = lines.length ? `${lines.join('\n')}\n` : '';
        await bucket.put(key, body, { httpMetadata: { contentType: 'application/x-ndjson' } });
        return { rows: lines.length, bytes: byteLength(body) };
    }

    async function readManifest(bucket: BucketLike, dir: string): Promise<BackupManifest | null> {
        const object = await bucket.get(`${dir}manifest.json`);
        if (!object) return null;
        return JSON.parse(await object.text()) as BackupManifest;
    }

    /** When the backup in this folder began, by the note it leaves first. Null: the folder has no such note. */
    async function startedAt(bucket: BucketLike, dir: string): Promise<number | null> {
        const object = await bucket.get(`${dir}started.json`);
        return object ? Date.parse((JSON.parse(await object.text()) as { startedAt: string }).startedAt) : null;
    }

    /** Every backup's folder, newest first, the unfinished ones too. The file store beside them is not one. */
    async function listIds(env: Env, bucket: BucketLike): Promise<string[]> {
        const base = appDir(env);
        const store = objectStore(env);
        const ids: string[] = [];
        let cursor: string | undefined;
        do {
            const page = await bucket.list({ prefix: base, delimiter: '/', cursor });
            for (const dir of page.delimitedPrefixes) if (dir !== store) ids.push(dir.slice(base.length, -1));
            cursor = page.truncated ? page.cursor : undefined;
        } while (cursor);
        return ids.sort().reverse();
    }

    async function keysUnder(bucket: BucketLike, dir: string): Promise<string[]> {
        const keys: string[] = [];
        let cursor: string | undefined;
        do {
            const page = await bucket.list({ prefix: dir, cursor });
            for (const object of page.objects) keys.push(object.key);
            cursor = page.truncated ? page.cursor : undefined;
        } while (cursor);
        return keys;
    }

    const api: Vault<Env> = {
        tables,

        async backup(env, { tables: only, label, objects: withObjects = true, trigger = 'manual' } = {}) {
            const started = now();
            const t0 = Date.now();
            const driver = options.driver(env);
            const bucket = bucketOf(env);
            const id = makeId(started);
            const dir = backupDir(env, id);
            const all = await tables(env);
            const chosen = only ? all.filter((table) => only.includes(table.name)) : all;
            const read: ReadTable[] = [];
            // Written first, and before the file store is looked at: a prune that sees it deletes no stored file
            await bucket.put(`${dir}started.json`, JSON.stringify({ startedAt: started.toISOString() }), {
                httpMetadata: { contentType: 'application/json' },
            });
            for (const table of chosen) {
                const { columns, key: primary } = await shape(driver, table.name);
                const place: Place = { rowid: null, whole: false };
                // ponytail: a table's NDJSON is assembled in memory; move to an R2 multipart upload
                // per page when one table outgrows the Worker's heap.
                const lines: string[] = [];
                for await (const row of rows(driver, table.name, undefined, place)) {
                    lines.push(JSON.stringify(encodeRow(row)));
                }
                const key = `${dir}${table.name}.ndjson`;
                const entry = { name: table.name, key, ...(await putRows(bucket, key, lines)), columns };
                read.push({ entry, key: primary, place });
            }
            await addNewRows(driver, bucket, read);
            const sources = withObjects ? objectSources(env) : [];
            let snapshot: Record<string, BackupObjects> | undefined;
            for (const [name, source] of sources) {
                snapshot ??= {};
                snapshot[name] = await snapshotObjects({
                    source,
                    vault: bucket,
                    store: objectStore(env),
                    prefixes: options.objects?.prefixes ?? [''],
                    exclude: [`${prefix}/`, ...(options.objects?.exclude ?? [])],
                    dir,
                    name,
                });
            }
            const manifest: BackupManifest = {
                version: 1,
                id,
                appId: options.appId(env),
                label: label ?? null,
                trigger,
                createdAt: started.toISOString(),
                durationMs: Date.now() - t0,
                tables: read.map(({ entry }) => entry),
                schema: chosen.map(({ name, sql }) => ({ name, sql })),
                ...(snapshot ? { objects: snapshot } : {}),
            };
            // Written last: a backup that died halfway is never listed, and never restored.
            await bucket.put(`${dir}manifest.json`, JSON.stringify(manifest), {
                httpMetadata: { contentType: 'application/json' },
            });
            return manifest;
        },

        async list(env, limit = 20) {
            const bucket = bucketOf(env);
            const manifests: BackupManifest[] = [];
            // An unfinished backup has no manifest and does not count, so read on until there are enough
            for (const id of await listIds(env, bucket)) {
                if (manifests.length >= limit) break;
                const manifest = await readManifest(bucket, backupDir(env, id));
                if (manifest) manifests.push(manifest);
            }
            return manifests;
        },

        async manifest(env, id) {
            return readManifest(bucketOf(env), backupDir(env, id));
        },

        async restore(env, id, { tables: only, truncate = true, objects: withObjects = true } = {}) {
            const driver = options.driver(env);
            const bucket = bucketOf(env);
            const manifest = await readManifest(bucket, backupDir(env, id));
            if (!manifest) throw new VaultError('NOT_FOUND', `Backup ${id} not found`);
            const live = new Set((await tables(env)).map((table) => table.name));
            const result: RestoreResult = {
                id,
                tables: [],
                skippedTables: [],
                withoutParent: [],
                keptWithoutParent: [],
            };
            const loaded = new Map<string, LoadedTable>();
            for (const table of manifest.tables) {
                if (only && !only.includes(table.name)) continue;
                if (!live.has(table.name) || skip(table.name)) {
                    result.skippedTables.push(table.name);
                    continue;
                }
                const object = await bucket.get(table.key);
                if (!object) {
                    result.skippedTables.push(table.name);
                    continue;
                }
                const { columns: names, key, required } = await shape(driver, table.name);
                const columns = table.columns.filter((column) => names.includes(column));
                const skippedColumns = table.columns.filter((column) => !names.includes(column));
                const rows = columns.length > 0 ? [...ndjsonLines(await object.text())].map(decodeRow) : [];
                loaded.set(table.name, { name: table.name, columns, key, required, rows });
                result.tables.push({ name: table.name, rows: rows.length, skippedColumns });
            }
            Object.assign(result, await takeOrphans(driver, loaded, (table) => shape(driver, table), truncate));
            for (const table of result.tables) table.rows = loaded.get(table.name)!.rows.length;

            // Every table is emptied before any row goes in. Deleting a parent deletes its children where the
            // foreign key says so, also when keys are checked late, and would take rows that are already back.
            const empties: RawStatement[] = [];
            const inserts: RawStatement[] = [];
            for (const { name, columns, key, rows } of loaded.values()) {
                const target = quoteIdent(name);
                if (truncate) empties.push({ sql: `DELETE FROM ${target}` });
                if (columns.length === 0) continue;
                // A row that exists is changed in place: a REPLACE deletes it first, and its children with it
                const others = columns.filter((column) => !key.includes(column)).map(quoteIdent);
                const update = others.map((column) => `${column} = excluded.${column}`).join(', ');
                const onConflict =
                    key.length > 0 && key.every((column) => columns.includes(column))
                        ? ` ON CONFLICT (${key.map(quoteIdent).join(', ')}) DO ${update ? `UPDATE SET ${update}` : 'NOTHING'}`
                        : '';
                const into = `INSERT OR REPLACE INTO ${target} (${columns.map(quoteIdent).join(', ')}) VALUES`;
                const placeholders = `(${columns.map(() => '?').join(', ')})`;
                const perStatement = Math.max(1, Math.floor(MAX_PARAMS / columns.length));
                for (let i = 0; i < rows.length; i += perStatement) {
                    const batch = rows.slice(i, i + perStatement);
                    inserts.push({
                        sql: `${into} ${batch.map(() => placeholders).join(', ')}${onConflict}`,
                        params: batch.flatMap((row) => columns.map((column) => row[column] ?? null)),
                    });
                }
            }
            const statements = [{ sql: 'PRAGMA defer_foreign_keys = true' }, ...empties, ...inserts];
            if (driver.batch) {
                await driver.batch(statements);
            } else {
                // ponytail: without a batch the restore is not atomic and foreign keys are checked per
                // statement; give the driver a `batch` (D1 has one) for a real restore.
                for (const statement of statements) await driver.executeRaw(statement.sql, statement.params);
            }
            if (withObjects && manifest.objects) {
                const sources = new Map(objectSources(env));
                for (const [name, snapshot] of Object.entries(manifest.objects)) {
                    // A bucket no longer bound (or renamed) cannot take its objects back: left alone.
                    const source = sources.get(name);
                    if (!source) continue;
                    const listing = await bucket.get(snapshot.key);
                    result.objects ??= {};
                    result.objects[name] = await restoreObjects({
                        source,
                        vault: bucket,
                        store: objectStore(env),
                        entries: listing ? parseEntries(await listing.text()) : [],
                    });
                }
            }
            return result;
        },

        async remove(env, id) {
            const bucket = bucketOf(env);
            const keys = await keysUnder(bucket, backupDir(env, id));
            for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
            return keys.length > 0;
        },

        async prune(env, keepDays) {
            const bucket = bucketOf(env);
            const store = objectStore(env);
            const time = now().getTime();
            const cutoff = time - keepDays * 86_400_000;
            // Listed before the backups are read, so a file that a later one stores is never up for deletion
            const stored = options.objects ? await keysUnder(bucket, store) : [];
            const ids = await listIds(env, bucket);
            const needed = new Set<string>();
            const removed: string[] = [];
            let newest = true;
            let running = false;
            for (const id of ids) {
                const dir = backupDir(env, id);
                const manifest = await readManifest(bucket, dir);
                if (!manifest) {
                    const started = await startedAt(bucket, dir);
                    // Without the note it may not be a backup at all: left alone
                    if (started === null) continue;
                    if (time - started >= UNFINISHED_MS) await api.remove(env, id);
                    else running = true;
                    continue;
                }
                // The newest backup is never pruned, whatever its age: an old copy beats no copy.
                if (!newest && Date.parse(manifest.createdAt) < cutoff) {
                    await api.remove(env, id);
                    removed.push(id);
                } else if (stored.length && !running) {
                    for (const snapshot of Object.values(manifest.objects ?? {})) {
                        const listing = await bucket.get(snapshot.key);
                        if (!listing) continue;
                        for (const entry of parseEntries(await listing.text()))
                            needed.add(contentKey(store, entry.etag));
                    }
                }
                newest = false;
            }
            // File bytes are shared across backups: drop what none names. A backup still running has not said yet what
            // it needs, and that may be an old file, so then they all stay until the next prune.
            const unused = running ? [] : stored.filter((key) => !needed.has(key));
            const known = new Set(ids);
            for (let i = 0; i < unused.length; i += 1000) {
                // One may have started since
                if ((await listIds(env, bucket)).some((id) => !known.has(id))) break;
                await bucket.delete(unused.slice(i, i + 1000));
            }
            return removed;
        },

        export(env, scope, { tables: named, only } = {}) {
            quoteIdent(scope.column); // refuse an unsafe name at once, not on the first read
            const driver = options.driver(env);
            const encoder = new TextEncoder();
            const lines = (async function* () {
                const all = await tables(env);
                for (const table of all) {
                    if (named && !named.includes(table.name)) continue;
                    const pick =
                        only && Object.prototype.hasOwnProperty.call(only, table.name) ? only[table.name] : null;
                    if (only && !pick) continue;
                    const { columns: has } = await shape(driver, table.name);
                    const match = pick?.column ?? scope.column;
                    if (!has.includes(match)) continue;
                    const where = { sql: `${quoteIdent(match)} = ?`, params: [scope.value] as unknown[] };
                    if (pick?.within && has.includes(pick.within.column)) {
                        const within = quoteIdent(pick.within.column);
                        if (pick.within.value === null) where.sql += ` AND ${within} IS NULL`;
                        else {
                            where.sql += ` AND (${within} = ? OR ${within} IS NULL)`;
                            where.params.push(pick.within.value);
                        }
                    }
                    const keep = pick ? pick.columns.filter((name) => has.includes(name)) : null;
                    for await (const row of rows(driver, table.name, where)) {
                        const out = keep ? Object.fromEntries(keep.map((name) => [name, row[name]])) : row;
                        yield encoder.encode(`${JSON.stringify({ table: table.name, row: encodeRow(out) })}\n`);
                    }
                }
            })();
            return new ReadableStream<Uint8Array>({
                async pull(controller) {
                    const next = await lines.next();
                    if (next.done) controller.close();
                    else controller.enqueue(next.value);
                },
                cancel() {
                    void lines.return(undefined);
                },
            });
        },
    };
    return api;
}

/** The slice of `D1Database` the adapter needs. */
export interface D1Like {
    prepare(sql: string): D1StatementLike;
    batch(statements: D1StatementLike[]): Promise<Array<{ results?: unknown[]; meta?: { changes?: number } }>>;
}
export interface D1StatementLike {
    bind(...values: unknown[]): D1StatementLike;
    all(): Promise<{ results?: unknown[]; meta?: { changes?: number } }>;
}

/** A `RawDriver` over the D1 binding, with `batch` so restores run as one transaction. */
export function d1Driver(d1: D1Like): Required<RawDriver> {
    const prepare = (sql: string, params: unknown[] = []) =>
        params.length > 0 ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
    return {
        executeRaw: async (sql, params) =>
            (await prepare(sql, params).all()) as Awaited<ReturnType<RawDriver['executeRaw']>>,
        batch: async (statements) =>
            (await d1.batch(statements.map((statement) => prepare(statement.sql, statement.params)))) as Awaited<
                ReturnType<NonNullable<RawDriver['batch']>>
            >,
    };
}
