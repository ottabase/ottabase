// @vitest-environment node
import { fileIdFromKey } from '@ottabase/utils/media';
import { describe, expect, it, vi } from 'vitest';
import {
    canChangeFile,
    canModerateFile,
    canReadFile,
    createFiles,
    imageSize,
    servePublicFile,
    signFileToken,
    sniff,
    stripMetadata,
    verifyFileToken,
} from '../server';
import type { FilePurpose, FileRecord, FileStore, FileViewer, FilesBucket } from '../types';
import { FilesError } from '../types';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const bytes = (...parts: Array<number[] | string | Uint8Array>): Uint8Array => {
    const arrays = parts.map((p) => (typeof p === 'string' ? new TextEncoder().encode(p) : Uint8Array.from(p)));
    const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of arrays) {
        out.set(a, o);
        o += a.length;
    }
    return out;
};
const u16be = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u32be = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const u32le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const segment = (marker: number, payload: Uint8Array) => bytes([0xff, marker, ...u16be(payload.length + 2)], payload);
const NUL = String.fromCharCode(0);

/** A big-endian EXIF APP1 with GPS-looking junk and the given Orientation. */
function exifApp1(orientation: number): Uint8Array {
    const ifd = bytes(
        u16be(2),
        [0x01, 0x12, 0x00, 0x03, ...u32be(1), ...u16be(orientation), 0, 0], // Orientation
        [0x88, 0x25, 0x00, 0x04, ...u32be(1), ...u32be(0)], // GPS IFD pointer
        u32be(0),
    );
    return segment(0xe1, bytes(`Exif${NUL}${NUL}`, 'MM', [0x00, 0x2a], u32be(8), ifd, 'GPS 51.5N 0.1W'));
}

function jpeg(orientation: number | null): Uint8Array {
    return bytes(
        [0xff, 0xd8],
        segment(0xe0, bytes(`JFIF${NUL}`, [1, 1, 0, 0, 1, 0, 1, 0, 0])),
        orientation === null ? new Uint8Array() : exifApp1(orientation),
        segment(0xe1, bytes(`http://ns.adobe.com/xap/1.0/${NUL}<x:xmpmeta>secret</x:xmpmeta>`)),
        segment(0xed, bytes(`Photoshop 3.0${NUL}IPTC caption`)),
        segment(0xc0, bytes([8], u16be(30), u16be(40), [1, 1, 0x11, 0])), // 40x30
        segment(0xda, bytes([1, 1, 0, 0, 0x3f, 0])),
        [0x12, 0x34, 0x56],
        [0xff, 0xd9],
    );
}

const pngChunk = (type: string, data: Uint8Array) => bytes(u32be(data.length), type, data, [0, 0, 0, 0]);
const png = (width = 64, height = 48) =>
    bytes(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        pngChunk('IHDR', bytes(u32be(width), u32be(height), [8, 6, 0, 0, 0])),
        pngChunk('tEXt', bytes(`Author${NUL}Jane`)),
        pngChunk('eXIf', bytes('MM', [0, 0x2a])),
        pngChunk('iTXt', bytes(`XML:com.adobe.xmp${NUL}`)),
        pngChunk('IDAT', new Uint8Array(200)), // larger than webp(), so its variants are kept
        pngChunk('IEND', new Uint8Array()),
    );

const riffChunk = (type: string, data: Uint8Array) => bytes(type, u32le(data.length), data, data.length % 2 ? [0] : []);
function webp(): Uint8Array {
    const body = bytes(
        'WEBP',
        riffChunk('VP8X', bytes([0x0c, 0, 0, 0], [99, 0, 0], [49, 0, 0])), // 100x50, EXIF + XMP flags
        riffChunk('VP8 ', bytes([1, 2, 3, 4, 5])),
        riffChunk('EXIF', bytes('MM', [0, 0x2a], 'gps')),
        riffChunk('XMP ', bytes('<x:xmpmeta/>')),
    );
    return bytes('RIFF', u32le(body.length), body);
}

const latin1 = (data: Uint8Array) => new TextDecoder('latin1').decode(data);
const includes = (haystack: Uint8Array, needle: string) => latin1(haystack).includes(needle);

// ─── Sniffing ───────────────────────────────────────────────────────────────

describe('sniff', () => {
    it('reads the real type from magic bytes', () => {
        expect(sniff(jpeg(null))?.mime).toBe('image/jpeg');
        expect(sniff(png())).toEqual({ mime: 'image/png', ext: 'png' });
        expect(sniff(webp())?.mime).toBe('image/webp');
        expect(sniff(bytes('GIF89a', [1, 0, 1, 0]))?.mime).toBe('image/gif');
        expect(sniff(bytes('%PDF-1.7\n'))?.mime).toBe('application/pdf');
        expect(sniff(bytes([0, 0, 1, 0, 1, 0, 16, 16]))?.mime).toBe('image/x-icon');
        expect(sniff(bytes(u32be(24), 'ftypavif', u32be(0), 'mif1avif'))?.mime).toBe('image/avif');
        expect(sniff(bytes(u32be(20), 'ftypisom', u32be(0), 'mp41'))?.mime).toBe('video/mp4');
        expect(sniff(bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84], 'webm'))?.mime).toBe('video/webm');
    });

    it('tells markup apart from plain text, and refuses binary junk', () => {
        expect(sniff(bytes('name,email\nA,a@b.c\n'))?.mime).toBe('text/plain');
        const svg = '<?xml version="1.0"?>\n<!-- logo -->\n<svg xmlns="http://www.w3.org/2000/svg"/>';
        expect(sniff(bytes(svg))?.mime).toBe('image/svg+xml');
        expect(sniff(bytes('<!doctype html><script>alert(1)</script>'))?.mime).toBe('text/html');
        expect(sniff(bytes([0x4d, 0x5a, 0x90, 0x00, 0x03]))).toBeNull(); // a Windows executable
        expect(sniff(bytes([0xc3, 0x28]))).toBeNull(); // invalid UTF-8
    });

    it('reads pixel sizes from the headers', () => {
        expect(imageSize(png(), 'image/png')).toEqual({ width: 64, height: 48 });
        expect(imageSize(jpeg(null), 'image/jpeg')).toEqual({ width: 40, height: 30 });
        expect(imageSize(webp(), 'image/webp')).toEqual({ width: 100, height: 50 });
    });
});

// ─── Metadata stripping ─────────────────────────────────────────────────────

