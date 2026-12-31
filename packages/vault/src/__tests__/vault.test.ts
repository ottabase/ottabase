import { createPackageRegistry, mountPackages } from '@ottabase/kernel';
import { Router } from '@ottabase/ottarouter';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import {
    createVault,
    createVaultPackage,
    d1Driver,
    defaultBackupId,
    type BucketLike,
    type ExportTables,
    type HttpMetadata,
    type RawDriver,
} from '../index';

// ---------- a real database (Node's SQLite) and a Map-backed bucket ----------

function sqliteDriver(db: DatabaseSync): Required<RawDriver> {
    const driver: Required<RawDriver> = {
        async executeRaw(sql, params = []) {
            const statement = db.prepare(sql);
            if (/^\s*(SELECT|PRAGMA|WITH)/i.test(sql)) {
                return { results: statement.all(...(params as SQLInputValue[])).map((row) => ({ ...row })) };
            }
            const info = statement.run(...(params as SQLInputValue[]));
            return { results: [], meta: { changes: Number(info.changes) } };
        },
        async batch(statements) {
            db.exec('BEGIN');
            try {
                const out = [];
                for (const statement of statements) out.push(await driver.executeRaw(statement.sql, statement.params));
                db.exec('COMMIT');
                return out;
            } catch (error) {
                db.exec('ROLLBACK');
                throw error;
            }
        },
    };
    return driver;
}

/** A content hash standing in for R2's etag. */
const etagOf = (value: string) => {
    let hash = 5381;
    for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
    return hash.toString(16);
};

type Metadata = { httpMetadata?: HttpMetadata; customMetadata?: Record<string, string> };

function memoryBucket(): BucketLike & {
    objects: Map<string, string>;
    types: Map<string, string>;
    metadata: Map<string, Metadata>;
} {
    const objects = new Map<string, string>();
    const types = new Map<string, string>();
    /** What `put` was given; `types` is the content type alone, and has the last word. */
    const metadata = new Map<string, Metadata>();
    const http = (key: string): HttpMetadata | undefined => {
        const type = types.get(key);
        const given = metadata.get(key)?.httpMetadata;
        return type || given ? { ...given, ...(type ? { contentType: type } : {}) } : undefined;
    };
    return {
        objects,
        types,
        metadata,
        async put(key, value, options) {
            objects.set(
                key,
                typeof value === 'string'
                    ? value
                    : value instanceof ReadableStream
                      ? await new Response(value).text()
                      : new TextDecoder().decode(value as ArrayBuffer),
            );
            // A put replaces the metadata too, as R2 does
            metadata.set(key, { httpMetadata: options?.httpMetadata, customMetadata: options?.customMetadata });
            if (options?.httpMetadata?.contentType) types.set(key, options.httpMetadata.contentType);
            else types.delete(key);
        },
        async get(key) {
            const value = objects.get(key);
            if (value === undefined) return null;
            const httpMetadata = http(key);
            const customMetadata = metadata.get(key)?.customMetadata;
            return {
                text: async () => value,
                body: new Blob([value]).stream(),
                etag: etagOf(value),
                ...(httpMetadata ? { httpMetadata } : {}),
                ...(customMetadata ? { customMetadata } : {}),
            };
        },
        async list({ prefix = '', delimiter, include = [] } = {}) {
            const keys = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
            const prefixes = new Set<string>();
            const direct: Array<{ key: string; size: number; etag: string; uploaded: Date } & Metadata> = [];
            for (const key of keys) {
                const rest = key.slice(prefix.length);
                const at = delimiter ? rest.indexOf(delimiter) : -1;
                if (at >= 0) prefixes.add(prefix + rest.slice(0, at + 1));
                else {
                    const value = objects.get(key)!;
                    direct.push({
                        key,
                        size: value.length,
                        etag: etagOf(value),
                        uploaded: new Date(0),
                        // Metadata comes only when asked for, as from R2
                        ...(include.includes('httpMetadata') ? { httpMetadata: http(key) ?? {} } : {}),
                        ...(include.includes('customMetadata')
                            ? { customMetadata: metadata.get(key)?.customMetadata ?? {} }
                            : {}),
                    });
                }
            }
            return { objects: direct, delimitedPrefixes: [...prefixes], truncated: false };
        },
        async delete(keys) {
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
        },
    };
}

