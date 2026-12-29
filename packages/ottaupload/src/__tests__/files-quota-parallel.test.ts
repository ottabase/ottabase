// @vitest-environment node
// ============================================================
// The storage limit holds for uploads sent at the same moment. Each one reads the used bytes
// before any of the others has a row, so that first look alone cannot decide: the row has to be
// written only while the file still fits. Runs the real `createFiles` over in-memory buckets and
// stores; the Images binding is a stand-in that answers a real WebP of a chosen size.
// ============================================================

import { describe, expect, it, vi } from 'vitest';
import { createFiles } from '../server';
import type { FileOwner, FilePurpose, FileRecord, FileStore, FilesBucket } from '../types';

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

/** A PNG of the given pixel size whose stored bytes are exactly `total` long. */
const png = (width: number, height: number, total: number) =>
    cat(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        pngChunk('IHDR', cat(u32be(width), u32be(height), [8, 6, 0, 0, 0])),
        pngChunk('IDAT', new Uint8Array(total - 57).fill(0x5a)),
        pngChunk('IEND', new Uint8Array()),
    );

/** A real WebP exactly `total` bytes long (even, >= 56). */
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
        get: async () => null,
        async delete(keys) {
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
            return undefined;
        },
    };
    return bucket;
}

const bytesOf = (record: FileRecord) =>
    record.fileSize + Object.values(record.variants ?? {}).reduce((sum, info) => sum + info!.size, 0);

/** A store as an app may write it: only the methods `FileStore` has always asked for. */
function plainStore(): FileStore & { rows: Map<string, FileRecord> } {
    const rows = new Map<string, FileRecord>();
    return {
        rows,
        insert: async (record) => void rows.set(record.id, { ...record }),
        get: async (id) => (rows.has(id) ? { ...rows.get(id)! } : null),
        update: async () => null,
        delete: async (id) => void rows.delete(id),
        usedBytes: async (owner) =>
            [...rows.values()]
                .filter((r) =>
                    owner.organizationId ? r.organizationId === owner.organizationId : r.userId === owner.userId,
                )
                .reduce((sum, r) => sum + bytesOf(r), 0),
        uploadedBy: async () => [],
    };
}

/** A store that can write the row and check the limit in one step, as one SQL statement does. */
function atomicStore() {
    const store = plainStore();
    return {
        ...store,
        async insertWithin(record: FileRecord, limit: number): Promise<boolean> {
            // No await between the sum and the write.
            const used = [...store.rows.values()]
                .filter((r) =>
                    record.organizationId ? r.organizationId === record.organizationId : r.userId === record.userId,
                )
                .reduce((sum, r) => sum + bytesOf(r), 0);
            if (used + bytesOf(record) > limit) return false;
            store.rows.set(record.id, { ...record });
            return true;
        },
    };
}

const PURPOSES: FilePurpose[] = [
    {
        purpose: 'media',
        label: 'Media',
        audience: 'public',
        types: ['image/*'],
        maxBytes: 1024 * 1024,
        variants: ['thumb', 'card', 'full'],
    },
];

const LIMIT = 5000;

function setup(store: ReturnType<typeof plainStore>, limit: number | null = LIMIT, variantBytes = 400) {
    const pub = memoryBucket();
    const images = {
        input: () => {
            const transformer = {
                transform: () => transformer,
                output: async () => ({ response: () => new Response(webpOfSize(variantBytes) as BodyInit) }),
            };
            return transformer;
        },
    };
    const files = createFiles<object>({
        appId: () => 'app',
        purposes: () => PURPOSES,
        store,
        buckets: () => ({ public: pub, private: memoryBucket() }),
        images: () => images as never,
        quota: () => limit,
    });
    const upload = (file: Uint8Array, owner: FileOwner = org1) => files.put({}, { purpose: 'media', owner, file });
    return { files, pub, store, upload };
}

const org1 = { appId: 'app', userId: 'alice', organizationId: 'org-1' };
const stored = (bucket: ReturnType<typeof memoryBucket>) =>
    [...bucket.objects.values()].reduce((sum, body) => sum + body.length, 0);
/** Too narrow for any variant. */
const small = (total: number) => png(150, 100, total);

async function together(uploads: Array<Promise<unknown>>) {
    const results = await Promise.allSettled(uploads);
    const refused = results.filter((r) => r.status === 'rejected').map((r) => (r as PromiseRejectedResult).reason);
    return { accepted: results.length - refused.length, refused };
}

// ─── The limit, with uploads at the same moment ──────────────────────────────