describe('stripMetadata', () => {
    it('drops JPEG Exif, XMP and IPTC but keeps Orientation in a minimal EXIF', () => {
        const { bytes: out, orientation } = stripMetadata(jpeg(6), 'image/jpeg');
        expect(orientation).toBe(6);
        for (const secret of ['GPS', 'xmpmeta', 'IPTC', 'Photoshop']) expect(includes(out, secret)).toBe(false);
        expect(includes(out, 'JFIF')).toBe(true);
        // The minimal EXIF: one IFD entry, tag 0x0112, the value 6.
        const at = latin1(out).indexOf(`Exif${NUL}${NUL}`);
        expect(Array.from(out.subarray(at + 16, at + 28))).toEqual([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0]);
        // The frame header and the scan data survive untouched.
        expect(Array.from(out.subarray(-5))).toEqual([0x12, 0x34, 0x56, 0xff, 0xd9]);
        expect(imageSize(out, 'image/jpeg')).toEqual({ width: 40, height: 30 });
    });

    it('writes no EXIF at all for the upright orientation or none', () => {
        expect(includes(stripMetadata(jpeg(1), 'image/jpeg').bytes, 'Exif')).toBe(false);
        const none = stripMetadata(jpeg(null), 'image/jpeg');
        expect(none.orientation).toBeNull();
        expect(includes(none.bytes, 'Exif')).toBe(false);
    });

    it('drops PNG eXIf and text chunks', () => {
        const out = stripMetadata(png(), 'image/png').bytes;
        for (const chunk of ['tEXt', 'eXIf', 'iTXt', 'Jane']) expect(includes(out, chunk)).toBe(false);
        for (const chunk of ['IHDR', 'IDAT', 'IEND']) expect(includes(out, chunk)).toBe(true);
    });

    it('drops WebP EXIF/XMP chunks, clears their VP8X flags and fixes the RIFF size', () => {
        const out = stripMetadata(webp(), 'image/webp').bytes;
        expect(includes(out, 'EXIF')).toBe(false);
        expect(includes(out, 'XMP ')).toBe(false);
        expect(out[20]! & 0x0c).toBe(0);
        expect(out[4]! | (out[5]! << 8) | (out[6]! << 16)).toBe(out.length - 8);
    });
});

// ─── Keys and tokens ────────────────────────────────────────────────────────

describe('keys', () => {
    it('finds the file id in an original or a variant key', () => {
        const id = 'a'.repeat(32);
        expect(fileIdFromKey(`app/media/${id}.jpg`)).toBe(id);
        expect(fileIdFromKey(`app/media/${id}/thumb.webp`)).toBe(id);
        expect(fileIdFromKey('vault/app/backup/users.ndjson')).toBeNull();
    });
});

describe('signed tokens', () => {
    const secret = 'test-secret-0123456789';
    const exp = Math.floor(Date.now() / 1000) + 60;

    it('opens only the file it was minted for, until it expires', async () => {
        const token = await signFileToken(secret, 'file-1', exp);
        expect(await verifyFileToken(secret, 'file-1', token)).toBe(true);
        expect(await verifyFileToken(secret, 'file-2', token)).toBe(false);
        expect(await verifyFileToken('another-secret-012345', 'file-1', token)).toBe(false);
        expect(await verifyFileToken(secret, 'file-1', token, (exp + 1) * 1000)).toBe(false);
        expect(await verifyFileToken(secret, 'file-1', `${exp + 999}.${token.split('.')[1]}`)).toBe(false);
        expect(await verifyFileToken(secret, 'file-1', 'garbage')).toBe(false);
    });
});

// ─── The service ────────────────────────────────────────────────────────────

interface Stored {
    body: Uint8Array;
    options: { httpMetadata?: Record<string, string> };
}

/** An R2 stand-in: `onlyIf`/`range` given as Headers, as the real binding accepts them. */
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
        async get(key, options) {
            const stored = objects.get(key);
            if (!stored) return null;
            const { onlyIf, range } = (options ?? {}) as { onlyIf?: Headers; range?: Headers };
            const etag = `"etag-${key.length}-${stored.body.length}"`;
            const base = {
                key,
                size: stored.body.length,
                httpEtag: etag,
                uploaded: new Date(0),
                httpMetadata: stored.options.httpMetadata,
                writeHttpMetadata(headers: Headers) {
                    const meta = stored.options.httpMetadata ?? {};
                    if (meta.contentType) headers.set('Content-Type', meta.contentType);
                    if (meta.cacheControl) headers.set('Cache-Control', meta.cacheControl);
                },
            };
            if (onlyIf?.get('if-none-match') === etag) return base as never;
            const match = /^bytes=(\d+)-(\d*)$/.exec(range?.get('range') ?? '');
            if (match) {
                const offset = Number(match[1]);
                const end = match[2] ? Number(match[2]) : stored.body.length - 1;
                if (offset >= stored.body.length) throw new Error('InvalidRange');
                const body = stored.body.slice(offset, end + 1);
                return { ...base, range: { offset, length: end - offset + 1 }, body } as never;
            }
            return { ...base, body: stored.body } as never;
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
        // Copies, as a database returns them.
        get: async (id) => (rows.has(id) ? { ...rows.get(id)! } : null),
        update: async (id, fields) => {
            const row = rows.get(id);
            if (!row) return null;
            Object.assign(row, fields);
            return { ...row };
        },
        delete: async (id) => void rows.delete(id),
        usedBytes: async (owner) =>
            [...rows.values()]
                .filter((r) =>
                    owner.organizationId ? r.organizationId === owner.organizationId : r.userId === owner.userId,
                )
                .reduce((sum, r) => sum + r.fileSize, 0),
        uploadedBy: async (appId, userId, limit) =>
            [...rows.values()].filter((r) => r.appId === appId && r.userId === userId).slice(0, limit),
    };
}

const PURPOSES: FilePurpose[] = [
    {
        purpose: 'media',
        label: 'Media',
        audience: 'public',
        types: ['image/*', 'application/pdf'],
        maxBytes: 4096,
        variants: ['thumb', 'card'],
    },
    {
        purpose: 'attachment',
        label: 'Attachments',
        audience: 'members',
        types: ['image/png', 'text/plain', 'text/csv'],
        maxBytes: 4096,
    },
    { purpose: 'secret', label: 'Private notes', audience: 'owner', types: ['text/plain'], maxBytes: 4096 },
    {
        purpose: 'logo',
        label: 'Logos',
        audience: 'public',
        types: ['image/png', 'image/svg+xml'],
        maxBytes: 4096,
        svg: true,
    },
];

function setup(
    overrides: {
        quota?: number | null;
        images?: boolean;
        secret?: string;
        purge?: (urls: string[]) => boolean;
        origin?: string;
        publicUrl?: string;
    } = {},
) {
    const store = memoryStore();
    const pub = memoryBucket();
    const priv = memoryBucket();
    const transform = vi.fn();
    const output = vi.fn();
    // The binding answers a real WebP (with metadata chunks, which the service strips again).
    const images = {
        input: () => {
            const transformer = {
                transform: (options: { width?: number }) => {
                    transform(options);
                    return transformer;
                },
                output: async (options: unknown) => {
                    output(options);
                    return { response: () => new Response(webp() as BodyInit) };
                },
            };
            return transformer;
        },
    };
    const files = createFiles<object>({
        appId: () => 'app',
        purposes: () => PURPOSES,
        store,
        buckets: () => ({ public: pub, private: priv }),
        images: () => (overrides.images ? (images as never) : null),
        signingSecret: () => overrides.secret,
        quota: () => (overrides.quota === undefined ? null : overrides.quota),
        purge: overrides.purge ? async (_env, urls) => overrides.purge!(urls) : undefined,
        origin: () => overrides.origin,
        publicUrl: () => overrides.publicUrl,
    });
    return { files, store, pub, priv, transform, output };
}

/** The URLs of a file's original and of every size it could have. */
const everyUrl = (url: string) => [
    url,
    ...['thumb', 'card', 'full'].map((variant) => `${url.replace(/\.\w+$/, '')}/${variant}.webp`),
];

