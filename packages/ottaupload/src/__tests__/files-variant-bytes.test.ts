// @vitest-environment node
// ============================================================
// A variant is an optimisation: a smaller copy for small slots. One that is not smaller than the
// original it was made from is not an optimisation, and must not be stored: it only adds bytes
// to the bucket, and the URL can fall back to the original. Runs the real `createFiles`; the Images binding (Cloudflare Images,
// an outside service) is a stand-in that answers a real WebP of a chosen size per width.
// ============================================================

import { variantKey } from '@ottabase/utils/media';
import { describe, expect, it } from 'vitest';
import { createFiles } from '../server';
import type { FilePurpose, FileRecord, FileStore, FilesBucket } from '../types';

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
    // signature 8 + IHDR 25 + IDAT 12+n + IEND 12 = 57 + n
    const idat = new Uint8Array(total - 57).fill(0x5a);
    return cat(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        pngChunk('IHDR', cat(u32be(width), u32be(height), [8, 6, 0, 0, 0])),
        pngChunk('IDAT', idat),
        pngChunk('IEND', new Uint8Array()),
    );
}

/** A real RIFF/WebP (VP8X + VP8 + padding) exactly `total` bytes long (even, >= 52). */
function webpOfSize(total: number): Uint8Array {
    const vp8x = cat('VP8X', u32le(10), [0, 0, 0, 0], [159, 0, 0], [119, 0, 0]); // 18 bytes
    const vp8 = cat('VP8 ', u32le(10), new Uint8Array(10)); // 18 bytes
    const fixed = 12 + vp8x.length + vp8.length + 8;
    const pad = total - fixed;
    if (pad < 0 || pad % 2) throw new Error(`webpOfSize: ${total} is too small or odd`);
    const body = cat('WEBP', vp8x, vp8, 'PAD ', u32le(pad), new Uint8Array(pad));
    return cat('RIFF', u32le(body.length), body);
}

interface Stored {
    body: Uint8Array;
    options: { httpMetadata?: Record<string, string> };
}

function memoryBucket() {
    const objects = new Map<string, Stored>();
    const bucket: FilesBucket & { objects: typeof objects } = {
        objects,
        async put(key, value, options) {
            objects.set(key, {
                body: new Uint8Array(value as Uint8Array),
                options: (options ?? {}) as Stored['options'],
            });
            return {};
        },
        async get(key) {
            const stored = objects.get(key);
            if (!stored) return null;
            return {
                key,
                size: stored.body.length,
                httpEtag: `"e-${stored.body.length}"`,
                uploaded: new Date(0),
                httpMetadata: stored.options.httpMetadata,
                writeHttpMetadata(headers: Headers) {
                    const meta = stored.options.httpMetadata ?? {};
                    if (meta.contentType) headers.set('Content-Type', meta.contentType);
                },
                body: stored.body,
            } as never;
        },
        async delete(keys) {
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
            return undefined;
        },
    };
    return bucket;
}

function memoryStore(): FileStore & { rows: Map<string, FileRecord> } {
    const rows = new Map<string, FileRecord>();
    return {
        rows,
        insert: async (record) => void rows.set(record.id, { ...record }),
        get: async (id) => rows.get(id) ?? null,
        update: async () => null,
        delete: async (id) => void rows.delete(id),
        usedBytes: async () => 0,
        uploadedBy: async () => [],
    };
}

const PURPOSES: FilePurpose[] = [
    {
        purpose: 'media',
        label: 'Media',
        audience: 'public',
        types: ['image/*'],
        maxBytes: 10 * 1024 * 1024,
        variants: ['thumb', 'card', 'full'],
    },
    {
        purpose: 'attachment',
        label: 'Attachments',
        audience: 'members',
        types: ['image/*'],
        maxBytes: 10 * 1024 * 1024,
        variants: ['thumb', 'card'],
    },
];

