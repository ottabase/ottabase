// @vitest-environment node
/// <reference path="./node-sqlite.d.ts" />
// ============================================================
// The storage quota counts what the bucket holds. A raster upload stores the original AND its
// WebP variants; the row records each variant's byte size (`variants[*].size`), and the quota
// must count those bytes too, or an owner can keep many times the quota in the bucket.
//
// Real code path: `createFiles` from the ottaupload SOURCE (the app's composition imports the
// package's dist, which a change to src does not reach without a build), with otta-web's own
// store `mediaFileStore` (the real Media model) over a real SQLite D1, the app's real file
// purposes (`packages.files()`) and the same quota rule (`quotaBytes(env.FILES_QUOTA_MB)`).
// The Images binding (Cloudflare Images, an outside service) is a stand-in answering a real
// WebP of a chosen size per target width. Every variant here is SMALLER than its original, so
// these depend on counting variants, not on dropping the oversized ones.
// ============================================================

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit, mediaFileStore } from '@ottabase/ottaorm';
import { Media } from '@ottabase/ottaorm/models';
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
        async get() {
            return null;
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
});

describe('the storage quota counts stored variants (media library, real Media rows)', () => {
    it('setup: the media purpose is the real one, with thumb/card/full variants and a 10 MB cap', () => {
        const media = packages.files().find((p) => p.purpose === 'media')!;
        expect(media.variants).toEqual(['thumb', 'card', 'full']);
        expect(LIMIT).toBe(2097);
    });

    it('usedBytes over the real rows counts the variants the bucket holds, not just the original', async () => {
        const owner = { appId: 'quota-app', userId: 'u-1', organizationId: 'org-used' };
        // A 600 B original; thumb, card and full each 400 B, all smaller than it. 1800 B stored.
        const { env, files, pub } = app({ 160: 400, 640: 400, 1600: 400 });
        const view = await files.put(env, { purpose: 'media', owner, file: png(2000, 1500, 600) });
        expect(view.fileSize).toBe(600);
        expect(Object.keys(view.variants ?? {}).sort()).toEqual(['card', 'full', 'thumb']);
        expect(storedBytes(pub)).toBe(1800);

        // The row records every variant's true byte size.
        const row = (await Media.find(view.id))!.toJson() as {
            fileSize: number;
            variants: Record<string, { size: number }>;
        };
        expect(row.fileSize).toBe(600);
        expect(Object.values(row.variants).map((v) => v.size)).toEqual([400, 400, 400]);

        // What the quota counts is what the bucket holds: 1800, not 600.
        expect(await mediaFileStore.usedBytes(owner)).toBe(1800);
    });

    it("refuses an upload that only fits because the earlier upload's variants are not counted", async () => {
        const owner = { appId: 'quota-app', userId: 'u-2', organizationId: 'org-second' };
        const { env, files, pub } = app({ 160: 400, 640: 400, 1600: 400 });
        // 1800 B stored: fits the 2097 B quota, variants included.
        await files.put(env, { purpose: 'media', owner, file: png(2000, 1500, 600) });
        expect(storedBytes(pub)).toBe(1800);

        // A 400 B image narrower than every variant width: no variants. Counting only originals
        // it is 600 + 400 = 1000 B, under the quota; counting what is stored it is 2200 B, over.
        await expect(files.put(env, { purpose: 'media', owner, file: png(150, 100, 400) })).rejects.toMatchObject({
            status: 413,
            code: 'QUOTA_EXCEEDED',
        });
        // Nothing of the refused upload is left in the bucket.
        expect(storedBytes(pub)).toBe(1800);
        expect(storedBytes(pub)).toBeLessThanOrEqual(LIMIT);
    });

    it('repeated uploads keep the bucket within the quota', async () => {
        const owner = { appId: 'quota-app', userId: 'u-3', organizationId: 'org-repeat' };
        // Each upload: 500 B original + 3 x 450 B variants = 1850 B stored.
        const { env, files, pub } = app({ 160: 450, 640: 450, 1600: 450 });
        for (let i = 0; i < 4; i += 1) {
            await files.put(env, { purpose: 'media', owner, file: png(2000, 1500, 500) }).catch((error) => {
                if (error?.code !== 'QUOTA_EXCEEDED') throw error;
            });
        }
        // Four originals alone would fit; with their variants they would be 7400 B.
        expect(storedBytes(pub)).toBeLessThanOrEqual(LIMIT);
    });

    it('control: originals alone are still capped by the quota (stays green)', async () => {
        const owner = { appId: 'quota-app', userId: 'u-4', organizationId: 'org-control' };
        const { env, files } = app({});
        // No variants: images narrower than 160 px.
        await files.put(env, { purpose: 'media', owner, file: png(150, 100, 1500) });
        await expect(files.put(env, { purpose: 'media', owner, file: png(150, 100, 700) })).rejects.toMatchObject({
            status: 413,
            code: 'QUOTA_EXCEEDED',
        });
        expect(await mediaFileStore.usedBytes(owner)).toBe(1500);
    });
});

describe("one upload's own variants count before it is stored", () => {
    it('a single upload whose original fits but whose original + variants do not leaves the bucket within the quota', async () => {
        // A 1500 B original with 3 x 1000 B variants would be 4500 B stored against 2097 B. The
        // upload is kept without the variants that do not fit.
        const owner = { appId: 'quota-app', userId: 'u-5', organizationId: 'org-own' };
        const { env, files, pub } = app({ 160: 1000, 640: 1000, 1600: 1000 });
        const view = await files.put(env, { purpose: 'media', owner, file: png(2000, 1500, 1500) });
        expect(view.variants).toBeNull();
        expect(storedBytes(pub)).toBe(1500);
    });
});
