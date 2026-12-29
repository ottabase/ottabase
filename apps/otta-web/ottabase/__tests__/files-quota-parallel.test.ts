// @vitest-environment node
/// <reference path="./node-sqlite.d.ts" />
// ============================================================
// The storage limit holds for uploads sent at the same moment, over the real Media rows.
// `createFiles` comes from the ottaupload SOURCE, with otta-web's own store and purposes, over a
// real SQLite D1. The Images binding is a stand-in answering a real WebP of a chosen size.
// ============================================================
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit, mediaFileStore } from '@ottabase/ottaorm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createFiles, quotaBytes } from '../../../../packages/ottaupload/src/server';
import type { FilesBucket } from '../../../../packages/ottaupload/src/types';
import { initDbConnection, resetDbConnectionForTests } from '../../worker/lib/db-utils';
import { getAllSchemas } from '../db/schemas-helper';
import { buildAppMigrations } from '../migrations';
import { packages } from '../packages';
import { sqliteD1 } from './sqlite-d1';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const enc = new TextEncoder();
function cat(...parts: Array<number[] | string | Uint8Array>): Uint8Array {
    const arrays = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : Uint8Array.from(p)));
    const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of arrays) {
        out.set(a, o);
        o += a.length;
    }
    return out;
}
const u32be = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const u32le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const pngChunk = (type: string, data: Uint8Array) => cat(u32be(data.length), type, data, [0, 0, 0, 0]);

/** A PNG of the given pixel size whose stored (stripped) bytes are exactly `total` long. */
function png(width: number, height: number, total: number): Uint8Array {
    return cat(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        pngChunk('IHDR', cat(u32be(width), u32be(height), [8, 6, 0, 0, 0])),
        pngChunk('IDAT', new Uint8Array(total - 57).fill(0x5a)),
        pngChunk('IEND', new Uint8Array()),
    );
}

/** A real RIFF/WebP exactly `total` bytes long (even, >= 52). */
function webpOfSize(total: number): Uint8Array {
    const vp8x = cat('VP8X', u32le(10), [0, 0, 0, 0], [159, 0, 0], [119, 0, 0]);
    const vp8 = cat('VP8 ', u32le(10), new Uint8Array(10));
    const pad = total - (12 + vp8x.length + vp8.length + 8);
    const body = cat('WEBP', vp8x, vp8, 'PAD ', u32le(pad), new Uint8Array(pad));
    return cat('RIFF', u32le(body.length), body);
}

function memoryBucket() {
    const objects = new Map<string, Uint8Array>();
    const bucket: FilesBucket & { objects: typeof objects } = {
        objects,
        async put(key, value) {
            objects.set(key, new Uint8Array(value as Uint8Array));
            return {};
        },
        async get(key) {
            const body = objects.get(key);
            return body ? ({ key, size: body.length, body, httpMetadata: {} } as never) : null;
        },
        async delete(keys) {
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
            return undefined;
        },
    };
    return bucket;
}

/** Bytes the bucket holds under one owner's purpose prefix. */
const storedBytes = (bucket: ReturnType<typeof memoryBucket>) =>
    [...bucket.objects.values()].reduce((n, body) => n + body.length, 0);

/** The stand-in binding: `sizes[width]` bytes of WebP for each target width. */
function imagesBinding(sizes: Record<number, number>) {
    return {
        input: () => {
            let width = 0;
            const transformer = {
                transform: (options: { width?: number }) => {
                    width = options.width ?? 0;
                    return transformer;
                },
                output: async () => ({ response: () => new Response(webpOfSize(sizes[width]!) as BodyInit) }),
            };
            return transformer;
        },
    };
}

type Env = CloudflareEnv & { pub: ReturnType<typeof memoryBucket>; priv: ReturnType<typeof memoryBucket> };

// 0.002 MB = 2097 bytes, through the app's own rule.
const QUOTA_MB = '0.002';
const LIMIT = Math.floor(quotaBytes(QUOTA_MB));

let d1: D1Database;

/** One app, as otta-web composes it (ottabase/files.ts), with a fresh pair of buckets. */
function app(sizes: Record<number, number>) {
    const pub = memoryBucket();
    const priv = memoryBucket();
    const env = { OBCF_D1: d1, FILES_QUOTA_MB: QUOTA_MB, pub, priv } as unknown as Env;
    const files = createFiles<Env>({
        appId: () => 'quota-app',
        purposes: () => packages.files(),
        store: mediaFileStore,
        buckets: (e) => ({ public: e.pub, private: e.priv }),
        images: () => imagesBinding(sizes) as never,
        quota: (e) => quotaBytes(e.FILES_QUOTA_MB),
    });
    return { env, files, pub, priv };
}

beforeAll(async () => {
    d1 = sqliteD1();
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    resetDbConnectionForTests();
    initDbConnection({ OBCF_D1: d1 } as unknown as CloudflareEnv);
}, 60_000);

const stored = (bucket: ReturnType<typeof memoryBucket>) => ({
    objects: bucket.objects.size,
    bytes: storedBytes(bucket),
});

describe('uploads at the same moment over the real media rows', () => {
    it('keep exactly one of ten when only one fits, and nothing of the others', async () => {
        const owner = { appId: 'quota-app', userId: 'p-1', organizationId: 'org-par-1' };
        const { env, files, pub } = app({});
        const results = await Promise.allSettled(
            Array.from({ length: 10 }, () => files.put(env, { purpose: 'media', owner, file: png(150, 100, 2000) })),
        );
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results)
            if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'QUOTA_EXCEEDED' });
        expect(stored(pub)).toEqual({ objects: 1, bytes: 2000 });
        expect(await mediaFileStore.usedBytes(owner)).toBe(2000);
    });

    it('keep an image without its largest copy when that no longer fits', async () => {
        const owner = { appId: 'quota-app', userId: 'p-2', organizationId: 'org-par-2' };
        // 600 with copies of 100, 150 and 350 is 1200; the limit is 2097, so the second keeps its two small copies.
        const { env, files, pub } = app({ 160: 100, 640: 150, 1600: 350 });
        const upload = () => files.put(env, { purpose: 'media', owner, file: png(2000, 1500, 600) });
        const kept = await Promise.all([upload(), upload()]);
        expect(storedBytes(pub)).toBe(1200 + 850);
        expect(await mediaFileStore.usedBytes(owner)).toBe(1200 + 850);
        const copies = kept
            .map((file) =>
                Object.keys(file.variants ?? {})
                    .sort()
                    .join(' '),
            )
            .sort();
        expect(copies).toEqual(['card full thumb', 'card thumb']);
    });

    it('hold a person outside any organization to the same limit (an avatar)', async () => {
        const owner = { appId: 'quota-app', userId: 'p-3', organizationId: null };
        const { env, files, pub } = app({});
        const upload = () => files.put(env, { purpose: 'avatar', owner, file: png(150, 100, 2000) });
        await Promise.allSettled([upload(), upload()]);
        expect(stored(pub)).toEqual({ objects: 1, bytes: 2000 });
    });

    it('are all kept when they fit together', async () => {
        const owner = { appId: 'quota-app', userId: 'p-4', organizationId: 'org-par-4' };
        const { env, files, pub } = app({});
        await Promise.all(
            Array.from({ length: 4 }, () => files.put(env, { purpose: 'media', owner, file: png(150, 100, 500) })),
        );
        expect(storedBytes(pub)).toBe(2000);
    });
});