const alice = { appId: 'app', userId: 'alice', organizationId: 'org-1' };
const viewer = (userId: string, organizationId: string | null, roles: Partial<FileViewer> = {}): FileViewer => ({
    userId,
    organizationId,
    admin: false,
    platformAdmin: false,
    ...roles,
});
const get = (path: string, headers: Record<string, string> = {}) => new Request(`https://app.test${path}`, { headers });

describe('createFiles().put', () => {
    it('keys by app, purpose and a random id, sniffs the type, strips metadata, never trusts the name', async () => {
        const { files, pub } = setup();
        const file = new File([jpeg(6) as BlobPart], 'holiday.png', { type: 'image/png' });
        const view = await files.put({}, { purpose: 'media', owner: alice, file });

        expect(view.storageKey).toMatch(/^app\/media\/[0-9a-f]{32}\.jpg$/);
        expect(view.id).toBe(fileIdFromKey(view.storageKey));
        expect(view).toMatchObject({
            mimeType: 'image/jpeg',
            extension: 'jpg',
            originalName: 'holiday.png',
            audience: 'public',
        });
        // Orientation 6 turns the 40x30 frame into a 30x40 picture.
        expect([view.width, view.height]).toEqual([30, 40]);
        expect(view.url).toBe(`/api/files/public/${view.storageKey}`);
        const stored = pub.objects.get(view.storageKey)!;
        expect(includes(stored.body, 'GPS')).toBe(false);
        expect(stored.options.httpMetadata).toEqual({
            contentType: 'image/jpeg',
            contentDisposition: 'inline',
            cacheControl: 'public, max-age=31536000, immutable',
        });
    });

    it('routes private audiences to the private bucket with private caching and an attachment disposition', async () => {
        const { files, pub, priv } = setup();
        const view = await files.put(
            {},
            { purpose: 'attachment', owner: alice, file: bytes('a,b\n1,2\n'), name: 'data.csv' },
        );
        expect(pub.objects.size).toBe(0);
        expect(priv.objects.get(view.storageKey)!.options.httpMetadata).toEqual({
            contentType: 'text/csv',
            contentDisposition: 'attachment',
            cacheControl: 'private, no-store',
        });
        expect(view.url).toBe(`/api/files/${view.id}`);
        expect(view.thumbnailUrl).toBe(view.url);
    });

    it('refuses what the allow-list does not name, whatever the browser claims', async () => {
        const { files } = setup();
        const html = new File(['<!doctype html><script>x</script>'], 'cat.png', { type: 'image/png' });
        await expect(files.put({}, { purpose: 'attachment', owner: alice, file: html })).rejects.toMatchObject({
            status: 415,
            code: 'UNSUPPORTED_TYPE',
        });
        const svg = bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>');
        await expect(files.put({}, { purpose: 'media', owner: alice, file: svg })).rejects.toMatchObject({
            status: 415,
        });
        // SVG only where the purpose says svg: true.
        expect((await files.put({}, { purpose: 'logo', owner: alice, file: svg })).mimeType).toBe('image/svg+xml');
        await expect(files.put({}, { purpose: 'nope', owner: alice, file: svg })).rejects.toMatchObject({
            status: 400,
        });
    });

    it('caps bytes while reading a stream', async () => {
        const { files } = setup();
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                controller.enqueue(new Uint8Array(1024).fill(0x61));
            },
        });
        await expect(files.put({}, { purpose: 'attachment', owner: alice, file: stream })).rejects.toMatchObject({
            status: 413,
            code: 'PAYLOAD_TOO_LARGE',
        });
    });

    it('enforces the quota with one sum over the owner', async () => {
        const { files, store } = setup({ quota: 20 });
        await files.put({}, { purpose: 'attachment', owner: alice, file: bytes('0123456789') });
        await expect(
            files.put({}, { purpose: 'attachment', owner: alice, file: bytes('0123456789A') }),
        ).rejects.toMatchObject({ status: 413, code: 'QUOTA_EXCEEDED' });
        // Another organization has its own quota.
        const other = { ...alice, organizationId: 'org-2' };
        await files.put({}, { purpose: 'attachment', owner: other, file: bytes('0123456789') });
        expect(store.rows.size).toBe(2);
    });

    it('renders fixed-width WebP variants through the Images binding, and offers them in a srcset', async () => {
        const { files, pub, transform } = setup({ images: true });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        expect(transform.mock.calls.map(([options]) => options)).toEqual([
            { width: 160, fit: 'scale-down' },
            { width: 640, fit: 'scale-down' },
        ]);
        expect(view.variants?.thumb).toMatchObject({
            key: view.storageKey.replace('.png', '/thumb.webp'),
            width: 160,
            height: 120,
        });
        const thumb = `/api/files/public/${view.variants!.thumb!.key}`;
        const card = `/api/files/public/${view.variants!.card!.key}`;
        expect(view.thumbnailUrl).toBe(thumb);
        expect(view.previewUrl).toBe(card);
        // No full variant was asked for, so the original tops the srcset.
        expect(view.srcSet).toBe(`${thumb} 160w, ${card} 640w, ${view.url} 2000w`);
        expect(pub.objects.get(view.variants!.thumb!.key)!.options.httpMetadata?.contentType).toBe('image/webp');
    });

    it('makes no variant as wide as the original or wider: that would be the original again', async () => {
        const { files, transform } = setup({ images: true });
        const mid = await files.put({}, { purpose: 'media', owner: alice, file: png(500, 300) });
        expect(transform.mock.calls.map(([options]) => options.width)).toEqual([160]);
        expect(Object.keys(mid.variants ?? {})).toEqual(['thumb']);
        expect(mid.previewUrl).toBe(mid.url);

        transform.mockClear();
        const small = await files.put({}, { purpose: 'media', owner: alice, file: png(160, 120) });
        expect(transform).not.toHaveBeenCalled();
        expect(small.variants).toBeNull();
        expect(small.thumbnailUrl).toBe(small.url);
        expect(small.srcSet).toBeNull();
    });

    it('counts what a re-encoded image became, not what was sent', async () => {
        const avif = bytes(u32be(24), 'ftypavif', u32be(0), 'mif1avif');
        const { files, pub } = setup({ images: true, quota: avif.byteLength + 1 });
        await expect(files.put({}, { purpose: 'media', owner: alice, file: avif })).rejects.toMatchObject({
            status: 413,
            code: 'QUOTA_EXCEEDED',
        });
        expect(pub.objects.size).toBe(0);
    });

    it('re-encodes AVIF (whose metadata code cannot strip) to WebP through the binding, and stores only that', async () => {
        const { files, pub, output } = setup({ images: true });
        const avif = bytes(u32be(24), 'ftypavif', u32be(0), 'mif1avif', 'Exif GPS 51.5N');
        const view = await files.put({}, { purpose: 'media', owner: alice, file: avif, name: 'trip.avif' });
        expect(output).toHaveBeenCalledWith({ format: 'image/webp', quality: 90, anim: true });
        expect(view).toMatchObject({ mimeType: 'image/webp', extension: 'webp', originalName: 'trip.avif' });
        expect(view.storageKey).toMatch(/\.webp$/);
        const stored = pub.objects.get(view.storageKey)!.body;
        for (const secret of ['GPS', 'EXIF', 'XMP ', 'ftyp']) expect(includes(stored, secret)).toBe(false);
    });

    it('refuses AVIF without the binding rather than store it with its metadata', async () => {
        const { files, pub } = setup();
        const avif = bytes(u32be(24), 'ftypavif', u32be(0), 'mif1avif');
        await expect(files.put({}, { purpose: 'media', owner: alice, file: avif })).rejects.toMatchObject({
            status: 415,
            message: expect.stringContaining('AVIF'),
        });
        expect(pub.objects.size).toBe(0);
    });

    it('serves raster and video inline, PDFs and everything else as downloads', async () => {
        const { files, pub } = setup();
        const pdf = await files.put({}, { purpose: 'media', owner: alice, file: bytes('%PDF-1.7\n') });
        expect(pub.objects.get(pdf.storageKey)!.options.httpMetadata?.contentDisposition).toBe('attachment');
        const image = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        expect(pub.objects.get(image.storageKey)!.options.httpMetadata?.contentDisposition).toBe('inline');
        const res = (await servePublicFile(pub, get('/x'), pdf.storageKey))!;
        expect(res.headers.get('Content-Disposition')).toMatch(/^attachment;/);
    });

    it('without the binding stores no variants and every URL is the original', async () => {
        const { files } = setup();
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        expect(view.variants).toBeNull();
        expect(view.thumbnailUrl).toBe(view.url);
    });
});

