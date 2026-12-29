// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// What a query may name. A model leaves some columns out of every answer (`static hidden`: a post's
// password hash, a guest commenter's email). A question about such a column is an answer too: "is there a
// row whose hash starts with this" tells as much as reading it. So a filter, a lookup or a uniqueness check on
// one is refused wherever a request is read, and a sort on one is left out: the model API, the admin data hub and
// the public blog list.
//
// The uniqueness check has a second rule. A slug is taken for the whole workspace, so the check looks past
// the caller's own posts. That is for the slug and nothing else: it must not answer questions about the
// title, the notes or the password of a post the caller may not open.
//
// The "stays as it is" tests are the questions the app itself asks. They must keep their answers.
//
// Real sessions, the real Worker fetch handler, real SQLite. Platform blog mode (the default).

import { createSessionCookieForUser } from '@ottabase/auth/backend';
import { Comment } from '@ottabase/comments';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post } from '@ottabase/ottablog';
import { autoInit } from '@ottabase/ottaorm';
import { Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
const ORG = 'org-acme';
const DRAFT_SLUG = 'autumn-launch-plan';
const GUEST_EMAIL = 'guest.reader@mail.test';

let env: CloudflareEnv;
let appId = '';
let ipCounter = 1;
const cookies: Record<string, string> = {};
/** Cora's protected draft, and the password hash the database holds for it. */
let draftId = '';
let draftHash = '';
/** Rex's own protected draft. */
let ownId = '';
let ownHash = '';
let guestCommentId = '';
let draftVersionId = '';
let ownVersionId = '';
let agentKey = '';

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

type Reader = 'rex' | 'cora' | 'mona' | 'ada' | null;

async function call(as: Reader, path: string, init: RequestInit = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (as) headers.set('cookie', cookies[as]);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP rate limit is not under test.
    headers.set('CF-Connecting-IP', `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, { ...init, headers }), env, ctx);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body };
}

type Query = Record<string, string | number | object>;

function address(path: string, query: Query = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
        params.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    return query && params.size ? `${path}?${params}` : path;
}

/** What an answer tells: its status, and the rows it holds, the one row it is, or the yes/no of a check. */
async function ask(as: Reader, path: string, query: Query = {}, init?: RequestInit) {
    const { status, body } = await call(as, address(path, query), init);
    // A refusal says which one it is: a hidden column is refused as a column that does not exist is
    if (status === 400) return { status, code: body?.code as string };
    if (status !== 200) return { status };
    if (typeof body?.unique === 'boolean') return { status, unique: body.unique as boolean };
    if (Array.isArray(body?.data)) return { status, ids: body.data.map((row: { id: string }) => row.id) as string[] };
    return { status, id: body?.id as string };
}

const taken = (as: Reader, query: Query, model = 'posts') => ask(as, `/api/ottaorm/${model}/unique`, query);

const REFUSED = { status: 400, code: 'INVALID_QUERY' };
/** A guard that was there before answers first on these: a token's grant, and the comments list. */
const OLDER_GUARD = { status: 400, code: 'VALIDATION_ERROR' };

async function person(id: string, permissions: string[]) {
    const role = (await Role.create({ name: `test_${id}`, permissions: JSON.stringify(permissions) } as never)) as Role;
    const user = (await User.create({
        id,
        email: `${id}@acme.test`,
        name: id,
        activeOrganizationId: ORG,
    } as never)) as User;
    await OrganizationMember.create({
        userId: id,
        organizationId: ORG,
        role: 'member',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await user.assignRole(String(role.get('id')), undefined, ORG);
    const { cookie } = await createSessionCookieForUser(
        { id, email: `${id}@acme.test`, name: id, authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
}

/** Editor content of one paragraph. */
const doc = (text: string) => ({ blocks: [{ type: 'paragraph', data: { text } }] });

/** A draft behind a password, saved through the model API; its id and the hash stored for it. */
async function protectedDraft(as: 'rex' | 'cora', title: string, slug: string) {
    const res = await call(as, '/api/ottaorm/posts', {
        method: 'POST',
        body: JSON.stringify({ title, slug, status: 'draft', isProtected: true, password: 'open sesame' }),
    });
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('passwordHash');
    const id = res.body.id as string;
    const hash = String(((await Post.find(id)) as Post).get('passwordHash'));
    expect(hash.length).toBeGreaterThan(40);
    return { id, hash };
}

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
    } as unknown as CloudflareEnv;
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    await call(null, '/api/health');
    appId = getOttabaseConfig(env).appId;

    await Organization.create({
        id: ORG,
        name: 'Acme',
        slug: 'acme',
        ownerId: 'nobody',
        status: 'active',
        plan: 'free',
    } as never);
    // Rex and Cora write posts and see only their own. Mona manages every post. Ada runs the organization.
    await person('rex', ['posts:create', 'posts:update']);
    await person('cora', ['posts:create', 'posts:update']);
    await person('mona', ['posts:manage']);
    await person('ada', ['org:admin']);

    ({ id: draftId, hash: draftHash } = await protectedDraft('cora', 'Autumn launch plan', DRAFT_SLUG));
    ({ id: ownId, hash: ownHash } = await protectedDraft('rex', 'My reading list', 'my-reading-list'));

    // The editor keeps the text from before each save as a version of the post.
    const version = async (as: 'rex' | 'cora', postId: string, title: string) => {
        const res = await call(as, '/api/ottaorm/post_versions', {
            method: 'POST',
            body: JSON.stringify({ postId, versionNumber: 1, title, content: doc(`${title} body`), changedBy: as }),
        });
        expect(res.status).toBe(201);
        return res.body.id as string;
    };
    draftVersionId = await version('cora', draftId, 'Autumn launch plan');
    ownVersionId = await version('rex', ownId, 'My reading list');

    // Two published, protected posts. By id and by date the first comes first; by hash, by notes and by
    // body the second does, so an answer in that order was sorted on the hidden value.
    for (const [n, letter] of [
        [1, 'z'],
        [2, 'a'],
    ] as const) {
        await Post.create({
            id: `live-${n}`,
            title: `Live ${n}`,
            slug: `live-${n}`,
            contentType: 'blog',
            status: 'published',
            publishedAt: Date.UTC(2026, 0, n),
            appId,
            organizationId: ORG,
            authorId: 'cora',
            userId: 'cora',
            seriesOrder: 3 - n,
            isProtected: true,
            passwordHash: `${letter}-hash`,
            privateNotes: doc(`${letter} notes`),
            content: doc(`${letter} body`),
        } as never);
    }

    // A guest's comment on an open post, let through by a moderator.
    await Post.create({
        id: 'open-post',
        title: 'Open post',
        slug: 'open-post',
        contentType: 'changelog',
        status: 'published',
        publishedAt: Date.UTC(2026, 0, 3),
        appId,
        organizationId: ORG,
        authorId: 'cora',
        userId: 'cora',
    } as never);
    const comment = await Comment.create({
        body: 'Nice post',
        targetType: 'post',
        targetId: 'open-post',
        organizationId: ORG,
        appId,
        authorName: 'Guest',
        authorEmail: GUEST_EMAIL,
    } as never);
    guestCommentId = String(comment.get('id'));
    await Comment.update(guestCommentId, { status: 'active' });

    const minted = await call('rex', '/api/keys', {
        method: 'POST',
        body: JSON.stringify({ name: 'agent', scopes: ['agent:read'] }),
    });
    expect(minted.status).toBe(201);
    agentKey = minted.body.data.key;
}, 120_000);

describe('the uniqueness check does not tell about posts the caller may not open', () => {
    it('control: the list and the read keep the draft from a member who did not write it', async () => {
        expect(await ask('rex', '/api/ottaorm/posts')).toEqual({ status: 200, ids: [ownId] });
        expect(await ask('rex', `/api/ottaorm/posts/${draftId}`)).toEqual({ status: 404 });
        expect(await ask('rex', '/api/ottaorm/posts', { field: 'slug', value: DRAFT_SLUG })).toEqual({ status: 404 });
    });

    it('a title that is a colleague’s draft and one that is nobody’s get the same answer', async () => {
        const real = await taken('rex', { uniqueField: 'title', uniqueValue: 'Autumn launch plan' });
        const made = await taken('rex', { uniqueField: 'title', uniqueValue: 'Winter launch plan' });
        expect(real).toEqual(made);
    });

    // The slug may be asked about; a filter beside it may not turn that into a question about the rest.
    it.each([
        ['the start of the title', () => [{ title: { $startsWith: 'Aut' } }, { title: { $startsWith: 'Zzz' } }]],
        ['the author', () => [{ authorId: 'cora' }, { authorId: 'nobody' }]],
        ['the title, inside $or', () => [{ $or: [{ title: { $gt: 'A' } }] }, { $or: [{ title: { $gt: 'Z' } }] }]],
        [
            'the start of the password hash',
            () => [{ passwordHash: { $startsWith: draftHash.slice(0, 20) } }, { passwordHash: { $startsWith: 'no' } }],
        ],
    ] as Array<[string, () => object[]]>)(
        'a slug check with a filter on %s answers the same for any value',
        async (_, filters) => {
            const [right, wrong] = filters();
            const slug = { uniqueField: 'slug', uniqueValue: DRAFT_SLUG };
            expect(await taken('rex', { ...slug, where: right })).toEqual(
                await taken('rex', { ...slug, where: wrong }),
            );
        },
    );

    it('a check on another column with a filter on the title answers the same for any value', async () => {
        const status = { uniqueField: 'status', uniqueValue: 'draft' };
        expect(await taken('rex', { ...status, where: { title: { $contains: 'launch' } } })).toEqual(
            await taken('rex', { ...status, where: { title: { $contains: 'lunch' } } }),
        );
    });
});

describe('the version history of a post follows who may read the post', () => {
    const versions = (as: Reader, query: Query = {}) => ask(as, '/api/ottaorm/post_versions', query);

    it('control: the writer reads the version kept of their own post', async () => {
        expect(await versions('rex', { where: { postId: ownId } })).toEqual({ status: 200, ids: [ownVersionId] });
    });

    it('a member does not get the versions of a colleague’s draft', async () => {
        expect((await versions('rex')).ids).toEqual([ownVersionId]);
        expect(await versions('rex', { where: { postId: draftId } })).toEqual({ status: 200, ids: [] });
        expect((await ask('rex', `/api/ottaorm/post_versions/${draftVersionId}`)).status).toBe(404);
    });

    it('a member cannot change, delete or add to the versions of a colleague’s draft', async () => {
        const one = `/api/ottaorm/post_versions/${draftVersionId}`;
        const write = (method: string, path: string, body?: object) =>
            call('rex', path, { method, ...(body && { body: JSON.stringify(body) }) });
        expect((await write('PATCH', one, { title: 'Mine now' })).status).toBe(404);
        expect((await write('DELETE', one)).status).toBe(404);
        const added = await write('POST', '/api/ottaorm/post_versions', {
            postId: draftId,
            versionNumber: 2,
            title: 'Planted',
            content: doc('Planted body'),
            changedBy: 'rex',
        });
        expect(added.status).toBe(404);
        expect((await versions('cora', { where: { postId: draftId } })).ids).toEqual([draftVersionId]);
    });

    it('control: the colleague reads, and whoever manages every post reads them all', async () => {
        expect((await ask('cora', `/api/ottaorm/post_versions/${draftVersionId}`)).status).toBe(200);
        expect((await versions('mona')).ids?.slice().sort()).toEqual([draftVersionId, ownVersionId].sort());
        expect((await ask('mona', `/api/ottaorm/post_versions/${draftVersionId}`)).status).toBe(200);
        expect((await versions('ada', { where: { postId: draftId } })).ids).toEqual([draftVersionId]);
    });

    it('control: the writer adds a version to their own post and deletes it', async () => {
        const added = await call('rex', '/api/ottaorm/post_versions', {
            method: 'POST',
            body: JSON.stringify({
                postId: ownId,
                versionNumber: 2,
                title: 'Second',
                content: doc('Second body'),
                changedBy: 'rex',
            }),
        });
        expect(added.status).toBe(201);
        expect((await call('rex', `/api/ottaorm/post_versions/${added.body.id}`, { method: 'DELETE' })).status).toBe(
            200,
        );
    });
});

describe('a query on a column the caller cannot read is refused', () => {
    it.each([
        ['a uniqueness check', () => ({ uniqueField: 'passwordHash', uniqueValue: ownHash })],
        ['a uniqueness check with a wrong value', () => ({ uniqueField: 'passwordHash', uniqueValue: 'x' })],
    ] as Array<[string, () => Query]>)('%s on the password hash', async (_, query) => {
        expect(await taken('rex', query())).toEqual(REFUSED);
    });

    const filters: Array<[string, () => object]> = [
        ['the exact value', () => ({ passwordHash: ownHash })],
        ['a wrong value', () => ({ passwordHash: 'x' })],
        ['a right start', () => ({ passwordHash: { $startsWith: ownHash.slice(0, 20) } })],
        ['a wrong start', () => ({ passwordHash: { $startsWith: 'no' } })],
        ['a range', () => ({ passwordHash: { $gt: ownHash.slice(0, 20) } })],
        ['whether it is set', () => ({ passwordHash: { $null: false } })],
        ['a value inside $and', () => ({ $and: [{ status: 'draft' }, { passwordHash: { $lt: 'zz' } }] })],
        ['a value inside $or in $and', () => ({ $and: [{ $or: [{ passwordHash: { $lt: 'zz' } }] }] })],
    ];
    it.each(filters)('a list filter on the password hash: %s', async (_, where) => {
        expect(await ask('rex', '/api/ottaorm/posts', { where: where() })).toEqual(REFUSED);
    });

    it('a filter on the password hash beside a post’s id', async () => {
        const read = (where: object) => ask('rex', `/api/ottaorm/posts/${ownId}`, { where });
        expect(await read({ passwordHash: { $startsWith: ownHash.slice(0, 20) } })).toEqual(REFUSED);
        expect(await read({ passwordHash: { $startsWith: 'no' } })).toEqual(REFUSED);
    });

    it('a lookup by the password hash', async () => {
        const find = (value: string) => ask('rex', '/api/ottaorm/posts', { field: 'passwordHash', value });
        expect(await find(ownHash)).toEqual(REFUSED);
        expect(await find('x')).toEqual(REFUSED);
    });

    it.each(['orderBy', 'sort'])('a list sorted on the password hash comes in the usual order (%s)', async (name) => {
        const usual = await ask('mona', '/api/ottaorm/posts', {});
        expect(usual.status).toBe(200);
        for (const orderDirection of ['asc', 'desc']) {
            expect(await ask('mona', '/api/ottaorm/posts', { [name]: 'passwordHash', orderDirection })).toEqual(
                orderDirection === 'asc' ? usual : await ask('mona', '/api/ottaorm/posts', { orderDirection }),
            );
        }
    });

    it('someone who manages every post cannot filter on a colleague’s password hash either', async () => {
        const where = { passwordHash: { $startsWith: draftHash.slice(0, 20) } };
        expect(await ask('mona', '/api/ottaorm/posts', { where })).toEqual(REFUSED);
    });

    it('a guest’s email beside a comment’s id, for a signed-out reader', async () => {
        const read = (start: string) =>
            ask(null, `/api/ottaorm/comments/${guestCommentId}`, { where: { authorEmail: { $startsWith: start } } });
        expect([await read('guest.'), await read('nobody.')]).toEqual([REFUSED, REFUSED]);
    });
});

describe('the admin data hub refuses the same columns', () => {
    const hub = (model: string, query: Query, id = '') => ask('ada', `/api/admin/crudhub/${model}${id}`, query);

    it('control: the organization admin opens both models there', async () => {
        expect((await hub('posts', {})).status).toBe(200);
        expect(await hub('comments', {})).toEqual({ status: 200, ids: [guestCommentId] });
    });

    const HASH = 'passwordHash';
    const hash: Array<[string, () => [Query, string?]]> = [
        ['a filter', () => [{ where: { [HASH]: { $startsWith: draftHash.slice(0, 20) } } }]],
        ['a lookup', () => [{ field: HASH, value: draftHash }]],
        ['a uniqueness check', () => [{ uniqueField: HASH, uniqueValue: draftHash }, '/unique']],
        ['a filter beside an id', () => [{ where: { [HASH]: { $lt: 'zz' } } }, `/${draftId}`]],
    ];
    it.each(hash)('a post’s password hash: %s', async (_, query) => {
        const [params, path] = query();
        expect(await hub('posts', params, path)).toEqual(REFUSED);
    });

    const EMAIL = 'authorEmail';
    const email: Array<[string, () => [Query, string?]]> = [
        ['a filter', () => [{ where: { [EMAIL]: { $startsWith: 'guest.' } } }]],
        ['a lookup', () => [{ field: EMAIL, value: GUEST_EMAIL }]],
        ['a uniqueness check', () => [{ uniqueField: EMAIL, uniqueValue: GUEST_EMAIL }, '/unique']],
        ['a filter beside an id', () => [{ where: { [EMAIL]: { $startsWith: 'guest.' } } }, `/${guestCommentId}`]],
    ];
    it.each(email)('a guest’s email: %s', async (_, query) => {
        const [params, path] = query();
        expect(await hub('comments', params, path)).toEqual(REFUSED);
    });

    it('a sort on either comes in the usual order', async () => {
        const posts = await hub('posts', {});
        expect(posts.status).toBe(200);
        expect(await hub('posts', { orderBy: HASH })).toEqual(posts);
        expect(await hub('posts', { orderBy: HASH, orderDirection: 'desc' })).toEqual(
            await hub('posts', { orderDirection: 'desc' }),
        );
        expect(await hub('comments', { orderBy: EMAIL })).toEqual(await hub('comments', {}));
    });
});

describe('the public blog list is not sorted on what it leaves out', () => {
    const order = async (orderBy: string) => {
        const res = await call(null, address('/api/blog/posts', { orderBy, orderDirection: 'asc' }));
        return res.status === 200 ? (res.body.data as Array<{ id: string }>).map((row) => row.id) : 'refused';
    };

    it('control: by date the first post comes first', async () => {
        expect(await order('publishedAt')).toEqual(['live-1', 'live-2']);
    });

    it('control: by its place in the series, the one sort the blog pages send', async () => {
        expect(await order('seriesOrder')).toEqual(['live-2', 'live-1']);
    });

    it.each(['passwordHash', 'privateNotes', 'content'])(
        'a sort on %s gives the usual order, by date',
        async (column) => {
            expect(await order(column)).toEqual(['live-1', 'live-2']);
        },
    );

    it.each(['publishedAt', 'createdAt', 'updatedAt', 'title', 'viewCount', 'seriesOrder'])(
        'a sort on %s, which a reader can see, is taken',
        async (column) => {
            const asked = await call(null, `/api/blog/posts?orderBy=${column}&orderDirection=asc`);
            const turned = await call(null, `/api/blog/posts?orderBy=${column}&orderDirection=desc`);
            const ids = (answer: typeof asked) => (answer.body.data as Array<{ id: string }>).map((post) => post.id);
            expect([asked.status, turned.status]).toEqual([200, 200]);
            // The two posts differ in every one of these columns: turning the sort round turns the list round
            expect(ids(turned)).toEqual([...ids(asked)].reverse());
        },
    );
});

describe('closed already, and stays closed', () => {
    const bearer = () => ({ headers: { authorization: `Bearer ${agentKey}` } });

    it('an agent key: its filter, sort, lookup and uniqueness check on the password hash are refused', async () => {
        const list = (query: Query) => ask(null, '/api/ottaorm/posts', query, bearer());
        expect(await list({})).toEqual({ status: 200, ids: [ownId] });
        expect([
            await list({ where: { $or: [{ passwordHash: { $lt: 'zz' } }] } }),
            await list({ orderBy: 'passwordHash' }),
            await list({ field: 'passwordHash', value: ownHash }),
            await ask(null, '/api/ottaorm/posts/unique', { uniqueField: 'slug', uniqueValue: DRAFT_SLUG }, bearer()),
        ]).toEqual([OLDER_GUARD, OLDER_GUARD, OLDER_GUARD, OLDER_GUARD]);
    });

    it('the comments of a post: a filter, lookup or sort on a guest’s email is refused', async () => {
        const target = { targetType: 'post', targetId: 'open-post' };
        const list = (query: Query) => ask(null, '/api/ottaorm/comments', query);
        expect([
            await list({ where: { ...target, $or: [{ authorEmail: GUEST_EMAIL }] } }),
            await list({ where: target, field: 'authorEmail', value: GUEST_EMAIL }),
            await list({ where: target, orderBy: 'authorEmail' }),
        ]).toEqual([OLDER_GUARD, OLDER_GUARD, OLDER_GUARD]);
    });

    it('a text search looks in readable columns only', async () => {
        const search = (words: string) => ask('mona', '/api/ottaorm/posts', { search: words });
        expect(await search('launch')).toEqual({ status: 200, ids: [draftId] });
        expect(await search(draftHash.slice(0, 20))).toEqual({ status: 200, ids: [] });
        expect(await search('z-hash')).toEqual({ status: 200, ids: [] });
    });
});

describe('stays as it is: the questions the app asks', () => {
    it('a slug taken by a colleague’s draft is taken, and saving it is refused', async () => {
        expect(await taken('rex', { uniqueField: 'slug', uniqueValue: DRAFT_SLUG })).toEqual({
            status: 200,
            unique: false,
        });
        const save = await call('rex', '/api/ottaorm/posts', {
            method: 'POST',
            body: JSON.stringify({ title: 'Another plan', slug: DRAFT_SLUG, status: 'draft' }),
        });
        // The database refuses the second one. The answer is a plain 500 today: what went wrong is lost on the way
        // (a gap of its own, not this file's subject), which is why the check above has to say "taken" first.
        expect([409, 500]).toContain(save.status);
        expect(await Post.count({ slug: DRAFT_SLUG })).toBe(1);
    });

    it('a free slug is free, and a post’s own slug does not count against it', async () => {
        const free = { status: 200, unique: true };
        expect(await taken('rex', { uniqueField: 'slug', uniqueValue: 'nobody-has-this' })).toEqual(free);
        const own = { uniqueField: 'slug', uniqueValue: 'my-reading-list' };
        expect(await taken('rex', own)).toEqual({ status: 200, unique: false });
        expect(await taken('rex', { ...own, uniqueIgnoreId: ownId })).toEqual(free);
    });

    // The post editor sends the post's app beside the slug.
    it('the editor’s slug check, with the app of the post in its filter', async () => {
        const where = { appId };
        expect(await taken('rex', { uniqueField: 'slug', uniqueValue: DRAFT_SLUG, where })).toEqual({
            status: 200,
            unique: false,
        });
        const own = { uniqueField: 'slug', uniqueValue: 'my-reading-list', uniqueIgnoreId: ownId, where };
        expect(await taken('rex', own)).toEqual({ status: 200, unique: true });
    });

    it('the post list: filters, sorts, search and a lookup by slug', async () => {
        const list = (query: Query) => ask('rex', '/api/ottaorm/posts', query);
        const mine = { status: 200, ids: [ownId] };
        expect(await list({ where: { status: 'draft', contentType: 'blog' } })).toEqual(mine);
        for (const orderBy of ['title', 'viewCount', 'publishedAt', 'updatedAt', 'createdAt']) {
            expect(await list({ orderBy, orderDirection: 'desc' })).toEqual(mine);
        }
        expect(await list({ search: 'reading' })).toEqual(mine);
        expect(await list({ where: { isProtected: true } })).toEqual(mine);
        expect(await list({ field: 'slug', value: 'my-reading-list' })).toEqual({ status: 200, id: ownId });
    });

    it('a sort on a name that is no column falls back to the usual order', async () => {
        expect(await ask('rex', '/api/ottaorm/posts', { orderBy: 'actions' })).toEqual({ status: 200, ids: [ownId] });
    });

    it('the comments of a post, its version history and the organization picker', async () => {
        const where = { targetType: 'post', targetId: 'open-post', status: { $in: ['active'] } };
        expect(await ask(null, '/api/ottaorm/comments', { where, orderBy: 'createdAt' })).toEqual({
            status: 200,
            ids: [guestCommentId],
        });
        expect(await ask(null, `/api/ottaorm/comments/${guestCommentId}`)).toEqual({ status: 200, id: guestCommentId });
        const versions = { where: { postId: ownId }, orderBy: 'versionNumber', orderDirection: 'desc' };
        expect(await ask('rex', '/api/ottaorm/post_versions', versions)).toEqual({ status: 200, ids: [ownVersionId] });
        const organizations = { where: { id: { $in: [ORG] } }, orderBy: 'name' };
        expect(await ask('rex', '/api/ottaorm/organizations', organizations)).toEqual({ status: 200, ids: [ORG] });
    });
});

describe('the uniqueness check for a field that is not the slug', () => {
    it('answers among the writer’s own posts', async () => {
        expect(await taken('rex', { uniqueField: 'title', uniqueValue: 'My reading list' })).toEqual({
            status: 200,
            unique: false,
        });
        expect(await taken('rex', { uniqueField: 'title', uniqueValue: 'A title nobody has' })).toEqual({
            status: 200,
            unique: true,
        });
    });
});
