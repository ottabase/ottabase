// ============================================================
// @ottabase/vault — backups, restore, per-tenant export
// ============================================================
// D1 has point-in-time recovery, which is Cloudflare's safety net. This is yours: a copy of
// every table in a bucket you control, readable by anything that reads JSON, restorable
// into a fresh database, and sliceable per tenant when a customer asks for their data.
// ============================================================

export type Awaitable<T> = T | Promise<T>;

export interface RawResult {
    results?: Array<Record<string, unknown>>;
    meta?: { changes?: number };
}

export interface RawStatement {
    sql: string;
    params?: unknown[];
}

/** Raw SQL against the app's database. `batch` runs statements as one transaction (D1's `batch`). */
export interface RawDriver {
    executeRaw(sql: string, params?: unknown[]): Promise<RawResult>;
    batch?(statements: RawStatement[]): Promise<RawResult[]>;
}

/** What R2 keeps of a file's headers. */
export interface HttpMetadata {
    contentType?: string;
    contentLanguage?: string;
    contentDisposition?: string;
    contentEncoding?: string;
    cacheControl?: string;
    cacheExpiry?: Date;
}

/** The slice of `R2Bucket` the vault uses, so tests can hand it a Map. */
export interface BucketLike {
    put(
        key: string,
        value: string | ArrayBuffer | ReadableStream,
        options?: { httpMetadata?: HttpMetadata; customMetadata?: Record<string, string> },
    ): Promise<unknown>;
    get(key: string): Promise<{
        text(): Promise<string>;
        /** The bytes as a stream, which an R2 `put` takes as is: how an object is copied. */
        body?: ReadableStream;
        etag?: string;
        httpMetadata?: HttpMetadata;
        customMetadata?: Record<string, string>;
    } | null>;
    list(options?: {
        prefix?: string;
        delimiter?: string;
        cursor?: string;
        limit?: number;
        /** R2 lists metadata only when asked. */
        include?: Array<'httpMetadata' | 'customMetadata'>;
    }): Promise<{
        objects: Array<{
            key: string;
            size: number;
            etag?: string;
            uploaded?: Date | string;
            httpMetadata?: HttpMetadata;
            customMetadata?: Record<string, string>;
        }>;
        delimitedPrefixes: string[];
        truncated: boolean;
        cursor?: string;
    }>;
    delete(keys: string | string[]): Promise<void>;
}

/** What a backup says about the bucket's objects it snapshotted. */
export interface BackupObjects {
    /** Object key of the `objects.ndjson` listing (key, etag, size, uploaded, metadata per line). */
    key: string;
    count: number;
    bytes: number;
    /** Objects whose bytes were new to the content store; the rest were there from earlier snapshots. */
    copied: number;
}

export interface RestoredObjects {
    restored: number;
    /** Live objects whose bytes and metadata already matched the snapshot. */
    skipped: number;
    /** Keys whose bytes were gone from the content store. */
    missing: string[];
}

export interface BackupTable {
    name: string;
    /** Object key of the table's NDJSON. */
    key: string;
    rows: number;
    bytes: number;
    /** Column order at backup time; restore intersects it with the live table. */
    columns: string[];
}

export type BackupTrigger = 'manual' | 'scheduled';

export interface BackupManifest {
    version: 1;
    id: string;
    appId: string;
    label: string | null;
    /** Who asked for it: an admin, or the nightly schedule. The manual-backup cap counts only `manual`. */
    trigger: BackupTrigger;
    createdAt: string;
    durationMs: number;
    tables: BackupTable[];
    /** `CREATE TABLE` statements as SQLite reported them, for reference and for rebuilding elsewhere. */
    schema: Array<{ name: string; sql: string }>;
    /** One snapshot per source bucket (by its `objects.buckets` name), when `objects` is configured and on. */
    objects?: Record<string, BackupObjects>;
}

export interface RestoreResult {
    id: string;
    tables: Array<{ name: string; rows: number; skippedColumns: string[] }>;
    /** Tables in the backup that no longer exist (or are excluded) and were left alone. */
    skippedTables: string[];
    /**
     * Rows of the backup that were left out, because a foreign key says they belong to a row that is neither in the
     * backup nor in the database. Each row is given by its primary key, or whole when its table has none.
     */
    withoutParent: Array<{ table: string; parent: string; rows: Array<Record<string, unknown>> }>;
    /**
     * Rows that are back without such a parent, with `columns` empty: their foreign key says ON DELETE SET NULL and the
     * columns may be empty. The rows are given as above.
     */
    keptWithoutParent: Array<{
        table: string;
        parent: string;
        columns: string[];
        rows: Array<Record<string, unknown>>;
    }>;
    /** Per source bucket, by name. */
    objects?: Record<string, RestoredObjects>;
}

