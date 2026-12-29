// @vitest-environment node
// ============================================================
// Why a restored file keeps its copies in the private bucket, which is why the storage limit counts them
// (files-quota-parallel.test.ts): these hold today and would break if a restore deleted them.
// Where a file's objects are while a restore and a quarantine overlap. A restored file keeps its
// copies in the private bucket: a quarantine at the same moment clears the public ones, so
// whichever copy is dropped at the wrong moment is the last one. These run a whole quarantine
// before every single step of a restore, and the other way round.
// ============================================================

import { variantKey } from '@ottabase/utils/media';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFiles } from '../server';
import type { FileRecord, FileStore, FilesBucket } from '../types';

type Step = () => Promise<void>;

function memoryBucket(step: Step) {
    const objects = new Map<string, Uint8Array>();
    const bucket: FilesBucket & { objects: typeof objects } = {
        objects,
        async put(key, value) {
            await step();
            objects.set(key, new Uint8Array(value as Uint8Array));
            return {};
        },
        async get(key) {
            await step();
            const body = objects.get(key);
            return body ? ({ key, size: body.length, body, httpMetadata: {} } as never) : null;
        },
        async delete(keys) {
            await step();
            for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
            return undefined;
        },
    };
    return bucket;
}

/** One stored public image with a thumb; `interrupt(n, run)` runs `run` once, before the n-th step from now. */
async function world() {
    let left = -1;
    let run: (() => Promise<unknown>) | null = null;
    let steps = 0;
    const step = async () => {
        steps += 1;
        if (run && left-- === 0) {
            const now = run;
            run = null;
            await now();
        }
    };
    const pub = memoryBucket(step);
    const priv = memoryBucket(step);
    const rows = new Map<string, FileRecord>();
    const store: FileStore = {
        insert: async (record) => void rows.set(record.id, { ...record }),
        get: async (id) => {
            await step();
            return rows.has(id) ? { ...rows.get(id)! } : null;
        },
        update: async (id, fields) => {
            await step();
            const row = rows.get(id);
            return row ? { ...Object.assign(row, fields) } : null;
        },
        delete: async (id) => {
            await step();
            rows.delete(id);
        },
        usedBytes: async () => 0,
        uploadedBy: async () => [],
    };
    const files = createFiles<object>({
        appId: () => 'app',
        purposes: () => [
            {
                purpose: 'media',
                label: 'Media',
                audience: 'public',
                types: ['image/svg+xml'],
                maxBytes: 4096,
                svg: true,
            },
        ],
        store,
        buckets: () => ({ public: pub, private: priv }),
        quota: () => null,
    });
    const owner = { appId: 'app', userId: 'alice', organizationId: 'org-1' };
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const { id, storageKey } = await files.put({}, { purpose: 'media', owner, file: svg });
    // A thumb beside it, as the Images binding would have made one.
    const thumb = variantKey(storageKey, 'thumb');
    pub.objects.set(thumb, svg);
    rows.get(id)!.variants = { thumb: { key: thumb, width: 160, height: 120, size: svg.length } };
    return {
        files,
        pub,
        priv,
        id,
        keys: [storageKey, thumb].sort(),
        status: () => rows.get(id)?.status,
        interrupt(at: number, what: () => Promise<unknown>) {
            left = at;
            run = what;
        },
        interrupted: () => run === null,
        async stepsOf(what: () => Promise<unknown>) {
            const before = steps;
            await what();
            return steps - before;
        },
    };
}
type World = Awaited<ReturnType<typeof world>>;

const held = (bucket: World['pub']) => [...bucket.objects.keys()].sort();

/** Whole where the row says it is, and nothing public while it is hidden. */
function expectWhole(w: World, at: number) {
    if (w.status() === 'quarantined') {
        expect({ at, public: held(w.pub), private: held(w.priv) }).toEqual({ at, public: [], private: w.keys });
    } else {
        expect({ at, public: held(w.pub) }).toEqual({ at, public: w.keys });
    }
}

describe('the copies of a restored file', () => {
    beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined)); // URLs to purge by hand
    afterEach(() => vi.restoreAllMocks());

    it('go with the file, from both buckets', async () => {
        const { files, pub, priv, id, keys } = await world();
        await files.quarantine({}, id);
        await files.restore({}, id);
        expect(held(pub)).toEqual(keys);
        await files.remove({}, id);
        expect([...held(pub), ...held(priv)]).toEqual([]);
    });

    it('do not add up when the file is quarantined and restored again and again', async () => {
        const { files, pub, priv, id, keys } = await world();
        for (let i = 0; i < 3; i += 1) {
            await files.quarantine({}, id);
            await files.restore({}, id);
        }
        expect(held(pub)).toEqual(keys);
        expect(held(priv).every((key) => keys.includes(key))).toBe(true);
    });

    it('are never the last ones to go: a quarantine before any step of a restore loses nothing', async () => {
        const count = await world().then(async (w) => {
            await w.files.quarantine({}, w.id);
            return w.stepsOf(() => w.files.restore({}, w.id));
        });
        expect(count).toBeGreaterThan(5);
        for (let at = 0; at < count; at += 1) {
            const w = await world();
            await w.files.quarantine({}, w.id);
            w.interrupt(at, () => w.files.quarantine({}, w.id));
            await w.files.restore({}, w.id).catch((error) => expect(error).toMatchObject({ code: 'QUARANTINED' }));
            expect(w.interrupted()).toBe(true);
            expectWhole(w, at);
        }
    });

    it('are never the last ones to go: a restore before any step of a quarantine loses nothing', async () => {
        const count = await world().then(async (w) => {
            await w.files.quarantine({}, w.id);
            await w.files.restore({}, w.id);
            return w.stepsOf(() => w.files.quarantine({}, w.id));
        });
        expect(count).toBeGreaterThan(5);
        for (let at = 0; at < count; at += 1) {
            const w = await world();
            await w.files.quarantine({}, w.id);
            await w.files.restore({}, w.id);
            w.interrupt(at, () => w.files.restore({}, w.id));
            await w.files.quarantine({}, w.id);
            expect(w.interrupted()).toBe(true);
            expectWhole(w, at);
        }
    });
});