describe('a bucket that stores the object and then fails', () => {
    /** The answer is lost: the bucket keeps the object, the caller gets an error. */
    function loseAnswer(bucket: FilesBucket, lost: (key: string) => boolean) {
        const put = bucket.put.bind(bucket);
        bucket.put = async (key, ...rest) => {
            const stored = await put(key, ...rest);
            if (lost(key)) throw new Error('the answer was lost');
            return stored;
        };
        return () => void (bucket.put = put);
    }

    it('leaves no original behind when the upload is refused', async () => {
        const { files, pub, store } = setup();
        loseAnswer(pub, () => true);
        await expect(files.put({}, { purpose: 'media', owner: alice, file: png() })).rejects.toThrow('lost');
        expect(store.rows.size).toBe(0);
        expect(pub.objects.size).toBe(0);
    });

    it('keeps the upload without the variant, and leaves no copy of that variant', async () => {
        const { files, pub } = setup({ images: true });
        loseAnswer(pub, (key) => key.endsWith('/thumb.webp'));
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        expect(Object.keys(view.variants!)).toEqual(['card']);
        expect([...pub.objects.keys()].sort()).toEqual([view.storageKey, view.variants!.card!.key].sort());
        expect(await files.remove({}, view.id)).toBe(true);
        expect(pub.objects.size).toBe(0);
    });

    it('cleans up a variant with the rest when its own cleanup failed and the row could not be written', async () => {
        const { files, pub, store } = setup({ images: true });
        loseAnswer(pub, (key) => key.endsWith('/thumb.webp'));
        const remove = pub.delete.bind(pub);
        pub.delete = async (keys) => {
            if (!Array.isArray(keys)) throw new Error('the bucket is down');
            return remove(keys);
        };
        store.insert = async () => {
            throw new Error('no row');
        };
        await expect(files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) })).rejects.toThrow(
            'no row',
        );
        expect(pub.objects.size).toBe(0);
    });

    it.each(['quarantine', 'restore'] as const)(
        'removes both copies of a file whose %s stopped halfway',
        async (step) => {
            const { files, pub, priv, store } = setup({ images: true });
            const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
            if (step === 'restore') await files.quarantine({}, view.id);
            const works = loseAnswer(step === 'quarantine' ? priv : pub, (key) => key.endsWith('/thumb.webp'));
            // A failed restore takes its public copies back; here that fails too, so both copies stay.
            const clear = pub.delete;
            pub.delete = async () => {
                throw new Error('the bucket is down');
            };
            await expect(files[step]({}, view.id)).rejects.toThrow('lost');
            works();
            pub.delete = clear;
            expect(pub.objects.has(view.storageKey) && priv.objects.has(view.storageKey)).toBe(true);
            expect(await files.removeOwned({}, { appId: 'app', userId: 'alice' })).toBe(1);
            expect([...pub.objects.keys(), ...priv.objects.keys()]).toEqual([]);
            expect(store.rows.size).toBe(0);
        },
    );

    it('leaves no copy of a variant whose own cleanup failed, once the file is quarantined and deleted', async () => {
        const { files, pub, priv } = setup({ images: true });
        const works = loseAnswer(pub, (key) => key.endsWith('/thumb.webp'));
        const remove = pub.delete.bind(pub);
        pub.delete = async () => {
            throw new Error('the bucket is down');
        };
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        works();
        pub.delete = remove;
        expect(view.variants?.thumb).toBeUndefined();
        await files.quarantine({}, view.id);
        expect([...pub.objects.keys()]).toEqual([]); // nothing of it stays public
        await files.remove({}, view.id);
        expect([...priv.objects.keys()]).toEqual([]);
    });

    it('leaves neither a row nor an object when the answer to the row is lost', async () => {
        const { files, pub, store } = setup();
        const insert = store.insert;
        store.insert = async (record) => {
            await insert(record);
            throw new Error('the answer was lost');
        };
        await expect(files.put({}, { purpose: 'media', owner: alice, file: png() })).rejects.toThrow('lost');
        expect(store.rows.size).toBe(0);
        expect(pub.objects.size).toBe(0);
    });

    it('keeps a file whole when the other bucket fails during its delete', async () => {
        const { files, pub, priv, store } = setup();
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        priv.delete = async () => {
            throw new Error('the bucket is down');
        };
        await expect(files.remove({}, view.id)).rejects.toThrow('down');
        expect(store.rows.has(view.id)).toBe(true);
        expect(pub.objects.has(view.storageKey)).toBe(true);
    });

    it.each(['quarantine', 'restore'] as const)('leaves no object of a file deleted during its %s', async (step) => {
        const { files, pub, priv } = setup();
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        if (step === 'restore') await files.quarantine({}, view.id);
        const to = step === 'quarantine' ? priv : pub;
        const put = to.put.bind(to);
        to.put = async (...args) => {
            await files.remove({}, view.id);
            return put(...args);
        };
        expect(await files[step]({}, view.id)).toBeNull();
        expect([...pub.objects.keys(), ...priv.objects.keys()]).toEqual([]);
    });

    it.each(['quarantine', 'restore'] as const)(
        'leaves no object when a whole %s happens in the middle of a delete',
        async (step) => {
            const { files, pub, priv, store } = setup();
            const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
            if (step === 'restore') await files.quarantine({}, view.id);
            // The delete clears the bucket the file is not in first; the move finishes right after.
            const other = step === 'quarantine' ? priv : pub;
            const remove = other.delete.bind(other);
            other.delete = async (keys) => {
                other.delete = remove;
                await remove(keys);
                await files[step]({}, view.id);
            };
            expect(await files.remove({}, view.id)).toBe(true);
            expect(store.rows.size).toBe(0);
            expect([...pub.objects.keys(), ...priv.objects.keys()]).toEqual([]);
        },
    );

    it('removes a public file where no private bucket is set up', async () => {
        const store = memoryStore();
        const pub = memoryBucket();
        const files = createFiles<object>({
            appId: () => 'app',
            purposes: () => PURPOSES,
            store,
            buckets: () => ({ public: pub }),
        });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        expect((await files.restore({}, view.id))!.status).toBe('ready'); // nothing to restore
        expect(await files.remove({}, view.id)).toBe(true);
        expect(pub.objects.size).toBe(0);
    });
});