/** Which buckets' objects a backup snapshots. */
export interface ObjectsOptions<Env> {
    /**
     * The buckets whose objects are snapshotted, by a stable name (it keys the manifest and the
     * listing file, so renaming one orphans its old snapshots). An unbound bucket is skipped.
     * Default: `{ files: <the vault's own bucket> }`.
     */
    buckets?: Record<string, (env: Env) => BucketLike | null | undefined>;
    /** Key prefixes to snapshot, in every source. Default `['']`: everything. */
    prefixes?: string[];
    /** Key prefixes left out, in every source. The vault's own prefix always is. */
    exclude?: string[];
}

/** Which rows a tenant export takes: every row whose `column` equals `value`, in every table that has the column. */
export interface ExportScope {
    column: string;
    value: string;
}

/** What an export takes of one table, when it is given a list (`only`). */
export interface ExportPick {
    /** The columns given out. One the table does not have is left out. */
    columns: string[];
    /** The column to match in this table, in place of the scope's. */
    column?: string;
    /** Also keep to rows where this column equals `value` or is empty. Skipped when the table has no such column. */
    within?: { column: string; value: string | null };
}

/**
 * One table of the export a person takes themselves (`GET /export/me`). A table that is not listed is not exported,
 * and neither is a column.
 */
export interface ExportTable {
    /** The columns given out. */
    columns: string[];
    /** The column that names the person. Default: the router's `userColumn`. `null`: not in a person's export. */
    userColumn?: string | null;
    /**
     * The column that names the organization. Default: the router's `tenantColumn`. A person's rows are kept to
     * their organization by it. `null`: not in an organization's export, and a person's rows are not kept to one.
     */
    organizationColumn?: string | null;
}

/** Table name to what `GET /export/me` gives out of it. */
export type ExportTables = Record<string, ExportTable>;

export interface VaultOptions<Env> {
    driver: (env: Env) => RawDriver;
    /**
     * The bucket backups live in. Null means backups are not configured (routes answer 503).
     * Give it a bucket of its own that no route serves: backups hold every row of every tenant.
     */
    bucket: (env: Env) => BucketLike | null | undefined;
    appId: (env: Env) => string;
    /** Key prefix inside the bucket. Default `vault`. Keys are `<prefix>/<appId>/<backupId>/<table>.ndjson`. */
    prefix?: string;
    /** Tables never backed up, restored or exported, on top of SQLite's and D1's own. */
    exclude?: string[];
    /** Rows read per query. Default 1000. */
    pageSize?: number;
    now?: () => Date;
    /** Backup id for a timestamp. Must sort chronologically. `_objects` is refused: the stored files are there. */
    id?: (at: Date) => string;
    /**
     * Snapshot buckets' objects (uploads, media) with every backup: their listing beside the
     * tables, their bytes in the vault bucket's content store keyed by etag, copied once. Off when absent.
     */
    objects?: ObjectsOptions<Env>;
}

export interface Vault<Env> {
    /** User tables, with their CREATE statements. */
    tables(env: Env): Promise<Array<{ name: string; sql: string }>>;
    /**
     * Not a picture of one moment: a row deleted while it runs may be in it without its parent. Rows added while it
     * runs are in it together with their parents.
     * `objects: false` leaves the bucket out of this backup even when snapshots are configured.
     * `trigger` defaults to `manual`; the cron job passes `scheduled`.
     */
    backup(
        env: Env,
        options?: { tables?: string[]; label?: string; objects?: boolean; trigger?: BackupTrigger },
    ): Promise<BackupManifest>;
    /** The newest `limit` finished backups (default 20), newest first. */
    list(env: Env, limit?: number): Promise<BackupManifest[]>;
    manifest(env: Env, id: string): Promise<BackupManifest | null>;
    /**
     * Put the backup's rows back. Each table is emptied first unless `truncate: false` (then
     * rows are upserted by primary key). Runs as one transaction with deferred foreign keys when
     * the driver can batch, so parents and children land together. A row whose parent is gone is
     * left out and named in `withoutParent`, or kept with an empty link where its key says
     * ON DELETE SET NULL and named in `keptWithoutParent`.
     */
    restore(
        env: Env,
        id: string,
        options?: { tables?: string[]; truncate?: boolean; objects?: boolean },
    ): Promise<RestoreResult>;
    remove(env: Env, id: string): Promise<boolean>;
    /**
     * Delete backups older than `keepDays`, always keeping the newest one, then drop the object
     * bytes no remaining backup names. While another backup is being written no object bytes are
     * dropped. One that began a day ago and never finished is deleted too. Returns the ids of the
     * finished backups removed.
     */
    prune(env: Env, keepDays: number): Promise<string[]>;
    /**
     * NDJSON stream of `{ table, row }` lines for one tenant. With `only`, the tables it names and nothing else,
     * each with the columns listed for it.
     */
    export(
        env: Env,
        scope: ExportScope,
        options?: { tables?: string[]; only?: Record<string, ExportPick> },
    ): ReadableStream<Uint8Array>;
}

export class VaultError extends Error {
    constructor(
        public readonly code: 'NO_BUCKET' | 'NOT_FOUND' | 'VALIDATION',
        message: string,
    ) {
        super(message);
        this.name = 'VaultError';
    }
}