function seed(): DatabaseSync {
    const db = new DatabaseSync(':memory:');
    db.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            organization_id TEXT NOT NULL REFERENCES organizations(id),
            title TEXT NOT NULL,
            body BLOB,
            score REAL
        );
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
        CREATE TABLE _cf_KV (k TEXT);
        INSERT INTO organizations VALUES ('org-a', 'Acme'), ('org-b', 'Bolt');
        INSERT INTO posts (organization_id, title, body, score) VALUES
            ('org-a', 'one', X'0102', 1.5), ('org-a', 'two', NULL, NULL), ('org-b', 'three', X'FF', 0);
        INSERT INTO settings VALUES ('theme', 'dark');
    `);
    return db;
}

type Env = { bucket: BucketLike | null; db: DatabaseSync };
type MemoryBucket = ReturnType<typeof memoryBucket>;

function build(db = seed(), bucket: MemoryBucket | null = memoryBucket()) {
    let tick = 0;
    // Real time, not a fixed date: the health probe ages backups against Date.now().
    const base = Date.now();
    const vault = createVault<Env>({
        driver: (env) => sqliteDriver(env.db),
        bucket: (env) => env.bucket,
        appId: () => 'app',
        pageSize: 2, // small on purpose: every table with 3 rows exercises keyset paging
        now: () => new Date(base + tick++),
        id: (at) => `${at.toISOString().replace(/[-:.]/g, '')}-${tick}`,
    });
    return { vault, env: { bucket, db } as Env, bucket };
}

const rows = (db: DatabaseSync, sql: string) =>
    db
        .prepare(sql)
        .all()
        .map((row) => ({ ...row }));

describe('backup', () => {
    it('writes one NDJSON object per user table and a manifest last, skipping internal tables', async () => {
        const { vault, env, bucket } = build();
        const manifest = await vault.backup(env, { label: 'first' });

        expect(manifest.tables.map((table) => table.name)).toEqual(['organizations', 'posts', 'settings']);
        expect(manifest.tables.find((table) => table.name === 'posts')).toMatchObject({
            rows: 3,
            columns: ['id', 'organization_id', 'title', 'body', 'score'],
        });
        expect(manifest.schema.find((table) => table.name === 'settings')?.sql).toContain('WITHOUT ROWID');
        expect(manifest.label).toBe('first');

        const keys = [...bucket!.objects.keys()];
        expect(keys).toContain(`vault/app/${manifest.id}/posts.ndjson`);
        expect(keys).toContain(`vault/app/${manifest.id}/manifest.json`);
        expect(keys.some((key) => key.includes('_cf_KV'))).toBe(false);

        const lines = bucket!.objects
            .get(`vault/app/${manifest.id}/posts.ndjson`)!
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));
        expect(lines[0]).toEqual({
            id: 1,
            organization_id: 'org-a',
            title: 'one',
            body: { $blob: 'AQI=' },
            score: 1.5,
        });
        expect(lines[1].body).toBeNull();
        expect(lines).toHaveLength(3);
    });

    it('lists newest first, reads one manifest, and refuses to run without a bucket', async () => {
        const { vault, env } = build();
        const first = await vault.backup(env);
        const second = await vault.backup(env, { tables: ['posts'] });
        const listed = await vault.list(env);
        expect(listed.map((manifest) => manifest.id)).toEqual([second.id, first.id]);
        expect((await vault.list(env, 1)).map((m) => m.id)).toEqual([second.id]);
        expect((await vault.manifest(env, second.id))?.tables.map((t) => t.name)).toEqual(['posts']);
        expect(await vault.manifest(env, 'nope')).toBeNull();
        await expect(vault.manifest(env, '../escape')).rejects.toThrow(/Invalid backup id/);

        const { vault: dry, env: dryEnv } = build(seed(), null);
        await expect(dry.backup(dryEnv)).rejects.toMatchObject({ code: 'NO_BUCKET' });
        expect(defaultBackupId(new Date('2026-10-16T02:23:00.123Z'))).toMatch(/^20261016T022300Z-[0-9a-f]{4}$/);
    });
});

describe('restore', () => {
    it('puts every row back in one transaction, blobs included, with foreign keys enforced', async () => {
        const { vault, env } = build();
        const before = rows(env.db, 'SELECT * FROM posts ORDER BY id');
        const manifest = await vault.backup(env);

        env.db.exec(
            `DELETE FROM posts WHERE id = 1; UPDATE posts SET title = 'changed' WHERE id = 2; UPDATE organizations SET name = 'Renamed' WHERE id = 'org-a'; DELETE FROM settings;`,
        );
        const result = await vault.restore(env, manifest.id);

        expect(result.tables).toEqual([
            { name: 'organizations', rows: 2, skippedColumns: [] },
            { name: 'posts', rows: 3, skippedColumns: [] },
            { name: 'settings', rows: 1, skippedColumns: [] },
        ]);
        expect(rows(env.db, 'SELECT * FROM posts ORDER BY id')).toEqual(before);
        expect(rows(env.db, "SELECT name FROM organizations WHERE id = 'org-a'")).toEqual([{ name: 'Acme' }]);
        expect(rows(env.db, 'SELECT * FROM settings')).toEqual([{ key: 'theme', value: 'dark' }]);
        expect(env.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('survives schema drift: dropped columns are skipped, dropped tables left alone, and a table filter honoured', async () => {
        const { vault, env } = build();
        const manifest = await vault.backup(env);
        env.db.exec('ALTER TABLE posts DROP COLUMN score; DROP TABLE settings; DELETE FROM posts;');

        const result = await vault.restore(env, manifest.id, { tables: ['posts', 'settings'] });
        expect(result.tables).toEqual([{ name: 'posts', rows: 3, skippedColumns: ['score'] }]);
        expect(result.skippedTables).toEqual(['settings']);
        expect(rows(env.db, 'SELECT title FROM posts ORDER BY id').map((r) => r.title)).toEqual([
            'one',
            'two',
            'three',
        ]);

        await expect(vault.restore(env, 'missing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('with truncate off, rows are upserted and extra live rows survive', async () => {
        const { vault, env } = build();
        const manifest = await vault.backup(env);
        env.db.exec(
            "UPDATE posts SET title = 'edited' WHERE id = 1; INSERT INTO posts (organization_id, title) VALUES ('org-b', 'new')",
        );
        await vault.restore(env, manifest.id, { tables: ['posts'], truncate: false });
        expect(rows(env.db, 'SELECT title FROM posts ORDER BY id').map((r) => r.title)).toEqual([
            'one',
            'two',
            'three',
            'new',
        ]);
    });
});

describe('restore, where deleting a parent deletes its children', () => {
    // The name matters: `members` is restored before `organizations`, as `user_roles` is before `users`
    function withMembers() {
        const built = build();
        built.env.db.exec(`
            CREATE TABLE members (
                id TEXT PRIMARY KEY,
                organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
                role TEXT
            );
            INSERT INTO members VALUES ('m1', 'org-a', 'owner'), ('m2', 'org-b', 'owner');
        `);
        return built;
    }

    it('brings the children back too', async () => {
        const { vault, env } = withMembers();
        const manifest = await vault.backup(env);
        const result = await vault.restore(env, manifest.id);
        expect(result.tables.find((table) => table.name === 'members')?.rows).toBe(2);
        expect(rows(env.db, 'SELECT id FROM members ORDER BY id').map((row) => row.id)).toEqual(['m1', 'm2']);
    });

    it('with truncate off, deletes nothing: a row that exists is changed in place', async () => {
        const { vault, env } = withMembers();
        const manifest = await vault.backup(env);
        env.db.exec("INSERT INTO members VALUES ('m3', 'org-a', 'member'); UPDATE organizations SET name = 'Other'");
        await vault.restore(env, manifest.id, { truncate: false });
        expect(rows(env.db, 'SELECT id FROM members ORDER BY id').map((row) => row.id)).toEqual(['m1', 'm2', 'm3']);
        expect(rows(env.db, 'SELECT name FROM organizations ORDER BY id').map((row) => row.name)).toEqual([
            'Acme',
            'Bolt',
        ]);
        expect(rows(env.db, 'SELECT * FROM settings')).toEqual([{ key: 'theme', value: 'dark' }]);
    });
});

describe('export and prune', () => {
    it('streams one tenant as {table,row} lines from every table that has the column', async () => {
        const { vault, env } = build();
        const text = await new Response(vault.export(env, { column: 'organization_id', value: 'org-a' })).text();
        const lines = text
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));
        expect(lines).toHaveLength(2);
        expect(lines.every((line) => line.table === 'posts' && line.row.organization_id === 'org-a')).toBe(true);
        expect(lines[0].row.body).toEqual({ $blob: 'AQI=' });
        expect(() => vault.export(env, { column: 'organization_id; DROP TABLE posts', value: 'x' })).toThrow(
            /unsafe identifier/,
        );
    });

    it('prunes old backups but never the newest, and removes every object of a pruned backup', async () => {
        const { vault, env, bucket } = build();
        const old = await vault.backup(env);
        const newer = await vault.backup(env);
        // Date the first backup back a year; the second stays fresh.
        const key = `vault/app/${old.id}/manifest.json`;
        bucket!.objects.set(key, JSON.stringify({ ...old, createdAt: '2025-01-01T00:00:00.000Z' }));

        expect(await vault.prune(env, 30)).toEqual([old.id]);
        expect([...bucket!.objects.keys()].some((k) => k.includes(old.id))).toBe(false);
        expect(await vault.manifest(env, newer.id)).not.toBeNull();

        // Only one left, however old: kept.
        bucket!.objects.set(
            `vault/app/${newer.id}/manifest.json`,
            JSON.stringify({ ...newer, createdAt: '2020-01-01T00:00:00.000Z' }),
        );
        expect(await vault.prune(env, 1)).toEqual([]);
        expect(await vault.remove(env, 'never-existed')).toBe(false);
    });
});

describe('object snapshots', () => {
    function withObjects() {
        const bucket = memoryBucket();
        bucket.objects.set('uploads/a.txt', 'alpha');
        bucket.types.set('uploads/a.txt', 'text/plain');
        bucket.objects.set('uploads/b.txt', 'beta');
        bucket.objects.set('og/card.png', 'cached');
        let tick = 0;
        const base = Date.now();
        const vault = createVault<Env>({
            driver: (env) => sqliteDriver(env.db),
            bucket: (env) => env.bucket,
            appId: () => 'app',
            now: () => new Date(base + tick++),
            id: (at) => `${at.toISOString().replace(/[-:.]/g, '')}-${tick}`,
            objects: { exclude: ['og/'] },
        });
        return { vault, env: { bucket, db: seed() } as Env, bucket };
    }

    it('lists the objects beside the tables and copies each etag once, never its own prefix or an excluded one', async () => {
        const { vault, env, bucket } = withObjects();
        const first = await vault.backup(env);
        expect(first.objects?.files).toMatchObject({
            key: `vault/app/${first.id}/objects.files.ndjson`,
            count: 2,
            copied: 2,
        });
        const entries = bucket.objects
            .get(first.objects!.files!.key)!
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));
        expect(entries.map((entry) => [entry.key, entry.contentType])).toEqual([
            ['uploads/a.txt', 'text/plain'],
            ['uploads/b.txt', null],
        ]);
        const store = [...bucket.objects.keys()].filter((key) => key.startsWith('vault/app/_objects/'));
        expect(store).toHaveLength(2);
        expect(bucket.types.get(store.find((key) => bucket.objects.get(key) === 'alpha')!)).toBe('text/plain');

        // The same bucket again: nothing new to copy. A changed object: one copy.
        expect((await vault.backup(env)).objects?.files).toMatchObject({ count: 2, copied: 0 });
        bucket.objects.set('uploads/b.txt', 'beta 2');
        expect((await vault.backup(env)).objects?.files).toMatchObject({ count: 2, copied: 1 });
        expect((await vault.backup(env, { objects: false })).objects).toBeUndefined();
        expect((await vault.list(env))[0]!.objects).toBeUndefined();
    });

    it('restores the listed objects, skipping the ones that still match, and reports the missing', async () => {
        const { vault, env, bucket } = withObjects();
        const backup = await vault.backup(env);
        bucket.objects.set('uploads/a.txt', 'changed');
        bucket.objects.delete('uploads/b.txt');
        const restored = await vault.restore(env, backup.id);
        expect(restored.objects).toEqual({ files: { restored: 2, skipped: 0, missing: [] } });
        expect(bucket.objects.get('uploads/a.txt')).toBe('alpha');
        expect(bucket.types.get('uploads/a.txt')).toBe('text/plain');
        expect(bucket.objects.get('uploads/b.txt')).toBe('beta');
        expect((await vault.restore(env, backup.id)).objects?.files).toEqual({ restored: 0, skipped: 2, missing: [] });

        for (const key of [...bucket.objects.keys()])
            if (key.startsWith('vault/app/_objects/')) bucket.objects.delete(key);
        bucket.objects.delete('uploads/a.txt');
        expect((await vault.restore(env, backup.id)).objects?.files).toEqual({
            restored: 0,
            skipped: 1,
            missing: ['uploads/a.txt'],
        });
        expect((await vault.restore(env, backup.id, { objects: false })).objects).toBeUndefined();
    });

    it('keeps backups in their own bucket and snapshots every named source bucket', async () => {
        const vaultBucket = memoryBucket();
        const publicFiles = memoryBucket();
        const privateFiles = memoryBucket();
        publicFiles.objects.set('app/media/a.png', 'public bytes');
        privateFiles.objects.set('app/attachment/b.pdf', 'private bytes');
        privateFiles.objects.set('blackbox/run.json', 'artifact');
        const vault = createVault<Env>({
            driver: (env) => sqliteDriver(env.db),
            bucket: () => vaultBucket,
            appId: () => 'app',
            objects: { buckets: { public: () => publicFiles, private: () => privateFiles, unbound: () => null } },
        });
        const env = { bucket: vaultBucket, db: seed() } as Env;
        const backup = await vault.backup(env);

        expect(Object.keys(backup.objects!)).toEqual(['public', 'private']);
        expect(backup.objects!.private).toMatchObject({ count: 2, copied: 2 });
        // Nothing of the backup lands in a source bucket.
        expect([...publicFiles.objects.keys()]).toEqual(['app/media/a.png']);
        expect([...privateFiles.objects.keys()].some((key) => key.startsWith('vault/'))).toBe(false);
        expect([...vaultBucket.objects.keys()]).toContain(`vault/app/${backup.id}/objects.private.ndjson`);

        // Each source gets its own objects back.
        privateFiles.objects.delete('app/attachment/b.pdf');
        publicFiles.objects.delete('app/media/a.png');
        const restored = await vault.restore(env, backup.id);
        expect(restored.objects?.public).toEqual({ restored: 1, skipped: 0, missing: [] });
        expect(restored.objects?.private).toEqual({ restored: 1, skipped: 1, missing: [] });
        expect(privateFiles.objects.get('app/attachment/b.pdf')).toBe('private bytes');
        expect(publicFiles.objects.has('app/attachment/b.pdf')).toBe(false);
    });

    describe('files with the same bytes', () => {
        const A = {
            httpMetadata: { contentType: 'text/plain', cacheControl: 'no-store', cacheExpiry: new Date(86_400_000) },
            customMetadata: { owner: 'ann' },
        };
        const B = {
            httpMetadata: { contentType: 'text/csv', contentDisposition: 'attachment; filename="b.csv"' },
            customMetadata: { owner: 'bob' },
        };
        async function twins() {
            const { vault, env, bucket } = withObjects();
            await bucket.put('twins/a.txt', 'same', A);
            await bucket.put('twins/b.csv', 'same', B);
            await bucket.put('twins/c', 'same');
            const read = async (key: string) => {
                const { httpMetadata, customMetadata } = (await bucket.get(key))!;
                return { httpMetadata, customMetadata };
            };
            return { vault, env, bucket, read };
        }

        it('are stored once and restored each with its own metadata', async () => {
            const { vault, env, bucket, read } = await twins();
            const backup = await vault.backup(env);
            expect(backup.objects?.files).toMatchObject({ count: 5, copied: 3 });

            await bucket.delete(['twins/a.txt', 'twins/b.csv', 'twins/c']);
            expect((await vault.restore(env, backup.id)).objects?.files).toMatchObject({ restored: 3, missing: [] });
            expect(await read('twins/a.txt')).toEqual(A);
            expect(await read('twins/b.csv')).toEqual(B);
            expect((await read('twins/c')).httpMetadata?.contentType).toBeUndefined();
            expect((await read('twins/c')).customMetadata ?? {}).toEqual({});
            expect(bucket.objects.get('twins/c')).toBe('same');
        });

        it('get their metadata back when only that has changed, and are left alone when nothing has', async () => {
            const { vault, env, bucket, read } = await twins();
            const backup = await vault.backup(env);
            await bucket.put('twins/b.csv', 'same', A);
            expect((await vault.restore(env, backup.id)).objects?.files).toMatchObject({ restored: 1, skipped: 4 });
            expect(await read('twins/b.csv')).toEqual(B);
            expect((await vault.restore(env, backup.id)).objects?.files).toMatchObject({ restored: 0, skipped: 5 });
        });

        it('come back from a backup whose listing has the content type only', async () => {
            const { vault, env, bucket, read } = await twins();
            const backup = await vault.backup(env);
            const listing = backup.objects!.files!.key;
            const old = bucket.objects
                .get(listing)!
                .trim()
                .split('\n')
                .map((line) => {
                    const { key, etag, size, uploaded, contentType } = JSON.parse(line);
                    return JSON.stringify({ key, etag, size, uploaded, contentType });
                });
            bucket.objects.set(listing, `${old.join('\n')}\n`);
            await bucket.delete(['twins/a.txt', 'twins/b.csv', 'twins/c']);

            expect((await vault.restore(env, backup.id)).objects?.files).toMatchObject({ restored: 3, skipped: 2 });
            expect(await read('twins/a.txt')).toEqual(A);
            expect((await read('twins/b.csv')).httpMetadata?.contentType).toBe('text/csv');
            expect((await read('twins/c')).httpMetadata?.contentType).toBeUndefined();
        });
    });

    it('prunes the bytes no remaining backup names', async () => {
        const { vault, env, bucket } = withObjects();
        const old = await vault.backup(env);
        bucket.objects.set('uploads/a.txt', 'alpha 2');
        const newer = await vault.backup(env);
        bucket.objects.set(
            `vault/app/${old.id}/manifest.json`,
            JSON.stringify({ ...old, createdAt: '2025-01-01T00:00:00.000Z' }),
        );
        const before = [...bucket.objects.keys()].filter((key) => key.startsWith('vault/app/_objects/'));
        expect(before).toHaveLength(3);

        expect(await vault.prune(env, 30)).toEqual([old.id]);
        const after = [...bucket.objects.keys()].filter((key) => key.startsWith('vault/app/_objects/'));
        expect(after).toHaveLength(2);
        expect(after.map((key) => bucket.objects.get(key)).sort()).toEqual(['alpha 2', 'beta']);
        expect((await vault.restore(env, newer.id)).objects?.files).toEqual({ restored: 0, skipped: 2, missing: [] });
    });
});

describe('a backup taken while the app writes', () => {
    function library(reference: string) {
        const db = new DatabaseSync(':memory:');
        db.exec(`
            PRAGMA foreign_keys = ON;
            CREATE TABLE authors (id TEXT PRIMARY KEY, name TEXT);
            CREATE TABLE books (id TEXT PRIMARY KEY, author_id TEXT ${reference}, title TEXT);
            CREATE TABLE chapters (id TEXT PRIMARY KEY, book_id TEXT ${reference && 'REFERENCES books(id)'});
            INSERT INTO authors VALUES ('a1', 'Ann');
            INSERT INTO books VALUES ('b1', 'a1', 'One');
            INSERT INTO chapters VALUES ('c1', 'b1');
        `);
        const { vault, env, bucket } = build(db);
        /** Run `sql` once `table` has been read, before the next one is. */
        const after = (table: string, sql: string) => {
            const put = bucket!.put;
            bucket!.put = async (key, value, options) => {
                await put(key, value, options);
                if (key.endsWith(`/${table}.ndjson`)) {
                    bucket!.put = put;
                    db.exec(sql);
                }
            };
        };
        const ids = (table: string) => rows(db, `SELECT id FROM ${table} ORDER BY id`).map((row) => row.id);
        return { vault, env, bucket: bucket!, db, after, ids };
    }
    const WITH_KEY = 'REFERENCES authors(id)';

    it.each([
        ['with foreign keys', WITH_KEY],
        ['without', ''],
    ])('holds the parent of every row added meanwhile, %s', async (_name, reference) => {
        const { vault, env, after, ids } = library(reference);
        after('authors', "INSERT INTO authors VALUES ('a2', 'Bob'); INSERT INTO books VALUES ('b2', 'a2', 'Two')");
        const manifest = await vault.backup(env);
        expect(manifest.tables.map((table) => [table.name, table.rows])).toEqual([
            ['authors', 2],
            ['books', 2],
            ['chapters', 1],
        ]);

        env.db.exec('DELETE FROM chapters; DELETE FROM books; DELETE FROM authors');
        expect((await vault.restore(env, manifest.id)).withoutParent).toEqual([]);
        expect(ids('authors')).toEqual(['a1', 'a2']);
        expect(ids('books')).toEqual(['b1', 'b2']);
    });

    it('holds a row that was replaced meanwhile once, as it is now, and one in a table without rowids', async () => {
        const { vault, env, bucket, db, after } = library('');
        db.exec("CREATE TABLE zones (id TEXT PRIMARY KEY) WITHOUT ROWID; INSERT INTO zones VALUES ('z1')");
        after('zones', "INSERT OR REPLACE INTO authors VALUES ('a1', 'Anna'); INSERT INTO zones VALUES ('z2')");
        const manifest = await vault.backup(env);
        const text = (table: string) => bucket.objects.get(`vault/app/${manifest.id}/${table}.ndjson`);
        expect(text('authors')).toBe('{"id":"a1","name":"Anna"}\n');
        expect(text('zones')).toBe('{"id":"z1"}\n{"id":"z2"}\n');
        const authors = manifest.tables.find((table) => table.name === 'authors')!;
        expect(authors).toMatchObject({ rows: 1, bytes: text('authors')!.length });
    });

    it('finds added rows with a driver that cannot batch as well', async () => {
        const { env, bucket, after } = library('');
        const vault = createVault<Env>({
            driver: (e) => ({ executeRaw: sqliteDriver(e.db).executeRaw }),
            bucket: () => bucket,
            appId: () => 'app',
        });
        after('authors', "INSERT INTO authors VALUES ('a2', 'Bob'); INSERT INTO books VALUES ('b2', 'a2', 'Two')");
        expect((await vault.backup(env)).tables.map((table) => table.rows)).toEqual([2, 2, 1]);
    });

    it('restores the rest when a parent was deleted meanwhile, and says which rows it left out', async () => {
        const { vault, env, db, after, ids } = library(WITH_KEY);
        db.exec(`
            CREATE TABLE writers (id TEXT PRIMARY KEY);
            CREATE TABLE poems (id TEXT PRIMARY KEY, writer_id TEXT REFERENCES writers(id));
            CREATE TABLE lines (id TEXT PRIMARY KEY, poem_id TEXT REFERENCES poems(id));
            INSERT INTO writers VALUES ('w1'), ('w2');
            INSERT INTO poems VALUES ('p1', 'w1'), ('p2', 'w2'), ('p3', NULL);
            INSERT INTO lines VALUES ('l1', 'p1'), ('l2', 'p2'), ('l3', 'p3');
        `);
        // `poems` and `lines` are read before `writers`
        after(
            'poems',
            "DELETE FROM lines WHERE id = 'l2'; DELETE FROM poems WHERE id = 'p2'; DELETE FROM writers WHERE id = 'w2'",
        );
        const manifest = await vault.backup(env);
        db.exec('DELETE FROM books WHERE 0; DELETE FROM lines; DELETE FROM poems; DELETE FROM writers');

        const result = await vault.restore(env, manifest.id);
        expect(result.withoutParent).toEqual([
            { table: 'poems', parent: 'writers', rows: [{ id: 'p2' }] },
            { table: 'lines', parent: 'poems', rows: [{ id: 'l2' }] },
        ]);
        expect(result.tables.find((table) => table.name === 'poems')?.rows).toBe(2);
        expect(ids('poems')).toEqual(['p1', 'p3']);
        expect(ids('lines')).toEqual(['l1', 'l3']);
        expect(ids('books')).toEqual(['b1']);
    });

    it('keeps a row with an empty link where the key says ON DELETE SET NULL and the column may be empty', async () => {
        const { vault, env, db, after } = library('');
        db.exec(`
            CREATE TABLE people (id TEXT PRIMARY KEY);
            CREATE TABLE teams (id TEXT PRIMARY KEY);
            CREATE TABLE log (
                id TEXT PRIMARY KEY,
                person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
                team_id TEXT REFERENCES teams(id)
            );
            CREATE TABLE badges (id TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE SET NULL);
            INSERT INTO people VALUES ('p1'), ('p2');
            INSERT INTO teams VALUES ('t1'), ('t2');
            INSERT INTO log VALUES ('l1', 'p1', 't1'), ('l2', 'p2', 't1'), ('l3', 'p2', 't2');
            INSERT INTO badges VALUES ('b1', 'p1'), ('b2', 'p2');
        `);
        // `badges` and `log` are read before `people` and `teams`
        after(
            'log',
            "DELETE FROM badges WHERE id = 'b2'; DELETE FROM log WHERE id = 'l3'; DELETE FROM people WHERE id = 'p2'; DELETE FROM teams WHERE id = 't2'",
        );
        const manifest = await vault.backup(env);
        const result = await vault.restore(env, manifest.id);

        expect(result.keptWithoutParent).toEqual([
            { table: 'log', parent: 'people', columns: ['person_id'], rows: [{ id: 'l2' }] },
        ]);
        // `l3` has lost its team as well, and nothing says it may stay without one
        expect(result.withoutParent).toEqual([
            { table: 'badges', parent: 'people', rows: [{ id: 'b2' }] },
            { table: 'log', parent: 'teams', rows: [{ id: 'l3' }] },
        ]);
        expect(result.tables.find((table) => table.name === 'log')?.rows).toBe(2);
        expect(rows(db, 'SELECT * FROM log ORDER BY id')).toEqual([
            { id: 'l1', person_id: 'p1', team_id: 't1' },
            { id: 'l2', person_id: null, team_id: 't1' },
        ]);
        expect(rows(db, 'SELECT id FROM badges')).toEqual([{ id: 'b1' }]);
    });

    it.each([true, false])(
        'knows a parent that the key spells with other capitals (truncate: %s)',
        async (truncate) => {
            const make = () => {
                const db = new DatabaseSync(':memory:');
                db.exec(`
                PRAGMA foreign_keys = ON;
                CREATE TABLE Writers (Id TEXT PRIMARY KEY);
                CREATE TABLE poems (id TEXT PRIMARY KEY, writer TEXT NOT NULL REFERENCES writers(ID));
            `);
                return db;
            };
            const { vault, env, bucket } = build(make());
            env.db.exec("INSERT INTO Writers VALUES ('w1'); INSERT INTO poems VALUES ('p1', 'w1')");
            const { id } = await vault.backup(env);
            // Into an empty database: the parent is in the backup, so the row belongs there
            const empty = make();
            expect((await vault.restore({ bucket, db: empty }, id, { truncate })).withoutParent).toEqual([]);
            expect(rows(empty, 'SELECT * FROM poems')).toEqual([{ id: 'p1', writer: 'w1' }]);

            // A parent that only the emptied table had is still noticed
            env.db.exec("INSERT INTO Writers VALUES ('w2'); INSERT INTO poems VALUES ('p2', 'w2')");
            const later = await vault.backup(env);
            const key = `vault/app/${later.id}/Writers.ndjson`;
            bucket!.objects.set(
                key,
                bucket!.objects
                    .get(key)!
                    .split('\n')
                    .filter((line) => !line.includes('w2'))
                    .join('\n'),
            );
            const result = await vault.restore(env, later.id, { truncate: true });
            expect(result.withoutParent).toEqual([{ table: 'poems', parent: 'Writers', rows: [{ id: 'p2' }] }]);
        },
    );

    it('looks for the parent in the database when the backup does not bring it', async () => {
        const { vault, env, db, ids } = library(WITH_KEY);
        db.exec("INSERT INTO books VALUES ('b2', 'a1', 'Two')");
        const manifest = await vault.backup(env);
        db.exec(`
            DELETE FROM chapters; DELETE FROM books; DELETE FROM authors;
            INSERT INTO authors VALUES ('a1', 'Ann, live');
        `);
        expect((await vault.restore(env, manifest.id, { tables: ['books'] })).withoutParent).toEqual([]);
        expect(ids('books')).toEqual(['b1', 'b2']);

        db.exec('DELETE FROM books; DELETE FROM authors');
        const result = await vault.restore(env, manifest.id, { tables: ['books'], truncate: false });
        expect(result.withoutParent).toEqual([
            { table: 'books', parent: 'authors', rows: [{ id: 'b1' }, { id: 'b2' }] },
        ]);
        expect(ids('books')).toEqual([]);
    });
});

describe('pruning around a backup that has no manifest yet', () => {
    const HOUR = 3_600_000;
    const DAY = 24 * HOUR;
    function setup() {
        const bucket = memoryBucket();
        bucket.objects.set('uploads/a.txt', 'alpha');
        let clock = Date.now();
        const vault = createVault<Env>({
            driver: (env) => sqliteDriver(env.db),
            bucket: (env) => env.bucket,
            appId: () => 'app',
            now: () => new Date(clock++),
            id: (at) => at.toISOString().replace(/[-:.]/g, ''),
            objects: {},
        });
        const env = { bucket, db: seed() } as Env;
        /** Run `act` when the next backup writes the file that `file` ends. */
        const during = (file: string, act: () => Promise<unknown>) => {
            const put = bucket.put;
            bucket.put = async (key, value, options) => {
                if (key.endsWith(file)) {
                    bucket.put = put;
                    await act();
                }
                return put(key, value, options);
            };
        };
        const stored = () =>
            [...bucket.objects]
                .filter(([key]) => key.startsWith('vault/app/_objects/'))
                .map(([, value]) => value)
                .sort();
        return { vault, env, bucket, during, stored, later: (ms: number) => (clock += ms) };
    }

    it('keeps the files that backup has just stored', async () => {
        const { vault, env, bucket, during, later } = setup();
        const old = await vault.backup(env);
        await vault.backup(env);
        later(40 * DAY);
        bucket.objects.set('uploads/new.txt', 'new');
        let removed: string[] = [];
        during('manifest.json', async () => (removed = await vault.prune(env, 30)));
        const running = await vault.backup(env);
        expect(removed).toEqual([old.id]);

        bucket.objects.delete('uploads/new.txt');
        expect((await vault.restore(env, running.id)).objects?.files).toMatchObject({ restored: 1, missing: [] });
        expect(bucket.objects.get('uploads/new.txt')).toBe('new');
    });

    it('keeps an older stored file that only the running backup still needs', async () => {
        const { vault, env, bucket, during, later } = setup();
        bucket.objects.set('uploads/back.txt', 'back again');
        const old = await vault.backup(env);
        bucket.objects.delete('uploads/back.txt');
        await vault.backup(env); // does not name it
        later(40 * DAY);
        bucket.objects.set('uploads/back.txt', 'back again');
        during('manifest.json', () => vault.prune(env, 30));
        const running = await vault.backup(env);
        expect(running.objects?.files?.copied).toBe(0);
        expect(await vault.manifest(env, old.id)).toBeNull();

        bucket.objects.delete('uploads/back.txt');
        expect((await vault.restore(env, running.id)).objects?.files).toMatchObject({ restored: 1, missing: [] });
    });

    it('stops when a backup starts while it is choosing what to delete', async () => {
        const { vault, env, bucket, stored } = setup();
        const gone = await vault.backup(env);
        bucket.objects.set('uploads/a.txt', 'alpha 2');
        await vault.backup(env);
        await vault.remove(env, gone.id);
        const list = bucket.list;
        let folders = 0;
        bucket.list = async (options) => {
            // Between its first look at the folders and the one before it deletes
            if (options?.delimiter && ++folders === 2) {
                await bucket.put('vault/app/99990101/started.json', JSON.stringify({ startedAt: new Date() }));
            }
            return list(options);
        };
        await vault.prune(env, 30);
        expect(folders).toBe(2);
        expect(stored()).toEqual(['alpha', 'alpha 2']);
    });

    it('cleans up after a backup that died, a day later', async () => {
        const { vault, env, bucket, during, stored, later } = setup();
        const good = await vault.backup(env);
        bucket.objects.set('uploads/big.txt', 'never listed');
        during('manifest.json', () => Promise.reject(new Error('the Worker was stopped')));
        await expect(vault.backup(env)).rejects.toThrow('the Worker was stopped');
        bucket.objects.delete('uploads/big.txt');
        const folders = async () =>
            (await bucket.list({ prefix: 'vault/app/', delimiter: '/' })).delimitedPrefixes.map((dir) => dir.slice(10));

        later(23 * HOUR);
        expect(await vault.prune(env, 30)).toEqual([]);
        expect(await folders()).toHaveLength(3);
        expect(stored()).toEqual(['alpha', 'never listed']);

        later(2 * HOUR);
        expect(await vault.prune(env, 30)).toEqual([]);
        expect(await folders()).toEqual([`${good.id}/`, '_objects/']);
        expect(stored()).toEqual(['alpha']);
    });

    it('leaves a folder alone that is not a backup', async () => {
        const { vault, env, bucket, later } = setup();
        await vault.backup(env);
        bucket.objects.set('vault/app/notes/readme.txt', 'mine');
        later(40 * DAY);
        await vault.backup(env);
        await vault.prune(env, 30);
        expect(bucket.objects.get('vault/app/notes/readme.txt')).toBe('mine');
    });
});

describe('the list of backups', () => {
    it('gives the newest finished ones, whatever other folders there are, and reads no more than it must', async () => {
        const bucket = memoryBucket();
        bucket.objects.set('uploads/a.txt', 'alpha');
        let tick = 0;
        const base = Date.now();
        const vault = createVault<Env>({
            driver: (env) => sqliteDriver(env.db),
            bucket: (env) => env.bucket,
            appId: () => 'app',
            now: () => new Date(base + tick++),
            id: (at) => at.toISOString().replace(/[-:.]/g, ''),
            objects: {},
        });
        const env = { bucket, db: seed() } as Env;
        const ids: string[] = [];
        for (let i = 0; i < 5; i++) ids.unshift((await vault.backup(env)).id);
        // A newer one that stopped before its manifest
        bucket.objects.set('vault/app/99990101T000000000Z/posts.ndjson', '');

        const get = vi.spyOn(bucket, 'get');
        expect((await vault.list(env, 1)).map((manifest) => manifest.id)).toEqual(ids.slice(0, 1));
        expect(get).toHaveBeenCalledTimes(2); // the unfinished one, then the newest
        expect((await vault.list(env, 3)).map((manifest) => manifest.id)).toEqual(ids.slice(0, 3));
        expect((await vault.list(env)).map((manifest) => manifest.id)).toEqual(ids);

        const { health } = createVaultPackage<Env>({ vault, resolveCaller: () => null });
        expect(await health!(env)).toMatchObject({ name: 'vault:latest-backup', ok: true });
    });
});

describe('d1Driver', () => {
    it('binds parameters and batches prepared statements', async () => {
        const calls: string[] = [];
        const statement = (sql: string) => ({
            bind: (...values: unknown[]) => (calls.push(`bind ${sql} ${JSON.stringify(values)}`), statement(sql)),
            all: async () => (calls.push(`all ${sql}`), { results: [{ ok: 1 }], meta: { changes: 1 } }),
        });
        const d1 = {
            prepare: (sql: string) => (calls.push(`prepare ${sql}`), statement(sql)),
            batch: async (stmts: unknown[]) => stmts.map(() => ({ results: [] })),
        };
        const driver = d1Driver(d1);
        expect(await driver.executeRaw('SELECT ?', [1])).toEqual({ results: [{ ok: 1 }], meta: { changes: 1 } });
        expect(await driver.batch([{ sql: 'A' }, { sql: 'B', params: [2] }])).toHaveLength(2);
        expect(calls).toEqual([
            'prepare SELECT ?',
            'bind SELECT ? [1]',
            'all SELECT ?',
            'prepare A',
            'prepare B',
            'bind B [2]',
        ]);
    });
});

describe('routes and package', () => {
    type RouteEnv = Env & {
        who?: { userId: string; organizationId: string | null; platformAdmin?: boolean; canManage?: boolean } | null;
    };

    function mount(
        limits: { maxManualBackups?: number; minBackupIntervalMinutes?: number; exportTables?: ExportTables } = {},
    ) {
        const { vault, env } = build();
        const pkg = createVaultPackage<RouteEnv>({
            vault: vault as never,
            resolveCaller: (_request, e) =>
                e.who === undefined
                    ? { userId: 'u1', organizationId: 'org-a', appId: 'app', platformAdmin: true, canManage: true }
                    : e.who && { appId: 'app', ...e.who },
            retentionDays: 7,
            ...limits,
        });
        const router = new Router<RouteEnv>();
        mountPackages(router, { packages: createPackageRegistry<RouteEnv>({ packages: [pkg] }) });
        const call = (path: string, init: RequestInit = {}, e: Partial<RouteEnv> = {}) =>
            router.handle(new Request(`https://app.test/api/vault${path}`, init), { ...env, ...e } as RouteEnv);
        return { router, env: env as RouteEnv, pkg, vault, call };
    }
    const post = (body: unknown): RequestInit => ({
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
    });

    it('is a free package, mounted by the kernel like any other', () => {
        const { pkg } = mount();
        expect(pkg.premium).toBeUndefined();
        expect(pkg.nav?.[0].href).toBe('/admin/infrastructure/vault');
    });

    it('backs up, lists, restores with confirmation, and deletes, for platform admins only', async () => {
        const { call, env } = mount();
        expect((await call('/backups', {}, { who: null }))?.status).toBe(401);
        expect((await call('/backups', {}, { who: { userId: 'u2', organizationId: 'org-a' } }))?.status).toBe(403);

        const created = await call('/backups', post({ label: 'manual' }));
        expect(created?.status).toBe(201);
        const { data: manifest } = (await created!.json()) as { data: { id: string; label: string } };
        expect(manifest.label).toBe('manual');
        expect(((await (await call('/backups'))!.json()) as { data: unknown[] }).data).toHaveLength(1);
        expect((await call(`/backups/${manifest.id}`))?.status).toBe(200);

        env.db.exec('DELETE FROM posts');
        const unconfirmed = await call(`/backups/${manifest.id}/restore`, { method: 'POST', body: '{}' });
        expect(unconfirmed?.status).toBe(400);
        const restored = await call(`/backups/${manifest.id}/restore`, post({ confirm: manifest.id }));
        expect(restored?.status).toBe(200);
        expect(rows(env.db, 'SELECT count(*) AS n FROM posts')).toEqual([{ n: 3 }]);

        expect((await call(`/backups/${manifest.id}`, { method: 'DELETE' }))?.status).toBe(200);
        expect((await call(`/backups/${manifest.id}`))?.status).toBe(404);
        expect((await call('/backups', {}, { bucket: null }))?.status).toBe(503);
    });

    it('refuses the name of the file store as a backup id, and deletes nothing', async () => {
        const { call, env } = mount();
        const bucket = env.bucket as MemoryBucket;
        const files = () => [...bucket.objects.keys()].filter((key) => key.startsWith('vault/app/_objects/'));
        await bucket.put('vault/app/_objects/abc', 'a file');
        await bucket.put('vault/app/_objects/def', 'another');

        for (const id of ['_objects', '%5Fobjects']) {
            expect((await call(`/backups/${id}`, { method: 'DELETE' }))?.status).toBe(400);
            expect(files()).toHaveLength(2);
            expect((await call(`/backups/${id}`))?.status).toBe(400);
            expect((await call(`/backups/${id}/restore`, post({ confirm: '_objects' })))?.status).toBe(400);
        }

        const named = (id: string) =>
            createVault<Env>({
                driver: (e) => sqliteDriver(e.db),
                bucket: () => bucket,
                appId: () => 'app',
                id: () => id,
            });
        const keys = bucket.objects.size;
        await expect(named('_objects').backup(env)).rejects.toMatchObject({ code: 'VALIDATION' });
        expect(bucket.objects.size).toBe(keys);
        // Only that name: an id that looks like it may be in use
        for (const id of ['_objects2', 'objects', '_nightly.1']) {
            expect((await named(id).backup(env)).id).toBe(id);
            expect(await named(id).remove(env, id)).toBe(true);
        }
        expect(files()).toHaveLength(2);
    });

    it('caps manual backups and spaces them out, leaving scheduled ones uncounted', async () => {
        const { call } = mount({ maxManualBackups: 2 });
        expect((await call('/backups', post({})))?.status).toBe(201);
        const tooSoon = await call('/backups', post({}));
        expect(tooSoon?.status).toBe(429);
        expect(Number(tooSoon?.headers.get('Retry-After'))).toBeGreaterThan(0);

        const unspaced = mount({ maxManualBackups: 2, minBackupIntervalMinutes: 0 });
        expect((await unspaced.call('/backups', post({})))?.status).toBe(201);
        await unspaced.vault.backup(unspaced.env, { trigger: 'scheduled' });
        expect((await unspaced.call('/backups', post({})))?.status).toBe(201);
        const full = await unspaced.call('/backups', post({}));
        expect(full?.status).toBe(409);
        expect(await full!.json()).toMatchObject({ code: 'BACKUP_LIMIT' });
    });

    it('refuses a limit that is not a whole number', () => {
        expect(() => mount({ maxManualBackups: Number.NaN })).toThrow(/maxManualBackups/);
        expect(() => mount({ minBackupIntervalMinutes: -5 })).toThrow(/minBackupIntervalMinutes/);
    });

    it('exports a tenant for the operator and a person their own rows', async () => {
        const { call } = mount({ exportTables: { posts: { columns: ['id', 'organization_id', 'title'] } } });

        const admin = await call('/export?organizationId=org-b');
        expect(admin?.status).toBe(200);
        expect(admin?.headers.get('content-disposition')).toContain('organization-org-b.ndjson');
        expect((await admin!.text()).trim().split('\n')).toHaveLength(1);
        expect((await call('/export'))?.status).toBe(400);
        expect(
            (await call('/export?organizationId=org-b', {}, { who: { userId: 'u5', organizationId: 'org-b' } }))
                ?.status,
        ).toBe(403);

        const manager = await call(
            '/export/me',
            {},
            { who: { userId: 'u3', organizationId: 'org-a', canManage: true } },
        );
        expect(manager?.status).toBe(200);
        expect((await manager!.text()).trim().split('\n')).toHaveLength(2);
        const member = await call(
            '/export/me',
            {},
            { who: { userId: 'u4', organizationId: 'org-a', canManage: false } },
        );
        expect(member?.headers.get('content-disposition')).toContain('user-u4.ndjson');
        expect((await member!.text()).trim()).toBe('');
    });

    describe('the export a person takes themselves', () => {
        const lines = async (response: Response | null | undefined) =>
            (await response!.text())
                .trim()
                .split('\n')
                .filter(Boolean)
                .map((line) => JSON.parse(line) as { table: string; row: Record<string, unknown> });
        const TABLES: ExportTables = {
            posts: { columns: ['id', 'title'] },
            notes: { columns: ['id', 'text'] },
            visits: { columns: ['id', 'page'], organizationColumn: null },
            members: { columns: ['user_id', 'role'], userColumn: null },
        };
        function withPeople(exportTables: ExportTables | null = TABLES) {
            const mounted = mount({ exportTables: exportTables ?? undefined });
            mounted.env.db.exec(`
                CREATE TABLE notes (id TEXT, user_id TEXT, organization_id TEXT, text TEXT, private_notes TEXT);
                INSERT INTO notes VALUES
                    ('n1', 'me', 'org-a', 'mine here', 'kept back'),
                    ('n2', 'me', 'org-b', 'mine, in an organization I left', 'kept back'),
                    ('n3', 'me', NULL, 'mine, in no organization', 'kept back'),
                    ('n4', 'you', 'org-a', 'a colleague', 'kept back');
                CREATE TABLE visits (id TEXT, user_id TEXT, page TEXT, ip_address TEXT);
                INSERT INTO visits VALUES ('v1', 'me', '/pricing', '203.0.113.7'), ('v2', 'you', '/', '203.0.113.8');
                CREATE TABLE members (user_id TEXT, organization_id TEXT, role TEXT, invited_email TEXT);
                INSERT INTO members VALUES ('me', 'org-a', 'member', 'me@acme.test'), ('you', 'org-a', 'owner', NULL);
                CREATE TABLE keys (id TEXT, user_id TEXT, organization_id TEXT, hash TEXT);
                INSERT INTO keys VALUES ('k1', 'me', 'org-a', 'a-hash');
            `);
            return mounted;
        }
        const member = { who: { userId: 'me', organizationId: 'org-a', canManage: false } };
        const manager = { who: { userId: 'me', organizationId: 'org-a', canManage: true } };

        it('is not there until the app says what it holds', async () => {
            const { call } = withPeople(null);
            for (const who of [member, manager]) {
                const response = await call('/export/me', {}, who);
                expect(response?.status).toBe(404);
                expect(await response!.json()).toMatchObject({ code: 'EXPORT_NOT_CONFIGURED' });
            }
            // The operator's export does not depend on the list
            expect((await call('/export?organizationId=org-a'))?.status).toBe(200);
        });

        it('gives a person their own rows of the listed tables, the listed columns only', async () => {
            const { call } = withPeople();
            const response = await call('/export/me', {}, member);
            expect(response?.status).toBe(200);
            expect(await lines(response)).toEqual([
                { table: 'notes', row: { id: 'n1', text: 'mine here' } },
                { table: 'notes', row: { id: 'n3', text: 'mine, in no organization' } },
                { table: 'visits', row: { id: 'v1', page: '/pricing' } },
            ]);
        });

        it('gives a person without an organization the rows that are in none', async () => {
            const { call } = withPeople();
            const alone = { who: { userId: 'me', organizationId: null, canManage: false } };
            expect(await lines(await call('/export/me', {}, alone))).toEqual([
                { table: 'notes', row: { id: 'n3', text: 'mine, in no organization' } },
                { table: 'visits', row: { id: 'v1', page: '/pricing' } },
            ]);
        });

        it('gives whoever manages an organization its rows of the listed tables, the listed columns only', async () => {
            const { call } = withPeople();
            const response = await call('/export/me', {}, manager);
            expect(response?.headers.get('content-disposition')).toContain('organization-org-a.ndjson');
            expect(await lines(response)).toEqual([
                { table: 'members', row: { user_id: 'me', role: 'member' } },
                { table: 'members', row: { user_id: 'you', role: 'owner' } },
                { table: 'notes', row: { id: 'n1', text: 'mine here' } },
                { table: 'notes', row: { id: 'n4', text: 'a colleague' } },
                { table: 'posts', row: { id: 1, title: 'one' } },
                { table: 'posts', row: { id: 2, title: 'two' } },
            ]);
        });

        it('leaves out a listed column or table the database does not have', async () => {
            const { call } = withPeople({ notes: { columns: ['id', 'gone'] }, nowhere: { columns: ['id'] } });
            expect(await lines(await call('/export/me', {}, member))).toEqual([
                { table: 'notes', row: { id: 'n1' } },
                { table: 'notes', row: { id: 'n3' } },
            ]);
        });
    });

    it('the scheduled handler backs up, then prunes; health reports the newest backup', async () => {
        const { pkg, env, vault } = mount();
        expect(await pkg.health!(env)).toMatchObject({
            name: 'vault:latest-backup',
            ok: false,
            detail: 'no backup yet',
        });

        const prune = vi.spyOn(vault, 'prune');
        const cron = pkg.cron!['vault:backup'];
        expect(cron.schedule).toBe('23 2 * * *');
        await cron.handler({ env, payload: { retentionDays: 3 } } as never);
        expect(prune).toHaveBeenCalledWith(env, 3);
        expect((await vault.list(env)).map((m) => m.label)).toEqual(['scheduled']);

        const fresh = await pkg.health!(env);
        expect(fresh).toMatchObject({ name: 'vault:latest-backup', ok: true });
        expect((fresh as { detail: string }).detail).toContain('3 tables');
        const [latest] = await vault.list(env, 1);
        (env.bucket as MemoryBucket).objects.set(
            `vault/app/${latest.id}/manifest.json`,
            JSON.stringify({ ...latest, createdAt: '2020-01-01T00:00:00.000Z' }),
        );
        expect(await pkg.health!(env)).toMatchObject({ name: 'vault:latest-backup', ok: false });
        expect(await pkg.health!({ ...env, bucket: null })).toMatchObject({ name: 'vault:bucket', ok: false });
    });
});