describe('createFiles().read', () => {
    async function stored(purpose: string) {
        const context = setup({ secret: 'test-secret-0123456789', images: true });
        const file = purpose === 'media' ? png() : bytes('hello world');
        const view = await context.files.put({}, { purpose, owner: alice, file });
        return { ...context, view };
    }

    it('redirects public files (and their variants) to the public URL', async () => {
        const { files, view } = await stored('media');
        const res = await files.read({}, get(`/api/files/${view.id}`), { id: view.id, viewer: null });
        expect(res.status).toBe(302);
        expect(res.headers.get('Location')).toBe(view.url);
        const thumb = await files.read({}, get(''), { id: view.id, variant: 'thumb', viewer: null });
        expect(thumb.headers.get('Location')).toBe(view.thumbnailUrl);
    });

    it('serves members files to the same organization only', async () => {
        const { files, view } = await stored('attachment');
        const read = (who: FileViewer | null) => files.read({}, get(''), { id: view.id, viewer: who });
        expect((await read(viewer('bob', 'org-1'))).status).toBe(200);
        await expect(read(viewer('eve', 'org-2'))).rejects.toMatchObject({ status: 403 });
        await expect(read(null)).rejects.toMatchObject({ status: 401 });
        expect((await read(viewer('root', null, { platformAdmin: true }))).status).toBe(200);
    });

    it('serves owner files to the uploader and admins of the organization only', async () => {
        const { files, view } = await stored('secret');
        const read = (who: FileViewer) => files.read({}, get(''), { id: view.id, viewer: who });
        expect((await read(viewer('alice', 'org-1'))).status).toBe(200);
        await expect(read(viewer('bob', 'org-1'))).rejects.toBeInstanceOf(FilesError);
        expect((await read(viewer('carol', 'org-1', { admin: true }))).status).toBe(200);
        await expect(read(viewer('dave', 'org-2', { admin: true }))).rejects.toMatchObject({ status: 403 });
    });

    it('accepts a signed token instead of a session, and refuses tokens when no secret is set', async () => {
        const { files, view } = await stored('secret');
        const url = new URL(await files.signedUrl({}, view.id), 'https://app.test');
        const token = url.searchParams.get('t');
        const res = await files.read({}, get(url.pathname), { id: view.id, viewer: null, token });
        expect(res.status).toBe(200);
        expect(await res.text()).toBe('hello world');

        const unsigned = setup();
        const other = await unsigned.files.put({}, { purpose: 'secret', owner: alice, file: bytes('x') });
        await expect(unsigned.files.signedUrl({}, other.id)).rejects.toMatchObject({ code: 'SIGNING_UNAVAILABLE' });
        await expect(unsigned.files.read({}, get(''), { id: other.id, viewer: null, token })).rejects.toMatchObject({
            status: 401,
        });
    });

    it('answers ranges, revalidates with ETag, and caches privately', async () => {
        const { files, view } = await stored('secret');
        const me = viewer('alice', 'org-1');
        const full = await files.read({}, get(''), { id: view.id, viewer: me });
        expect(full.headers.get('Cache-Control')).toBe('private, no-cache');
        expect(full.headers.get('Content-Disposition')).toBe('attachment; filename="file"');
        const partial = await files.read({}, get('', { range: 'bytes=0-4' }), { id: view.id, viewer: me });
        expect(partial.status).toBe(206);
        expect(partial.headers.get('Content-Range')).toBe('bytes 0-4/11');
        expect(await partial.text()).toBe('hello');
        const etag = full.headers.get('ETag')!;
        const cached = await files.read({}, get('', { 'if-none-match': etag }), { id: view.id, viewer: me });
        expect(cached.status).toBe(304);
    });

    it('refuses quarantined files and unknown variants', async () => {
        const { files, store, view } = await stored('media');
        await expect(files.read({}, get(''), { id: view.id, variant: 'huge', viewer: null })).rejects.toMatchObject({
            status: 404,
        });
        store.rows.get(view.id)!.status = 'quarantined';
        await expect(files.read({}, get(''), { id: view.id, viewer: null })).rejects.toMatchObject({ status: 404 });
    });
});