/** `sizes[width]`: the byte size the stand-in binding answers for that target width. */
function setup(sizes: Record<number, number>, quota: { limit: number; used: number } | null = null) {
    const pub = memoryBucket();
    const priv = memoryBucket();
    const store = memoryStore();
    const images = {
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
    const files = createFiles<object>({
        appId: () => 'app',
        purposes: () => PURPOSES,
        store: { ...store, usedBytes: async () => quota?.used ?? 0 },
        buckets: () => ({ public: pub, private: priv }),
        images: () => images as never,
        quota: () => quota?.limit ?? null,
    });
    return { files, pub, priv, store };
}

const alice = { appId: 'app', userId: 'alice', organizationId: 'org-1' };
const total = (bucket: ReturnType<typeof memoryBucket>) =>
    [...bucket.objects.values()].reduce((n, o) => n + o.body.length, 0);

// ─── A variant not smaller than the original ────────────────────────────────

describe('variants: one not smaller than the original is not stored', () => {
    it('a tall image: 161x12000, thumb bytes larger than the original, is not stored', async () => {
        const { files, pub } = setup({ 160: 4000 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(161, 12000, 1000) });
        expect(view.fileSize).toBe(1000);

        const thumbKey = variantKey(view.storageKey, 'thumb');
        // The 4000-byte thumb is not kept; the URL falls back to the original.
        expect(pub.objects.has(thumbKey)).toBe(false);
        expect(view.variants?.thumb).toBeUndefined();
        expect(view.thumbnailUrl).toBe(view.url);
        // The bucket holds only the original.
        expect(total(pub)).toBe(view.fileSize);
    });

    it('a variant exactly as large as the original is not stored either', async () => {
        const { files, pub } = setup({ 160: 1000 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(500, 300, 1000) });
        expect(pub.objects.has(variantKey(view.storageKey, 'thumb'))).toBe(false);
        expect(view.variants?.thumb).toBeUndefined();
        expect(view.thumbnailUrl).toBe(view.url);
    });

    it('mixed: a smaller thumb is kept, a larger card and full are dropped', async () => {
        const { files, pub } = setup({ 160: 400, 640: 3000, 1600: 9000 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500, 1000) });

        expect(pub.objects.has(variantKey(view.storageKey, 'thumb'))).toBe(true);
        expect(view.variants?.thumb?.size).toBe(400);
        // Card (3000 B) and full (9000 B) are larger than the 1000 B original.
        expect(pub.objects.has(variantKey(view.storageKey, 'card'))).toBe(false);
        expect(pub.objects.has(variantKey(view.storageKey, 'full'))).toBe(false);
        expect(Object.keys(view.variants ?? {})).toEqual(['thumb']);
        expect(view.previewUrl).toBe(view.url);
        expect(total(pub)).toBe(1000 + 400);
    });

    it('the same holds for a private purpose: a larger variant is not written to the private bucket', async () => {
        const { files, priv } = setup({ 160: 400, 640: 5000 });
        const view = await files.put({}, { purpose: 'attachment', owner: alice, file: png(2000, 1500, 1000) });
        expect(priv.objects.has(variantKey(view.storageKey, 'card'))).toBe(false);
        expect(view.variants?.card).toBeUndefined();
        expect(view.previewUrl).toBe(view.url);
    });
});

describe('variants and the quota', () => {
    it('keeps only what fits together, next to what the owner already stores', async () => {
        // 5000 left, minus the 1000 of the original and the 2500 in use: room for one of 800, not for two
        const { files, pub } = setup({ 160: 800, 640: 800, 1600: 800 }, { limit: 5000, used: 2500 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500, 1000) });
        expect(Object.keys(view.variants ?? {})).toHaveLength(1);
        expect(total(pub)).toBe(1800);
    });
});

// ─── Controls: smaller variants are still stored and served ──────────────────

describe('variants: controls that must stay green', () => {
    it('stores every variant smaller than the original, records its true byte size, and serves it', async () => {
        const { files, pub } = setup({ 160: 200, 640: 400, 1600: 800 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500, 1000) });

        expect(Object.keys(view.variants ?? {}).sort()).toEqual(['card', 'full', 'thumb']);
        for (const [variant, size] of [
            ['thumb', 200],
            ['card', 400],
            ['full', 800],
        ] as const) {
            const key = variantKey(view.storageKey, variant);
            expect(pub.objects.get(key)!.body.length).toBe(size);
            // `variants[*].size` is the byte length of what was written.
            expect(view.variants![variant]!.size).toBe(size);
        }
        expect(view.thumbnailUrl).toBe(`/api/files/public/${view.variants!.thumb!.key}`);

        const redirect = await files.read({}, new Request('https://app.test/x'), {
            id: view.id,
            variant: 'thumb',
            viewer: null,
        });
        expect(redirect.status).toBe(302);
        expect(redirect.headers.get('Location')).toBe(`/api/files/public/${view.variants!.thumb!.key}`);
        const served = await files.servePublic({}, new Request('https://app.test/x'), view.variants!.thumb!.key);
        expect(served.status).toBe(200);
        expect(new Uint8Array(await served.arrayBuffer()).length).toBe(200);
    });

    it('a variant is never made for a width not narrower than the original (existing rule)', async () => {
        const { files, pub } = setup({ 160: 100 });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(160, 120, 1000) });
        expect(view.variants).toBeNull();
        expect(pub.objects.size).toBe(1);
    });
});