describe.each([
    ['a store that checks and writes in one step', atomicStore],
    ['a store with the basic methods only', plainStore],
])('uploads at the same moment, %s', (_name, makeStore) => {
    it('never store more than the limit', async () => {
        const { pub, store, upload } = setup(makeStore());
        const { refused } = await together(Array.from({ length: 10 }, () => upload(small(4000))));
        expect(stored(pub)).toBeLessThanOrEqual(LIMIT);
        expect(await store.usedBytes(org1)).toBe(stored(pub));
        for (const error of refused) expect(error).toMatchObject({ status: 413, code: 'QUOTA_EXCEEDED' });
    });

    it('never store more than the limit with the copies made from them', async () => {
        const { pub, store, upload } = setup(makeStore());
        // 1500 with three copies of 400 is 2700 each.
        await together([upload(png(2000, 1500, 1500)), upload(png(2000, 1500, 1500))]);
        expect(stored(pub)).toBeLessThanOrEqual(LIMIT);
        expect(await store.usedBytes(org1)).toBe(stored(pub));
    });

    it('are all kept when they fit together', async () => {
        const { pub, store, upload } = setup(makeStore());
        const { accepted } = await together(Array.from({ length: 5 }, () => upload(small(1000))));
        expect(accepted).toBe(5);
        expect(stored(pub)).toBe(LIMIT); // exactly at the limit still fits
        expect(store.rows.size).toBe(5);
    });

    it('do not count for another organization', async () => {
        const { upload } = setup(makeStore());
        const { accepted } = await together([
            upload(small(4000)),
            upload(small(4000), { ...org1, organizationId: 'org-2' }),
        ]);
        expect(accepted).toBe(2);
    });

    it('are all kept where there is no limit', async () => {
        const { upload } = setup(makeStore(), null);
        expect((await together(Array.from({ length: 10 }, () => upload(small(4000))))).accepted).toBe(10);
    });

    it('leave the room free when one of them fails', async () => {
        const { pub, store, upload } = setup(makeStore());
        const put = pub.put;
        pub.put = async (...args) => {
            pub.put = put;
            await put(...args);
            throw new Error('the bucket is down');
        };
        await expect(upload(small(4000))).rejects.toThrow('down');
        expect(await store.usedBytes(org1)).toBe(0);
        expect(pub.objects.size).toBe(0);
        await upload(small(4000));
        expect(stored(pub)).toBe(4000);
    });
});

describe('uploads at the same moment, a store that checks and writes in one step', () => {
    it('keep exactly one of ten when only one fits, and nothing of the others', async () => {
        const { pub, store, upload } = setup(atomicStore());
        const { accepted, refused } = await together(Array.from({ length: 10 }, () => upload(small(4000))));
        expect(accepted).toBe(1);
        expect(refused.map((error) => error.code)).toEqual(Array(9).fill('QUOTA_EXCEEDED'));
        expect(store.rows.size).toBe(1);
        expect([...pub.objects.keys()]).toEqual([[...store.rows.values()][0]!.storageKey]);
    });

    it('keep an image without the copies that no longer fit, as one after the other does', async () => {
        const { pub, store, upload } = setup(atomicStore());
        const { accepted } = await together([upload(png(2000, 1500, 1500)), upload(png(2000, 1500, 1500))]);
        // The first takes 2700; the second fits with two of its three copies.
        expect(accepted).toBe(2);
        expect(stored(pub)).toBe(2700 + 2300);
        const named = [...store.rows.values()].flatMap((r) => [
            r.storageKey,
            ...Object.values(r.variants ?? {}).map((info) => info!.key),
        ]);
        expect([...pub.objects.keys()].sort()).toEqual(named.sort());
    });
});

describe('uploads one after the other', () => {
    it('are refused once the limit is reached', async () => {
        const { pub, upload } = setup(plainStore());
        await upload(small(4000));
        await expect(upload(small(4000))).rejects.toMatchObject({ status: 413, code: 'QUOTA_EXCEEDED' });
        expect(stored(pub)).toBe(4000);
    });

    it('keep an image without the copies that no longer fit', async () => {
        const { pub, upload } = setup(plainStore());
        await upload(png(2000, 1500, 1500));
        await upload(png(2000, 1500, 1500));
        expect(stored(pub)).toBe(2700 + 2300);
    });
});

describe('a limit that is no number', () => {
    it('is no limit, and the store is not asked to compare with it', async () => {
        const store = atomicStore();
        const within = vi.spyOn(store, 'insertWithin');
        const { upload } = setup(store, Number.POSITIVE_INFINITY);
        expect((await together(Array.from({ length: 3 }, () => upload(small(4000))))).accepted).toBe(3);
        expect(within).not.toHaveBeenCalled();
    });
});

describe('the note that a file has copies in the private bucket', () => {
    const world = (audience: FilePurpose['audience']) => {
        const store = plainStore();
        const changes: Array<Record<string, unknown>> = [];
        store.update = async (id, fields) => {
            changes.push({ ...fields });
            const row = store.rows.get(id);
            if (!row) return null;
            store.rows.set(id, { ...row, ...fields });
            return { ...store.rows.get(id)! };
        };
        const files = createFiles<object>({
            appId: () => 'app',
            purposes: () => [{ purpose: 'file', label: 'File', audience, types: ['image/*'], maxBytes: 1024 * 1024 }],
            store,
            buckets: () => ({ public: memoryBucket(), private: memoryBucket() }),
            quota: () => null,
        });
        return { files, changes };
    };

    it('is made when a public file is quarantined, and again when it is restored', async () => {
        const { files, changes } = world('public');
        const { id } = await files.put({}, { purpose: 'file', owner: org1, file: small(1000) });
        vi.spyOn(console, 'warn').mockImplementation(() => undefined); // no purge here: the URLs are logged
        await files.quarantine({}, id);
        await files.restore({}, id);
        expect(changes).toEqual([
            { status: 'quarantined', privateCopy: true },
            { status: 'ready', privateCopy: true },
        ]);
    });

    it('is not made for a file that was private all along: it has one copy', async () => {
        const { files, changes } = world('members');
        const { id } = await files.put({}, { purpose: 'file', owner: org1, file: small(1000) });
        await files.quarantine({}, id);
        await files.restore({}, id);
        expect(changes).toEqual([{ status: 'quarantined' }, { status: 'ready' }]);
    });
});