describe('servePublicFile', () => {
    it('serves immutable, unsniffed, sandboxed bytes with 304 and Range, and refuses odd keys', async () => {
        const bucket = memoryBucket();
        await bucket.put('app/media/a.svg', bytes('<svg/>'), { httpMetadata: { contentType: 'image/svg+xml' } });
        await bucket.put('app/media/b.png', png(), { httpMetadata: { contentType: 'image/png' } });
        const serve = (key: string, headers?: Record<string, string>) =>
            servePublicFile(bucket, get('/x', headers), key);

        const svg = (await serve('app/media/a.svg'))!;
        expect(svg.headers.get('X-Content-Type-Options')).toBe('nosniff');
        expect(svg.headers.get('Content-Security-Policy')).toBe("sandbox; default-src 'none'");
        expect(svg.headers.get('Content-Disposition')).toBe('attachment; filename="a.svg"');
        expect(svg.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');

        const image = (await serve('app/media/b.png'))!;
        expect(image.headers.get('Content-Disposition')).toBe('inline; filename="b.png"');
        expect((await serve('app/media/b.png', { 'if-none-match': image.headers.get('ETag')! }))!.status).toBe(304);
        expect((await serve('app/media/b.png', { range: 'bytes=1-3' }))!.status).toBe(206);
        expect((await serve('app/media/b.png', { range: 'bytes=9999-' }))!.status).toBe(416);
        const head = (await servePublicFile(
            bucket,
            new Request('https://app.test/x', { method: 'HEAD' }),
            'app/media/b.png',
        ))!;
        expect(head.status).toBe(200);
        expect(head.body).toBeNull();

        expect(await serve('app/../vault/x')).toBeNull();
        expect(await serve('app/media/missing.png')).toBeNull();
    });
});

describe('createFiles() housekeeping', () => {
    it('updates text fields, removes a file with its variants, and removes everything a user uploaded', async () => {
        const { files, pub, store } = setup({ images: true });
        const a = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        await files.put({}, { purpose: 'media', owner: alice, file: png() });
        await files.put({}, { purpose: 'media', owner: { ...alice, userId: 'bob' }, file: png() });

        expect(await files.update({}, a.id, { title: '  Hero  ', caption: '' })).toMatchObject({
            title: 'Hero',
            caption: null,
        });
        expect(await files.remove({}, a.id)).toBe(true);
        expect([...pub.objects.keys()].some((key) => key.includes(a.id))).toBe(false);
        expect(await files.removeOwned({}, { appId: 'app', userId: 'alice' })).toBe(1);
        expect([...store.rows.values()].map((r) => r.userId)).toEqual(['bob']);
        expect(files.keyOf({}, `/api/files/public/${a.storageKey}?v=1`)).toBe(a.storageKey);
        expect(files.keyOf({}, 'https://elsewhere.test/x.png')).toBeNull();
    });

    it('lets the uploader and admins change a file, nobody else', () => {
        const record = { audience: 'members', userId: 'alice', organizationId: 'org-1' } as FileRecord;
        expect(canChangeFile(record, viewer('alice', 'org-1'))).toBe(true);
        expect(canChangeFile(record, viewer('bob', 'org-1'))).toBe(false);
        expect(canChangeFile(record, viewer('carol', 'org-1', { admin: true }))).toBe(true);
        expect(canReadFile(record, viewer('bob', 'org-1'))).toBe(true);
        expect(canReadFile({ ...record, organizationId: null }, viewer('bob', null))).toBe(false);
    });
});

describe('createFiles().quarantine', () => {
    it('moves a public file and its variants to the private bucket under the same keys, and purges its URLs', async () => {
        const purge = vi.fn(() => true);
        const { files, pub, priv } = setup({ images: true, purge, origin: 'https://app.test' });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        const keys = [view.storageKey, view.variants!.thumb!.key, view.variants!.card!.key];

        const result = (await files.quarantine({}, view.id, { origin: 'https://app.test' }))!;
        expect(result.file.status).toBe('quarantined');
        expect(result.purge).toBe('purged');
        // Every size it could have, also the one this purpose does not make.
        expect(purge).toHaveBeenCalledWith(everyUrl(view.url!));
        for (const key of keys) {
            expect(pub.objects.has(key)).toBe(false);
            expect(priv.objects.has(key)).toBe(true);
        }
        // Metadata travels with the bytes.
        expect(priv.objects.get(view.storageKey)!.options.httpMetadata?.contentType).toBe('image/png');
        // No read path serves it: not by key, not by id.
        await expect(files.servePublic({}, get('/x'), view.storageKey)).rejects.toMatchObject({ status: 404 });
        await expect(files.read({}, get('/x'), { id: view.id, viewer: null })).rejects.toMatchObject({ status: 404 });
        // A second quarantine moves nothing, and purges again.
        expect((await files.quarantine({}, view.id, { origin: 'https://app.test' }))!).toMatchObject({
            purge: 'purged',
            file: { status: 'quarantined' },
        });
        expect([...priv.objects.keys()].sort()).toEqual([...keys].sort());

        const restored = (await files.restore({}, view.id))!;
        expect(restored.status).toBe('ready');
        for (const key of keys) expect(pub.objects.has(key)).toBe(true);
        expect((await files.read({}, get('/x'), { id: view.id, viewer: null })).status).toBe(302);
        // The private copies stay as long as the file does, and go with it.
        expect([...priv.objects.keys()].sort()).toEqual([...keys].sort());
        await files.remove({}, view.id);
        expect(pub.objects.size + priv.objects.size).toBe(0);
    });

    it('purges a size that was stored but never recorded', async () => {
        const purge = vi.fn((_urls: string[]) => true);
        const { files, pub } = setup({ images: true, purge, origin: 'https://app.test' });
        const { put, delete: clear } = pub;
        // The thumb is stored, but both its put and its clean-up report an error.
        pub.put = async (key, ...rest) => {
            const stored = await put(key, ...rest);
            if (key.endsWith('/thumb.webp')) throw new Error('the answer was lost');
            return stored;
        };
        pub.delete = async () => {
            throw new Error('the bucket is down');
        };
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        Object.assign(pub, { put, delete: clear });
        const thumb = [...pub.objects.keys()].find((key) => key.endsWith('/thumb.webp'))!;
        expect(view.variants?.thumb).toBeUndefined();

        const result = (await files.quarantine({}, view.id))!;
        expect(pub.objects.size).toBe(0);
        expect(purge.mock.calls[0][0]).toContain(`https://app.test/api/files/public/${thumb}`);
        expect(result.urls).toContain(`https://app.test/api/files/public/${thumb}`);
    });

    it('purges the URLs also when clearing the public bucket reports an error', async () => {
        const purge = vi.fn(() => true);
        const { files, pub, store } = setup({ images: true, purge, origin: 'https://app.test' });
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        const clear = pub.delete;
        pub.delete = async (keys) => {
            pub.delete = clear;
            await clear(keys);
            throw new Error('the answer was lost');
        };
        await expect(files.quarantine({}, view.id)).rejects.toThrow('lost');
        expect(pub.objects.size).toBe(0);
        expect(purge).toHaveBeenCalledTimes(1);
        // The row was not reached, so it can be quarantined again.
        expect(store.rows.get(view.id)!.status).toBe('ready');
        expect((await files.quarantine({}, view.id))!.file.status).toBe('quarantined');
    });

    it('purges nothing where no private bucket is set up, because nothing was moved', async () => {
        const purge = vi.fn(() => true);
        const world = setup();
        const files = createFiles<object>({
            appId: () => 'app',
            purposes: () => PURPOSES,
            store: world.store,
            buckets: () => ({ public: world.pub, private: null }),
            purge: async () => purge(),
        });
        const view = await world.files.put({}, { purpose: 'media', owner: alice, file: png() });
        await expect(files.quarantine({}, view.id)).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' });
        expect(world.pub.objects.has(view.storageKey)).toBe(true);
        expect(purge).not.toHaveBeenCalled();
    });

    it('says the URLs need purging by hand when no purge is configured (or the base is relative)', async () => {
        const { files } = setup();
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        const result = (await files.quarantine({}, view.id))!;
        expect(result).toMatchObject({ purge: 'manual', urls: everyUrl(`/api/files/public/${view.storageKey}`) });
    });

    it('quarantines a private file in place, and a delete then removes it from wherever it sits', async () => {
        const { files, pub, priv, store } = setup({ images: true });
        const secret = await files.put({}, { purpose: 'secret', owner: alice, file: bytes('hi') });
        expect((await files.quarantine({}, secret.id))!).toMatchObject({ purge: 'none', urls: [] });
        expect(priv.objects.has(secret.storageKey)).toBe(true);
        await expect(
            files.read({}, get('/x'), { id: secret.id, viewer: viewer('alice', 'org-1') }),
        ).rejects.toMatchObject({ status: 404 });

        const media = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        await files.quarantine({}, media.id);
        expect(await files.remove({}, media.id)).toBe(true);
        expect([...pub.objects.keys(), ...priv.objects.keys()].some((key) => key.includes(media.id))).toBe(false);
        expect(store.rows.has(media.id)).toBe(false);
    });

    it('lets only admins of the file’s organization, and platform admins, moderate', () => {
        const record = { audience: 'public', userId: 'alice', organizationId: 'org-1' } as FileRecord;
        expect(canModerateFile(record, viewer('alice', 'org-1'))).toBe(false);
        expect(canModerateFile(record, viewer('carol', 'org-1', { admin: true }))).toBe(true);
        expect(canModerateFile(record, viewer('dave', 'org-2', { admin: true }))).toBe(false);
        expect(canModerateFile(record, viewer('root', null, { platformAdmin: true }))).toBe(true);
    });
});

describe('a restore that fails', () => {
    const down = async (): Promise<never> => {
        throw new Error('the bucket is down');
    };

    /** A quarantined image with its variants, in a service whose purge is recorded. */
    async function quarantined() {
        const purge = vi.fn(() => true);
        const world = setup({ images: true, purge, origin: 'https://app.test' });
        const { files, store } = world;
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        const keys = [view.storageKey, view.variants!.thumb!.key, view.variants!.card!.key].sort();
        await files.quarantine({}, view.id);
        purge.mockClear();
        return { ...world, purge, view, keys, row: () => store.rows.get(view.id)! };
    }
    type World = Awaited<ReturnType<typeof quarantined>>;

    /** Hidden and whole: nothing public, every object in the private bucket, and the row says so. */
    function expectHidden({ pub, priv, keys, row }: World) {
        expect([...pub.objects.keys()]).toEqual([]);
        expect([...priv.objects.keys()].sort()).toEqual(keys);
        expect(row().status).toBe('quarantined');
    }

    it.each<[string, (world: World) => void]>([
        [
            'a copy fails after an earlier one went through',
            ({ pub }) => {
                const put = pub.put;
                pub.put = async (key, ...rest) => (key.endsWith('/thumb.webp') ? down() : put(key, ...rest));
            },
        ],
        [
            'a copy is stored but its answer is lost',
            ({ pub }) => {
                const put = pub.put;
                pub.put = async (...args) => {
                    await put(...args);
                    return down();
                };
            },
        ],
        [
            'the row cannot be written',
            ({ store }) => {
                const update = store.update;
                store.update = async () => {
                    store.update = update;
                    throw new Error('the bucket is down');
                };
            },
        ],
        [
            'the row is written but its answer is lost',
            ({ store }) => {
                const update = store.update;
                store.update = async (...args) => {
                    store.update = update;
                    await update(...args);
                    throw new Error('the bucket is down');
                };
            },
        ],
    ])('leaves nothing public when %s, and can be tried again', async (_case, breakIt) => {
        const world = await quarantined();
        const { files, pub, store, view, keys, row, purge } = world;
        const works = { put: pub.put, update: store.update };
        breakIt(world);
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        expectHidden(world);
        // What was public for a moment may be in the cache for a year.
        expect(purge).toHaveBeenCalledTimes(1);

        pub.put = works.put;
        store.update = works.update;
        expect((await files.restore({}, view.id))!.status).toBe('ready');
        expect([...pub.objects.keys()].sort()).toEqual(keys);
        expect(row().status).toBe('ready');
    });

    it('keeps the bytes when the public copy is the only one', async () => {
        const world = await quarantined();
        const { files, store, pub, priv, view } = world;
        // What a restore of an earlier version could leave: moved out, but the row never changed.
        for (const [key, stored] of priv.objects) pub.objects.set(key, stored);
        priv.objects.clear();
        const update = store.update;
        store.update = async () => {
            store.update = update;
            throw new Error('the row is locked');
        };
        await expect(files.restore({}, view.id)).rejects.toThrow('locked');
        expectHidden(world);
        expect(world.purge).toHaveBeenCalledTimes(1);
    });

    it('is never public while the row says quarantined, wherever it stops', async () => {
        const world = await quarantined();
        const { files, pub, view, keys, row } = world;
        const put = pub.put;
        const seen: string[] = [];
        pub.put = async (...args) => {
            seen.push(row().status);
            return put(...args);
        };
        await files.restore({}, view.id);
        expect(seen).toEqual(keys.map(() => 'ready'));
    });

    it('purges, or logs the URLs to purge, when the row cannot be written during the undo either', async () => {
        const world = await quarantined();
        const { files, store, pub, priv, purge, view, keys } = world;
        const update = store.update;
        const put = pub.put;
        // The first copy goes out, then both the bucket and the database go away.
        pub.put = async (...args) => {
            await put(...args);
            store.update = down;
            return down();
        };
        purge.mockReturnValue(false);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        expect([...pub.objects.keys()]).toEqual([]);
        expect([...priv.objects.keys()].sort()).toEqual(keys);
        const logged = warn.mock.calls.map(([line]) => JSON.parse(String(line)));
        warn.mockRestore();
        expect(logged.map((line) => line.event)).toEqual(['files_purge_needed', 'files_restore_undo_failed']);
        expect(logged[0].urls).toContain(view.url);
        store.update = update;
        expect((await files.quarantine({}, view.id))!.file.status).toBe('quarantined');
    });

    it('is cleaned up by another quarantine when the undo failed as well', async () => {
        const world = await quarantined();
        const { files, pub, purge, view } = world;
        const works = { put: pub.put, delete: pub.delete };
        pub.put = async (key, ...rest) => (key.endsWith('/thumb.webp') ? down() : works.put(key, ...rest));
        pub.delete = async () => {
            throw new Error('the undo failed');
        };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        // The first error is the one reported.
        await expect(files.restore({}, view.id)).rejects.toThrow('the bucket is down');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('files_restore_undo_failed'));
        warn.mockRestore();
        expect(pub.objects.has(view.storageKey)).toBe(true);

        // The failed undo purged once. The file was still public, so the next one has to purge again.
        expect(purge).toHaveBeenCalledTimes(1);

        Object.assign(pub, works);
        const again = (await files.quarantine({}, view.id))!;
        expect(again.purge).toBe('purged');
        expect(again.urls).toContain(view.url);
        expect(purge).toHaveBeenCalledTimes(2);
        expectHidden(world);
    });

    it('serves the file again when it is retried after the public bucket was down', async () => {
        const world = await quarantined();
        const { files, pub, view, keys, row } = world;
        const works = { put: pub.put, get: pub.get, delete: pub.delete };
        Object.assign(pub, { put: down, get: down, delete: down });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        warn.mockRestore();
        Object.assign(pub, works);
        expect((await files.restore({}, view.id))!.status).toBe('ready');
        expect([...pub.objects.keys()].sort()).toEqual(keys);
        expect(row().status).toBe('ready');
    });

    it('leaves a ready file as it is when repairing it fails', async () => {
        const world = await quarantined();
        const { files, pub, view, keys, row } = world;
        await files.restore({}, view.id);
        const put = pub.put;
        pub.put = down;
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        pub.put = put;
        expect([...pub.objects.keys()].sort()).toEqual(keys);
        expect(row().status).toBe('ready');
    });

    it('leaves no copy when the ready file it was repairing is deleted meanwhile', async () => {
        const world = await quarantined();
        const { files, pub, priv, view } = world;
        await files.restore({}, view.id);
        const put = pub.put;
        pub.put = async (...args) => {
            await files.remove({}, view.id);
            await put(...args);
            return down();
        };
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        expect([...pub.objects.keys(), ...priv.objects.keys()]).toEqual([]);
    });

    it('hides a ready file it was repairing when that was quarantined meanwhile', async () => {
        const world = await quarantined();
        const { files, pub, view } = world;
        await files.restore({}, view.id);
        const put = pub.put;
        let first = true;
        pub.put = async (...args) => {
            if (first) {
                first = false;
                await files.quarantine({}, view.id);
            }
            await put(...args);
            return down();
        };
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        expectHidden(world);
    });

    it('hides a file it was repairing when it cannot tell whether that was quarantined meanwhile', async () => {
        const world = await quarantined();
        const { files, store, pub, purge, view } = world;
        await files.restore({}, view.id);
        const works = { put: pub.put, get: store.get };
        let puts = 0;
        pub.put = async (...args) => {
            puts += 1;
            if (puts === 2) {
                await files.quarantine({}, view.id);
                purge.mockClear();
                store.get = down; // and the database cannot be read from here on
            }
            return works.put(...args);
        };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        await expect(files.restore({}, view.id)).rejects.toThrow('down');
        warn.mockRestore();
        store.get = works.get;
        expect(purge).toHaveBeenCalledTimes(1);
        expectHidden(world);
    });

    it('leaves no private copy when the file is deleted while a quarantine clears it', async () => {
        const world = await quarantined();
        const { files, store, pub, priv, view } = world;
        const update = store.update;
        store.update = async (...args) => {
            store.update = update;
            await files.restore({}, view.id);
            const row = await update(...args);
            // The delete finishes between the two halves of the second clear.
            const put = priv.put;
            priv.put = async (...rest) => {
                priv.put = put;
                await files.remove({}, view.id);
                return put(...rest);
            };
            return row;
        };
        expect(await files.quarantine({}, view.id)).toBeNull();
        expect([...pub.objects.keys(), ...priv.objects.keys()]).toEqual([]);
    });

    it('stays quarantined when a restore finishes between its status and its second clear', async () => {
        const world = await quarantined();
        const { files, store, view } = world;
        await files.restore({}, view.id);
        const update = store.update;
        store.update = async (id, fields) => {
            const saved = await update(id, fields);
            if (fields.status === 'quarantined') {
                store.update = update;
                await files.restore({}, id);
            }
            return saved;
        };
        expect((await files.quarantine({}, view.id))!.file.status).toBe('quarantined');
        expectHidden(world);
    });

    it('stays quarantined when a second restore finishes just before the status is written again', async () => {
        const world = await quarantined();
        const { files, store, view } = world;
        await files.restore({}, view.id);
        const update = store.update;
        let restores = 0;
        store.update = async (id, fields) => {
            // The first right after the status, the second right before it is written again.
            if (fields.status === 'quarantined' && restores === 1) {
                restores = 2;
                await files.restore({}, id);
            }
            const saved = await update(id, fields);
            if (fields.status === 'quarantined' && restores === 0) {
                restores = 1;
                await files.restore({}, id);
            }
            return saved;
        };
        expect((await files.quarantine({}, view.id))!.file.status).toBe('quarantined');
        expect(restores).toBe(2);
        expectHidden(world);
    });

    it('gives up with 409 when a restore lands every time', async () => {
        const world = await quarantined();
        const { files, store, view } = world;
        await files.restore({}, view.id);
        const update = store.update;
        store.update = async (id, fields) => {
            const saved = await update(id, fields);
            if (fields.status === 'quarantined') await files.restore({}, id);
            return saved;
        };
        await expect(files.quarantine({}, view.id)).rejects.toMatchObject({ status: 409, code: 'RESTORED' });
        store.update = update;
        expect((await files.quarantine({}, view.id))!.file.status).toBe('quarantined');
        expectHidden(world);
    });

    it('purges what an overlapping restore made public for a moment', async () => {
        const world = await quarantined();
        const { files, pub, purge, view } = world;
        const clear = pub.delete;
        // The restore finishes after the quarantine looked and before it deletes.
        pub.delete = async (keys) => {
            pub.delete = clear;
            await files.restore({}, view.id);
            return clear(keys);
        };
        expect((await files.quarantine({}, view.id))!.purge).toBe('purged');
        expect(purge).toHaveBeenCalledTimes(1);
        expectHidden(world);
    });

    it('gives way to a quarantine that runs in the middle, and says so', async () => {
        const world = await quarantined();
        const { files, pub, view, keys } = world;
        const put = pub.put;
        pub.put = async (key, ...rest) => {
            const stored = await put(key, ...rest);
            if (key.endsWith('/thumb.webp')) await files.quarantine({}, view.id);
            return stored;
        };
        await expect(files.restore({}, view.id)).rejects.toMatchObject({ status: 409, code: 'QUARANTINED' });
        expectHidden(world);

        pub.put = put;
        await files.restore({}, view.id);
        expect([...pub.objects.keys()].sort()).toEqual(keys);
    });

    it('leaves nothing public when a whole restore runs inside a quarantine', async () => {
        const world = await quarantined();
        const { files, store, purge, view } = world;
        const update = store.update;
        store.update = async (...args) => {
            store.update = update;
            await files.restore({}, view.id);
            return update(...args);
        };
        // It was public for a moment, so this quarantine has something to purge.
        expect((await files.quarantine({}, view.id))!.purge).toBe('purged');
        expect(purge).toHaveBeenCalledTimes(1);
        expectHidden(world);
    });
});

