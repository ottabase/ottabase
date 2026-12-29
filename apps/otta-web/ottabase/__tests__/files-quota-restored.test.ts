// @vitest-environment node
/// <reference path="./node-sqlite.d.ts" />
// ============================================================
// The storage limit counts what the buckets hold, also after a file was quarantined and restored.
// A restored file keeps its copies in the private bucket (a quarantine at the same moment would
// otherwise leave no copy at all), so `usedBytes` has to count them.
//
// `createFiles` comes from the ottaupload SOURCE, with otta-web's own store and purposes, over a
// real SQLite D1. The Images binding is a stand-in answering a real WebP of a chosen size.
// ============================================================
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit, mediaFileStore } from '@ottabase/ottaorm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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

const owner = (org: string) => ({ appId: 'quota-app', userId: 'r-1', organizationId: org });

/** One 600 B image with three copies of 100 B: 900 B in the public bucket. */
async function stored(org: string) {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined); // no purge here: the URLs are logged
    const world = app({ 160: 100, 640: 100, 1600: 100 });
    const { id } = await world.files.put(world.env, {
        purpose: 'media',
        owner: owner(org),
        file: png(2000, 1500, 600),
    });
    return { ...world, id, held: () => ({ public: storedBytes(world.pub), private: storedBytes(world.priv) }) };
}

describe('what a restored file counts for', () => {
    it('is every byte the two buckets hold', async () => {
        const { env, files, id, pub, priv, held } = await stored('org-r1');
        await files.quarantine(env, id);
        expect((await files.restore(env, id))!.status).toBe('ready');
        expect(held().public).toBe(900);
        expect(await mediaFileStore.usedBytes(owner('org-r1')), JSON.stringify(held())).toBe(
            storedBytes(pub) + storedBytes(priv),
        );
    });

    it('does not let the buckets hold more than the limit', async () => {
        const { env, files, id, pub, priv } = await stored('org-r2');
        await files.quarantine(env, id);
        await files.restore(env, id);
        const upload = files.put(env, { purpose: 'media', owner: owner('org-r2'), file: png(150, 100, 1000) });
        await upload.catch((error) => expect(error).toMatchObject({ code: 'QUOTA_EXCEEDED' }));
        expect(storedBytes(pub) + storedBytes(priv)).toBeLessThanOrEqual(LIMIT);
    });

    it('is its own size while it is quarantined, and nothing once it is deleted', async () => {
        const { env, files, id, held } = await stored('org-r3');
        expect(await mediaFileStore.usedBytes(owner('org-r3'))).toBe(900);
        await files.quarantine(env, id);
        expect(held()).toEqual({ public: 0, private: 900 });
        expect(await mediaFileStore.usedBytes(owner('org-r3'))).toBe(900);
        await files.restore(env, id);
        await files.remove(env, id);
        expect(held()).toEqual({ public: 0, private: 0 });
        expect(await mediaFileStore.usedBytes(owner('org-r3'))).toBe(0);
    });

    it('does not grow with every quarantine', async () => {
        const { env, files, id, held } = await stored('org-r4');
        for (let i = 0; i < 3; i += 1) {
            await files.quarantine(env, id);
            await files.restore(env, id);
        }
        expect(held().private).toBe(900);
    });

    it('is counted too for a file that was in quarantine before anything kept note of its copies', async () => {
        const { env, files, id, pub, priv } = await stored('org-r5');
        await files.quarantine(env, id);
        // As a row from before the column was added reads
        await d1.prepare('UPDATE media SET private_copy = 0 WHERE id = ?').bind(id).run();
        await files.restore(env, id);
        expect(await mediaFileStore.usedBytes(owner('org-r5'))).toBe(storedBytes(pub) + storedBytes(priv));
    });
});
