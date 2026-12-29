// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The model API reads its filters from the address, where every value is text, and from JSON, where a date is text.
// Each value has to be compared as the type its column stores: SQLite sorts every number before every text, so a date
// left as text is "after" every row, and any text that is not empty counts as true for a yes/no column.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let session = '';
let ipCounter = 1;

function sessionKv(): KVNamespace {
    const kv = memoryKv();
    const metadata = new Map<string, unknown>();
    const put = kv.put.bind(kv);
    return Object.assign(kv, {
        async put(name: string, value: string, options?: { expirationTtl?: number; metadata?: unknown }) {
            metadata.set(name, options?.metadata ?? null);
            await put(name, value, options);
        },
        async getWithMetadata(name: string, type?: string) {
            const value = await kv.get(name, type as never);
            return { value, metadata: value === null ? null : (metadata.get(name) ?? null), cacheStatus: null };
        },
    }) as unknown as KVNamespace;
}

async function call(path: string, init: RequestInit & { cookie?: string } = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET' && !headers.has('origin')) headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP rate limit is not under test.
    headers.set('CF-Connecting-IP', `10.4.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, { ...init, headers }), env, ctx);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body, setCookies: response.headers.getSetCookie() };
}

const sessionCookieOf = (setCookies: string[]) =>
    (setCookies.find((c) => c.split('=')[0].includes('session-token')) ?? '').split(';')[0];

/** Register an account; its session cookie. */
async function account(email: string) {
    const csrf = await call('/api/auth/csrf');
    const res = await call('/api/auth/register', {
        method: 'POST',
        cookie: (csrf.setCookies[0] ?? '').split(';')[0],
        body: JSON.stringify({ email, password: 'Str0ng!Passw0rd', name: 'Tester', csrfToken: csrf.body.csrfToken }),
    });
    expect(res.status).toBe(200);
    const cookie = sessionCookieOf(res.setCookies);
    expect(cookie).not.toBe('');
    return cookie;
}

interface Answer {
    status: number;
    code?: string;
    /** The titles answered, in the order they came. */
    titles: string[];
}

/** One read of the model API: a failing test shows the rows or the refusal it got. */
async function read(model: string, query: Record<string, string>): Promise<Answer> {
    const res = await call(`/api/ottaorm/${model}?${new URLSearchParams(query)}`, { cookie: session });
    if (res.status !== 200) return { status: res.status, code: res.body?.code, titles: [] };
    // A list answers `{ data, pagination }`, a field/value lookup the record itself.
    const rows: { title: string }[] = Array.isArray(res.body?.data) ? res.body.data : [res.body];
    return { status: 200, titles: rows.map((row) => row.title) };
}

/** A filter on a model. Sorted by title, so that a test names the rows and not their order. */
const filter = (model: string, where: unknown) =>
    read(model, { where: JSON.stringify(where), orderBy: 'title', orderDirection: 'asc' });
const todos = (where: unknown) => filter('todos', where);
const posts = (where: unknown) => filter('posts', where);

const rows = (...titles: string[]): Answer => ({ status: 200, titles });
const REFUSED: Answer = { status: 400, code: 'INVALID_QUERY', titles: [] };

// Two to-dos: "a-old" is open and made at midnight, "b-new" is done and made at half past noon, two years later.
const OLD_ISO = '2019-06-01T00:00:00.000Z';
const NEW_ISO = '2021-06-01T12:30:00.000Z';
const OLD_MS = Date.parse(OLD_ISO);
const NEW_MS = Date.parse(NEW_ISO);
const BETWEEN_MS = Date.UTC(2020, 0, 1);

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
        OBCF_RATE_LIMITER_API_KEYS: { limit: async () => ({ success: true }) },
        OBCF_RATE_LIMITER: { limit: async () => ({ success: true }) },
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        DEV_EMAIL_TRAP_ENABLED: 'true',
    } as unknown as CloudflareEnv;
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    await call('/api/health');
    // The first account becomes the platform owner: take that seat out of the way.
    await account('first@acme.test');
    session = await account('filters@acme.test');

    const make = async (model: string, body: Record<string, unknown>) => {
        const res = await call(`/api/ottaorm/${model}`, {
            method: 'POST',
            cookie: session,
            body: JSON.stringify(body),
        });
        expect(res, JSON.stringify(res.body)).toMatchObject({ status: 201 });
    };
    await make('todos', { title: 'a-old', completed: false });
    await make('todos', { title: 'b-new', completed: true });
    // `createdAt` is the server's to set, so the two dates are put in the table itself.
    await d1.prepare('UPDATE todos SET created_at = ? WHERE title = ?').bind(OLD_MS, 'a-old').run();
    await d1.prepare('UPDATE todos SET created_at = ? WHERE title = ?').bind(NEW_MS, 'b-new').run();

    // A title that is all digits, to show that text columns are left alone.
    await make('posts', { title: '2024', slug: 'digits', status: 'draft', contentType: 'blog' });
    // Two posts with a whole-number column: as text "10" sorts before "5", as numbers after it.
    for (const [title, seriesOrder] of [
        ['fifth', 5],
        ['tenth', 10],
    ] as const) {
        await make('posts', { title, slug: title, seriesOrder, status: 'draft', contentType: 'blog' });
    }
}, 60_000);

describe('what works today and must stay', { timeout: 60_000 }, () => {
    it.each([
        [{ createdAt: { $lt: BETWEEN_MS } }, rows('a-old')],
        [{ createdAt: { $lte: OLD_MS } }, rows('a-old')],
        [{ createdAt: { $gt: BETWEEN_MS } }, rows('b-new')],
        [{ createdAt: { $gte: NEW_MS } }, rows('b-new')],
        [{ createdAt: NEW_MS }, rows('b-new')],
        [{ createdAt: { $in: [OLD_MS, NEW_MS] } }, rows('a-old', 'b-new')],
        [{ createdAt: null }, rows()],
        // Milliseconds as text: what `useFind('createdAt', ms)` puts in the address
        [{ createdAt: { $lt: String(BETWEEN_MS) } }, rows('a-old')],
        [{ createdAt: String(NEW_MS) }, rows('b-new')],
    ])('a date in milliseconds: %j', async (where, expected) => {
        expect(await todos(where)).toEqual(expected);
    });

    it.each([
        [{ completed: false }, rows('a-old')],
        [{ completed: true }, rows('b-new')],
        [{ completed: 0 }, rows('a-old')],
        [{ completed: 1 }, rows('b-new')],
        [{ completed: 'true' }, rows('b-new')],
        [{ completed: '1' }, rows('b-new')],
        [{ completed: { $ne: true } }, rows('a-old')],
        [{ completed: { $in: [true, false] } }, rows('a-old', 'b-new')],
    ])('a yes/no value: %j', async (where, expected) => {
        expect(await todos(where)).toEqual(expected);
    });

    it.each([
        [{ seriesOrder: 5 }, rows('fifth')],
        [{ seriesOrder: '5' }, rows('fifth')],
        [{ seriesOrder: { $gt: '5' } }, rows('tenth')],
        [{ seriesOrder: { $lt: '10' } }, rows('fifth')],
        [{ seriesOrder: { $in: ['5', '10'] } }, rows('fifth', 'tenth')],
        [{ seriesOrder: { $nin: ['5'] } }, rows('tenth')],
        [{ seriesOrder: '5.0' }, rows('fifth')],
        [{ seriesOrder: 5.5 }, rows()],
    ])('a whole number, also as text: %j', async (where, expected) => {
        expect(await posts(where)).toEqual(expected);
    });

    it('a whole number, a date in milliseconds and "true" in ?field=&value=', async () => {
        expect(await read('posts', { field: 'seriesOrder', value: '5' })).toEqual(rows('fifth'));
        expect(await read('todos', { field: 'createdAt', value: String(NEW_MS) })).toEqual(rows('b-new'));
        expect(await read('todos', { field: 'completed', value: 'true' })).toEqual(rows('b-new'));
        expect(await read('todos', { field: 'completed', value: '1' })).toEqual(rows('b-new'));
        expect(await read('todos', { field: 'title', value: 'nothing' })).toMatchObject({ status: 404 });
    });

    it('text stays text, even when it looks like a number, a date or a yes/no', async () => {
        expect(await posts({ title: '2024' })).toEqual(rows('2024'));
        expect(await posts({ title: { $in: ['2024'] } })).toEqual(rows('2024'));
        expect(await read('posts', { field: 'title', value: '2024' })).toEqual(rows('2024'));
        expect(await todos({ title: 'true' })).toEqual(rows());
        expect(await todos({ title: '2020-01-01' })).toEqual(rows());
        expect(await todos({ title: { $contains: 'old' } })).toEqual(rows('a-old'));
        expect(await todos({ title: { $gt: 'a' } })).toEqual(rows('a-old', 'b-new'));
        // LIKE reads the stored digits: the text to look for is not a date to convert.
        expect(await todos({ createdAt: { $startsWith: String(NEW_MS).slice(0, 5) } })).toEqual(rows('b-new'));
    });

    it('sorting on a column, with and without a direction, and through the `sort` alias', async () => {
        expect(await read('todos', { orderBy: 'createdAt' })).toEqual(rows('a-old', 'b-new'));
        expect(await read('todos', { orderBy: 'createdAt', orderDirection: 'desc' })).toEqual(rows('b-new', 'a-old'));
        expect(await read('todos', { sort: 'title', order: 'desc' })).toEqual(rows('b-new', 'a-old'));
    });

    it('a parameter the API does not know is left to the app', async () => {
        expect(await read('todos', { orderBy: 'title', campaign: 'spring' })).toEqual(rows('a-old', 'b-new'));
    });

    it('a filter on a field that does not exist is refused', async () => {
        expect(await todos({ complted: true })).toEqual(REFUSED);
    });
});

describe('a date sent as text is compared as a date', { timeout: 60_000 }, () => {
    it.each([
        [{ $lt: '2020-01-01T00:00:00.000Z' }, rows('a-old')],
        [{ $lte: '2020-01-01T00:00:00.000Z' }, rows('a-old')],
        [{ $gt: '2020-01-01T00:00:00.000Z' }, rows('b-new')],
        [{ $gte: '2020-01-01T00:00:00.000Z' }, rows('b-new')],
        // A day alone is its first moment in UTC, as `new Date()` reads it
        [{ $lt: '2020-01-01' }, rows('a-old')],
        [{ $lte: '2019-06-01' }, rows('a-old')],
        [{ $lt: '2019-06-01' }, rows()],
        [{ $gt: '2019-06-01' }, rows('b-new')],
        [{ $gte: '2019-06-01' }, rows('a-old', 'b-new')],
        // No offset: UTC, wherever the code runs
        [{ $gte: '2021-06-01T12:30:00' }, rows('b-new')],
        [{ $lt: '2021-06-01T12:30:00' }, rows('a-old')],
        // The same moment as NEW_ISO, written with an offset
        [{ $gte: '2021-06-01T14:30:00+02:00' }, rows('b-new')],
        [{ $gte: '2019-01-01', $lt: '2020-01-01' }, rows('a-old')],
        // The exact moment of a row
        [{ $eq: NEW_ISO }, rows('b-new')],
        [{ $ne: NEW_ISO }, rows('a-old')],
        [{ $in: [OLD_ISO, NEW_ISO] }, rows('a-old', 'b-new')],
        [{ $in: [NEW_ISO] }, rows('b-new')],
        [{ $nin: [NEW_ISO] }, rows('a-old')],
        [NEW_ISO, rows('b-new')],
        [[OLD_ISO, NEW_ISO], rows('a-old', 'b-new')],
    ])('createdAt %j', async (range, expected) => {
        expect(await todos({ createdAt: range })).toEqual(expected);
    });

    it.each([
        [{ $and: [{ createdAt: { $gte: '2020-01-01' } }, { title: 'b-new' }] }, rows('b-new')],
        [{ $or: [{ createdAt: { $lt: '2018-01-01' } }, { title: 'b-new' }] }, rows('b-new')],
        [{ $or: [{ $and: [{ createdAt: { $lt: '2020-01-01' } }] }] }, rows('a-old')],
    ])('in groups: %j', async (where, expected) => {
        expect(await todos(where)).toEqual(expected);
    });

    it('in ?field=&value=', async () => {
        expect(await read('todos', { field: 'createdAt', value: NEW_ISO })).toEqual(rows('b-new'));
    });

    it('in the uniqueness check', async () => {
        const query = new URLSearchParams({ uniqueField: 'createdAt', uniqueValue: NEW_ISO });
        const res = await call(`/api/ottaorm/todos/unique?${query}`, { cookie: session });
        expect({ status: res.status, body: res.body }).toEqual({ status: 200, body: { unique: false } });
    });

    it('in a list too long for one database statement', async () => {
        const others = Array.from({ length: 150 }, (_, day) => new Date(Date.UTC(2000, 0, day + 1)).toISOString());
        expect(await todos({ createdAt: { $in: [...others, NEW_ISO] } })).toEqual(rows('b-new'));
    });

    it.each([['yesterday'], ['2020-13-45'], ['June 1, 2019'], [''], [true], [{ year: 2020 }]])(
        'a value that is no date is refused: %j',
        async (value) => {
            expect(await todos({ createdAt: { $lt: value } })).toEqual(REFUSED);
        },
    );
});

describe('a yes/no value sent as text', { timeout: 60_000 }, () => {
    it.each([
        [{ completed: 'false' }, rows('a-old')],
        [{ completed: '0' }, rows('a-old')],
        [{ completed: { $eq: 'false' } }, rows('a-old')],
        [{ completed: { $ne: 'false' } }, rows('b-new')],
        [{ completed: { $in: ['false'] } }, rows('a-old')],
        [{ completed: { $in: ['true', 'false'] } }, rows('a-old', 'b-new')],
        [{ completed: { $nin: ['false'] } }, rows('b-new')],
        [{ $and: [{ completed: 'false' }] }, rows('a-old')],
        [{ $or: [{ completed: 'false' }, { title: 'nothing' }] }, rows('a-old')],
        [{ title: { $null: 'false' } }, rows('a-old', 'b-new')],
    ])('%j', async (where, expected) => {
        expect(await todos(where)).toEqual(expected);
    });

    it.each([['false'], ['0']])('?field=completed&value=%s answers the open to-do', async (value) => {
        expect(await read('todos', { field: 'completed', value })).toEqual(rows('a-old'));
    });

    it('a lookup and a filter that say the same thing in two ways agree', async () => {
        const where = JSON.stringify({ completed: false });
        expect(await read('todos', { field: 'completed', value: '0', where })).toEqual(rows('a-old'));
    });

    it.each([['maybe'], [''], [2], [{ is: true }]])('a value that is neither is refused: %j', async (value) => {
        expect(await todos({ completed: value })).toEqual(REFUSED);
    });

    it('?field=completed&value=maybe is refused', async () => {
        expect(await read('todos', { field: 'completed', value: 'maybe' })).toEqual(REFUSED);
    });
});

describe('text that is no number, against a number column', { timeout: 60_000 }, () => {
    it.each([['abc'], ['5 apples'], [''], ['2020-01-01'], [{ $lt: 'abc' }], [{ $gt: 'abc' }], [{ $ne: 'abc' }]])(
        'seriesOrder %j is refused',
        async (value) => {
            expect(await posts({ seriesOrder: value })).toEqual(REFUSED);
        },
    );

    it('is refused inside a list', async () => {
        expect(await posts({ seriesOrder: { $in: ['5', 'abc'] } })).toEqual(REFUSED);
    });

    it('is refused in ?field=&value=', async () => {
        expect(await read('posts', { field: 'seriesOrder', value: 'abc' })).toEqual(REFUSED);
    });
});

describe('a value that is no text, against a text column', { timeout: 60_000 }, () => {
    it('a number to look for is looked for as text', async () => {
        expect(await posts({ title: { $contains: 2024 } })).toEqual(rows('2024'));
    });

    it('an object is refused', async () => {
        expect(await todos({ title: { a: 1 } })).toEqual(REFUSED);
    });
});

describe('sorting on a field that does not exist', { timeout: 60_000 }, () => {
    // A table sends the id of the column that was clicked, and not every column of a table is one of the model
    it.each([
        [{ orderBy: 'creatdAt' }],
        [{ orderBy: 'created_at' }],
        [{ orderBy: 'constructor' }],
        [{ sort: 'creatdAt' }],
        [{ orderBy: 'creatdAt', limit: '5' }],
        [{ orderBy: 'creatdAt', search: 'a-old' }],
    ])('gives the usual order: %j', async (query) => {
        const { orderBy: _unknown, sort: _too, ...rest } = query as Record<string, string>;
        const usual = await read('todos', rest);
        expect(usual.status).toBe(200);
        expect(await read('todos', query as Record<string, string>)).toEqual(usual);
    });
});