describe('what goes to the logs', () => {
    it('never has the secrets an error carries', async () => {
        const { files, store, pub } = setup({ images: true });
        const refuse = async (): Promise<never> => {
            throw new Error('refused, Authorization: Bearer abc.def.ghi token=not-for-the-logs');
        };
        const works = { put: pub.put, update: store.update };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        // A size that cannot be stored, then a restore whose undo fails as well.
        pub.put = async (key, ...rest) => (key.endsWith('/thumb.webp') ? refuse() : works.put(key, ...rest));
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png(2000, 1500) });
        pub.put = works.put;
        await files.quarantine({}, view.id);
        store.update = refuse;
        await expect(files.restore({}, view.id)).rejects.toThrow('refused');
        const lines = warn.mock.calls.map(([line]) => String(line));
        warn.mockRestore();
        const failures = lines.map((line) => JSON.parse(line)).filter((line) => line.error);
        expect(failures.map((line) => line.event)).toEqual(['files_variant_failed', 'files_restore_undo_failed']);
        for (const { error } of failures) expect(error.message).toContain('refused');
        expect(lines.join()).not.toMatch(/abc\.def|not-for-the-logs/);
    });
});

describe('createFiles() absolute URLs', () => {
    it('resolves the default (relative) public base against the app origin, for views, url() and signed links', async () => {
        const { files } = setup({ origin: 'https://app.test/some/path', secret: 'test-secret-0123456789' });
        expect(files.publicBase({})).toBe('https://app.test/api/files/public');
        const view = await files.put({}, { purpose: 'media', owner: alice, file: png() });
        expect(view.url).toBe(`https://app.test/api/files/public/${view.storageKey}`);
        expect(files.url({}, 'app/brand-asset/x.svg')).toBe('https://app.test/api/files/public/app/brand-asset/x.svg');
        const secret = await files.put({}, { purpose: 'secret', owner: alice, file: bytes('x') });
        expect(await files.signedUrl({}, secret.id)).toMatch(
            new RegExp(`^https://app\\.test/api/files/${secret.id}\\?t=`),
        );
        // A quarantine's purge list is absolute without a request origin.
        expect((await files.quarantine({}, view.id))!.urls).toEqual(everyUrl(view.url!));
    });

    it('keeps an absolute R2_PUBLIC_URL (a custom domain) as it is, and stays relative with no origin known', async () => {
        expect(setup({ origin: 'https://app.test', publicUrl: 'https://files.cdn.test/' }).files.publicBase({})).toBe(
            'https://files.cdn.test',
        );
        expect(setup().files.publicBase({})).toBe('/api/files/public');
        expect(setup({ origin: 'not a url' }).files.publicBase({})).toBe('/api/files/public');
    });

    it('recognises its own keys in the relative and the absolute spelling, and nobody else’s', () => {
        const { files } = setup({ origin: 'https://app.test' });
        const key = 'app/share-image/' + 'a'.repeat(32) + '.png';
        expect(files.keyOf({}, `/api/files/public/${key}`)).toBe(key);
        expect(files.keyOf({}, `https://app.test/api/files/public/${key}?v=2`)).toBe(key);
        expect(files.keyOf({}, `https://evil.test/api/files/public/${key}`)).toBeNull();
        expect(files.keyOf({}, '/api/files/public/../vault/x')).toBeNull();
    });
});
