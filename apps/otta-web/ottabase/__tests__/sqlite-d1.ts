/// <reference path="./node-sqlite.d.ts" />
// A D1 binding over an in-memory SQLite database (node:sqlite): the slice Drizzle's D1 driver
// uses, so wiring tests run real SQL, constraints and casts. And a KV namespace in a Map that
// honours `expirationTtl` against `Date.now()`, so a test can let a cache entry expire.

import { DatabaseSync } from 'node:sqlite';

type Param = string | number | bigint | null | Uint8Array;

export function sqliteD1(): D1Database {
    const db = new DatabaseSync(':memory:');
    const norm = (params: unknown[]): Param[] =>
        params.map((v) => (typeof v === 'boolean' ? Number(v) : v === undefined ? null : (v as Param)));
    const prepare = (sql: string) => {
        let params: Param[] = [];
        const stmt = {
            bind(...p: unknown[]) {
                params = norm(p);
                return stmt;
            },
            async all() {
                return { results: db.prepare(sql).all(...params), success: true, meta: {} };
            },
            async raw() {
                return db
                    .prepare(sql)
                    .all(...params)
                    .map((row: Record<string, unknown>) => Object.values(row));
            },
            async first(column?: string) {
                const row = db.prepare(sql).get(...params) as Record<string, unknown> | undefined;
                return row ? (column ? row[column] : row) : null;
            },
            async run() {
                const r = db.prepare(sql).run(...params);
                return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
            },
        };
        return stmt;
    };
    return {
        prepare,
        batch: async (stmts: Array<{ all(): Promise<unknown> }>) => Promise.all(stmts.map((s) => s.all())),
        exec: async (sql: string) => {
            db.exec(sql);
            return { count: 0, duration: 0 };
        },
    } as unknown as D1Database;
}

export function memoryKv(): KVNamespace & { store: Map<string, { value: string; expiresAt: number | null }> } {
    const store = new Map<string, { value: string; expiresAt: number | null }>();
    const live = (name: string) => {
        const entry = store.get(name);
        if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) store.delete(name);
        return store.get(name);
    };
    return {
        store,
        async get(name: string, how?: string | { type?: string }) {
            const entry = live(name);
            if (!entry) return null;
            return (typeof how === 'string' ? how : how?.type) === 'json' ? JSON.parse(entry.value) : entry.value;
        },
        async put(name: string, value: string, options?: { expirationTtl?: number }) {
            store.set(name, {
                value,
                expiresAt: options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null,
            });
        },
        async delete(name: string) {
            store.delete(name);
        },
        async list(options?: { prefix?: string }) {
            const keys = [...store.keys()].filter((name) => live(name) && name.startsWith(options?.prefix ?? ''));
            return { keys: keys.map((name) => ({ name })), list_complete: true, cacheStatus: null };
        },
    } as unknown as KVNamespace & { store: Map<string, { value: string; expiresAt: number | null }> };
}
