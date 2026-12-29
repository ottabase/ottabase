// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Only the author and moderators can see a pending or hidden comment. These tests check every
// request on `/api/ottaorm/comments`, using the real Worker and a SQLite database.
//
// Who is who: kim is signed in but is not the author or a moderator. sam wrote the comments.
// pat is a moderator. anon is signed out. Each test uses its own comment, so they do not
// affect each other.

import { bootstrapFirstUser, createSessionCookieForUser } from '@ottabase/auth/backend';
import { Comment, CommentReaction } from '@ottabase/comments';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post, signUnlockToken } from '@ottabase/ottablog';
import { autoInit } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
type Reader = 'anon' | 'kim' | 'sam' | 'pat';

let env: CloudflareEnv;
let appId = '';
let postId = '';
const cookies: Record<Reader, string> = { anon: '', kim: '', sam: '', pat: '' };
/** Comment ids by case name. */
const ids: Record<string, string> = {};
/** Every unpublished (pending or hidden) comment id, for the list doors. */
const unpublished = new Set<string>();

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

async function call(
    reader: Reader,
    path: string,
    init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
    const headers = new Headers(init.headers);
    if (cookies[reader]) headers.set('cookie', cookies[reader]);
    if (init.method && init.method !== 'GET') {
        headers.set('origin', ORIGIN);
        headers.set('content-type', 'application/json');
    }
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}${path}`, {
            method: init.method ?? 'GET',
            headers,
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
        }),
        env,
        ctx,
    );
    const text = await response.text();
    let body: any = null;
    try {
        body = JSON.parse(text);
    } catch {
        body = text;
    }
    return { status: response.status, body, text };
}

/** What an answer reveals about a comment row: its body, status, guest name, guest email. */
function revealed(res: { status: number; body: any }) {
    const b = res.body && typeof res.body === 'object' ? res.body : {};
    return {
        status: res.status,
        body: b.body,
        rowStatus: b.status,
        authorName: b.authorName,
        hasAuthorEmail: 'authorEmail' in b,
    };
}

const NOTHING = { body: undefined, rowStatus: undefined, authorName: undefined, hasAuthorEmail: false };

/** What an error answer says: an unpublished comment must get exactly the unknown id's. */
const answerOf = (res: { status: number; body: any }) => ({
    status: res.status,
    code: res.body?.code,
    error: res.body?.error,
});

async function reactedBy(commentId: string, userId: string): Promise<boolean> {
    const map = (await CommentReaction.reactionsFor([commentId])).get(commentId) ?? {};
    return Object.values(map).some((users) => users.includes(userId));
}

async function reactionRows(commentId: string): Promise<number> {
    const map = (await CommentReaction.reactionsFor([commentId])).get(commentId) ?? {};
    return Object.values(map).reduce((n, users) => n + users.length, 0);
}

async function storedBody(commentId: string): Promise<unknown> {
    return (await Comment.find(commentId))?.get('body');
}

async function replyExists(parentId: string): Promise<boolean> {
    return (await Comment.first({ parentId } as never)) !== null;
}

async function list(reader: Reader, where: Record<string, unknown>, extra = '') {
    const q = encodeURIComponent(JSON.stringify(where));
    const res = await call(reader, `/api/ottaorm/comments?where=${q}&page=1&perPage=50${extra}`);
    const rows: any[] = Array.isArray(res.body?.data) ? res.body.data : [];
    return { status: res.status, rows, total: res.body?.pagination?.total, text: res.text };
}

/** A list answer's unpublished rows and any SECRET body text, both expected empty. */
function leaks(res: { rows: any[]; text: string }) {
    return {
        unpublishedRows: res.rows.filter((r) => unpublished.has(r.id)).map((r) => r.status),
        secretInAnswer: res.text.includes('SECRET'),
    };
}

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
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
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    await workerHandler.fetch!(new Request(`${ORIGIN}/api/health`), env, ctx);
    appId = getOttabaseConfig(env).appId;

    await User.create({ id: 'pat', email: 'pat@acme.test', name: 'pat' } as never);
    await bootstrapFirstUser(env as never, { id: 'pat', email: 'pat@acme.test', name: 'pat' });
    await User.create({ id: 'sam', email: 'sam@acme.test', name: 'sam' } as never);
    await User.create({ id: 'kim', email: 'kim@acme.test', name: 'kim' } as never);
    for (const who of ['pat', 'sam', 'kim'] as const) {
        const session = await createSessionCookieForUser(
            { id: who, email: `${who}@acme.test`, name: who, authAt: Date.now() },
            env as never,
            new Request(`${ORIGIN}/`),
            getAuthOptions(env),
        );
        cookies[who] = session.cookie.split(';')[0];
    }

    // A platform blog post (no organization), published, open to comments.
    const post = (await Post.create({
        title: 'Doors',
        slug: 'doors',
        status: 'published',
        appId,
        organizationId: null,
        userId: 'pat',
        authorId: 'pat',
    } as never)) as Post;
    postId = String(post.get('id'));

    let minute = 0;
    const make = async (key: string, data: Record<string, unknown>) => {
        const row = (await Comment.create({
            targetType: 'post',
            targetId: postId,
            organizationId: null,
            appId,
            createdAt: Date.UTC(2026, 11, 1, 0, minute++),
            ...data,
        } as never)) as Comment;
        ids[key] = String(row.get('id'));
        const status = row.get('status');
        if (status === 'pending' || status === 'hidden') unpublished.add(ids[key]);
        return ids[key];
    };
    // Hidden: sam's comment, hidden by a moderator.
    const hidden = (key: string) => make(key, { body: `SECRET hidden ${key}`, userId: 'sam', status: 'hidden' });
    // Pending, from a guest: no userId and no status, so Comment.create starts it pending.
    const guest = (key: string) =>
        make(key, { body: `SECRET guest ${key}`, authorName: 'Gail Guest', authorEmail: 'gail@guest.test' });
    // Pending, from a signed-in author (held by the moderator hook, say).
    const pendingBySam = (key: string) =>
        make(key, { body: `SECRET pending ${key}`, userId: 'sam', status: 'pending' });

    for (const k of [
        'hReactPatch',
        'hReactPut',
        'hAnon',
        'hEditPatch',
        'hEditPut',
        'hDelete',
        'hReply',
        'hMod',
        'hList',
    ])
        await hidden(k);
    for (const k of ['gReact', 'gReply', 'gList']) await guest(k);
    for (const k of ['sReact', 'sOwn', 'sReply', 'sList']) await pendingBySam(k);
    // A visible reply under a hidden comment.
    await make('replyToHidden', { body: 'a visible reply', userId: 'pat', parentId: ids.hList, status: 'active' });
    for (const k of ['visible', 'visibleEdit', 'visibleEmoji', 'visibleEmoji2', 'deleted'])
        await make(k, { body: `public ${k}`, userId: 'sam', status: 'active' });
    // The author and a moderator can still reply, edit and publish.
    await pendingBySam('sReplyOwn');
    await hidden('hReplyMod');
    await pendingBySam('sEditOwn');
    // pat publishes this one in a test, so it is not in the unpublished list.
    await make('gPublish', { body: 'awaiting review', authorName: 'Gail Guest' });
    unpublished.delete(ids.gPublish);
    // One comment that is not on a post, and one whose post is gone.
    await make('taskPending', {
        body: 'SECRET task',
        userId: 'sam',
        status: 'pending',
        targetType: 'task',
        targetId: 'task-1',
    });
    await make('gonePost', {
        body: 'SECRET gone post',
        userId: 'sam',
        status: 'pending',
        targetId: 'post-that-is-gone',
    });

    expect([...unpublished].length).toBe(21);
    // Guest comments really are pending.
    expect((await Comment.find(ids.gReact))?.get('status')).toBe('pending');

    // sam deletes his own comment through the real route (soft delete).
    const del = await call('sam', `/api/ottaorm/comments/${ids.deleted}`, {
        method: 'PATCH',
        body: { status: 'deleted' },
    });
    expect(del.status).toBe(200);
}, 120_000);

describe('reacting to a pending or hidden comment you cannot see', () => {
    const cases: Array<[string, string, 'PATCH' | 'PUT']> = [
        ['hidden', 'hReactPatch', 'PATCH'],
        ['hidden', 'hReactPut', 'PUT'],
        ['pending guest', 'gReact', 'PATCH'],
        ['pending (signed-in author)', 'sReact', 'PATCH'],
    ];
    for (const [kind, key, method] of cases) {
        it(`${method} {_reaction} on a ${kind} comment answers 404 like GET, and adds no reaction`, async () => {
            const id = ids[key];
            const get = await call('kim', `/api/ottaorm/comments/${id}`);
            expect(get.status).toBe(404); // the precondition: GET hides it from kim
            const res = await call('kim', `/api/ottaorm/comments/${id}`, { method, body: { _reaction: '👍' } });
            const unknown = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`, {
                method,
                body: { _reaction: '👍' },
            });
            expect({
                ...revealed(res),
                secretInAnswer: res.text.includes('SECRET'),
                kimReacted: await reactedBy(id, 'kim'),
            }).toEqual({
                status: 404,
                ...NOTHING,
                secretInAnswer: false,
                kimReacted: false,
            });
            expect(answerOf(res)).toEqual(answerOf(unknown));
        });
    }

    it('a visible reply keeps its parentId when the parent is hidden', async () => {
        const res = await list('kim', { targetType: 'post', targetId: postId, status: 'active' });
        expect(res.rows.find((r) => r.id === ids.replyToHidden)?.parentId).toBe(ids.hList);
    });
});

describe('other requests on a pending or hidden comment you cannot see', () => {
    it('signed-out reaction on a hidden comment answers 404 (like an unknown id), not 401', async () => {
        const unknown = await call('anon', `/api/ottaorm/comments/${UNKNOWN_ID}`, {
            method: 'PATCH',
            body: { _reaction: '👍' },
        });
        expect(unknown.status).toBe(404);
        const res = await call('anon', `/api/ottaorm/comments/${ids.hAnon}`, {
            method: 'PATCH',
            body: { _reaction: '👍' },
        });
        expect({ ...revealed(res), rows: await reactionRows(ids.hAnon) }).toEqual({ status: 404, ...NOTHING, rows: 0 });
        expect(answerOf(res)).toEqual(answerOf(unknown));
    });

    for (const [key, method] of [
        ['hEditPatch', 'PATCH'],
        ['hEditPut', 'PUT'],
    ] as const) {
        it(`${method} of the body by kim on a hidden comment answers 404 (like GET), leaks nothing, changes nothing`, async () => {
            const id = ids[key];
            const res = await call('kim', `/api/ottaorm/comments/${id}`, { method, body: { body: 'kim was here' } });
            const unknown = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`, {
                method,
                body: { body: 'kim was here' },
            });
            expect(answerOf(res)).toEqual(answerOf(unknown));
            expect({
                ...revealed(res),
                secretInAnswer: res.text.includes('SECRET'),
                stored: await storedBody(id),
            }).toEqual({
                status: 404,
                ...NOTHING,
                secretInAnswer: false,
                stored: `SECRET hidden ${key}`,
            });
        });
    }

    for (const [kind, key] of [
        ['hidden', 'hReply'],
        ['pending guest', 'gReply'],
        ['pending (signed-in author)', 'sReply'],
    ] as const) {
        it(`a reply by kim with parentId = a ${kind} comment is refused like an unknown parent, and reveals nothing`, async () => {
            const unknown = await call('kim', '/api/ottaorm/comments', {
                method: 'POST',
                body: { body: 'reply', targetType: 'post', targetId: postId, parentId: UNKNOWN_ID },
            });
            expect(unknown.status).toBe(400);
            const res = await call('kim', '/api/ottaorm/comments', {
                method: 'POST',
                body: { body: `reply to ${kind}`, targetType: 'post', targetId: postId, parentId: ids[key] },
            });
            expect(answerOf(res)).toEqual(answerOf(unknown));
            expect({
                status: res.status,
                code: res.body?.code,
                depth: res.body?.depth,
                secretInAnswer: res.text.includes('SECRET'),
                parentStatusInAnswer: /"(hidden|pending)"/.test(res.text),
                replyStored: await replyExists(ids[key]),
            }).toEqual({
                status: 400,
                code: 'VALIDATION_ERROR',
                depth: undefined,
                secretInAnswer: false,
                parentStatusInAnswer: false,
                replyStored: false,
            });
        });
    }

    it('a reaction on a soft-deleted comment is refused and adds no row (soft delete clears reactions)', async () => {
        const id = ids.deleted;
        expect(await reactionRows(id)).toBe(0);
        const res = await call('kim', `/api/ottaorm/comments/${id}`, { method: 'PATCH', body: { _reaction: '👍' } });
        expect({ status: res.status, code: res.body?.code, rows: await reactionRows(id) }).toEqual({
            status: 409,
            code: 'COMMENT_DELETED',
            rows: 0,
        });
    });
});

describe('a comment that is not on a post, or whose post is gone, answers "not found"', () => {
    for (const [label, reader, key] of [
        ['a non-post target, signed out', 'anon', 'taskPending'],
        ['a non-post target, signed in with no active organization', 'kim', 'taskPending'],
        ['a post that is gone', 'kim', 'gonePost'],
    ] as const) {
        it(`${label}: GET and a reaction get the unknown id's answer`, async () => {
            for (const init of [{}, { method: 'PATCH', body: { _reaction: '👍' } }]) {
                const res = await call(reader, `/api/ottaorm/comments/${ids[key]}`, init);
                const unknown = await call(reader, `/api/ottaorm/comments/${UNKNOWN_ID}`, init);
                expect({ ...answerOf(res), secretInAnswer: res.text.includes('SECRET') }).toEqual({
                    ...answerOf(unknown),
                    secretInAnswer: false,
                });
            }
            expect(await reactionRows(ids[key])).toBe(0);
        });
    }
});

describe('a parentId that is not a string', () => {
    for (const [label, parentId] of [
        ['an array holding a hidden id', ['HIDDEN']],
        ['an object', { id: 'HIDDEN' }],
        ['a number', 5],
    ] as const) {
        it(`is refused like an unknown parent: ${label}`, async () => {
            const value = JSON.parse(JSON.stringify(parentId).replace('HIDDEN', ids.hReply));
            const res = await call('kim', '/api/ottaorm/comments', {
                method: 'POST',
                body: { body: 'reply', targetType: 'post', targetId: postId, parentId: value },
            });
            const unknown = await call('kim', '/api/ottaorm/comments', {
                method: 'POST',
                body: { body: 'reply', targetType: 'post', targetId: postId, parentId: UNKNOWN_ID },
            });
            expect(answerOf(res)).toEqual(answerOf(unknown));
        });
    }
});

describe('reaction values: only DEFAULT_REACTIONS', () => {
    for (const [label, value, key] of [
        ['long arbitrary text with markup', `<b>buy now</b> ${'x'.repeat(300)}`, 'visibleEmoji'],
        ['an emoji outside the default set', '🔥', 'visibleEmoji2'],
    ] as const) {
        it(`refuses ${label} and stores nothing`, async () => {
            const id = ids[key];
            const res = await call('kim', `/api/ottaorm/comments/${id}`, {
                method: 'PATCH',
                body: { _reaction: value },
            });
            const keys = Object.keys((await CommentReaction.reactionsFor([id])).get(id) ?? {});
            expect({ status: res.status, code: res.body?.code, keys }).toEqual({
                status: 400,
                code: 'VALIDATION_ERROR',
                keys: [],
            });
        });
    }
});

describe('requests that were already safe', () => {
    it('DELETE answers a hidden id exactly as an unknown id (hard delete is refused for every comment)', async () => {
        const hidden = await call('kim', `/api/ottaorm/comments/${ids.hDelete}`, { method: 'DELETE' });
        const unknown = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`, { method: 'DELETE' });
        expect({ status: hidden.status, code: hidden.body?.code, secret: hidden.text.includes('SECRET') }).toEqual({
            status: unknown.status,
            code: unknown.body?.code,
            secret: false,
        });
        expect(hidden.status).toBe(403);
        expect(await Comment.find(ids.hDelete)).not.toBeNull();
    });

    const target = () => ({ targetType: 'post', targetId: postId });
    const listCases: Array<[string, () => Record<string, unknown>, string]> = [
        ['status: hidden', () => ({ ...target(), status: 'hidden' }), ''],
        ['status: pending', () => ({ ...target(), status: 'pending' }), ''],
        ['status $in', () => ({ ...target(), status: { $in: ['hidden', 'pending'] } }), ''],
        ['top-level $or on status', () => ({ ...target(), $or: [{ status: 'hidden' }, { status: 'pending' }] }), ''],
        ['id $in the unpublished ids', () => ({ ...target(), id: { $in: [...unpublished] } }), ''],
        ['no status filter, orderBy status', () => target(), '&orderBy=status&orderDirection=desc'],
        ['text search for SECRET', () => target(), '&search=SECRET'],
    ];
    for (const reader of ['anon', 'kim'] as const) {
        for (const [name, where, extra] of listCases) {
            it(`list, ${reader}, ${name}: no unpublished row, no SECRET text`, async () => {
                const res = await list(reader, where(), extra);
                expect(res.status).toBe(200);
                expect(leaks(res)).toEqual({ unpublishedRows: [], secretInAnswer: false });
            });
        }
        it(`lookup, ${reader}: field=id&value=<hidden id> and field=status&value=hidden find nothing`, async () => {
            const q = encodeURIComponent(JSON.stringify(target()));
            const byId = await call(reader, `/api/ottaorm/comments?where=${q}&field=id&value=${ids.hList}`);
            const byStatus = await call(reader, `/api/ottaorm/comments?where=${q}&field=status&value=hidden`);
            expect({
                byId: byId.status,
                byStatus: byStatus.status,
                secret: byId.text.includes('SECRET') || byStatus.text.includes('SECRET'),
            }).toEqual({ byId: 404, byStatus: 404, secret: false });
        });
        it(`uniqueness check, ${reader}: /comments/unique answers 404 (Comment.find('unique') finds nothing)`, async () => {
            const res = await call(
                reader,
                `/api/ottaorm/comments/unique?uniqueField=body&uniqueValue=${encodeURIComponent('SECRET hidden hList')}`,
            );
            expect({ status: res.status, unique: res.body?.unique }).toEqual({ status: 404, unique: undefined });
        });
        it(`CrudHub, ${reader}: the admin hub's comment list and row are refused (not an admin)`, async () => {
            const all = await call(reader, '/api/admin/crudhub/comments');
            const one = await call(reader, `/api/admin/crudhub/comments/${ids.hList}`);
            expect({
                listRefused: all.status === 401 || all.status === 403,
                rowRefused: one.status === 401 || one.status === 403,
                secret: all.text.includes('SECRET') || one.text.includes('SECRET'),
            }).toEqual({ listRefused: true, rowRefused: true, secret: false });
        });
        it(`GET by id, ${reader}: hidden, pending guest and pending authored answer 404`, async () => {
            for (const key of ['hList', 'gList', 'sList']) {
                const res = await call(reader, `/api/ottaorm/comments/${ids[key]}`);
                expect({ key, ...revealed(res) }).toEqual({ key, status: 404, ...NOTHING });
            }
        });
    }
});

describe('what must keep working', () => {
    it('the author sees and reacts to their own pending comment', async () => {
        const id = ids.sOwn;
        const get = await call('sam', `/api/ottaorm/comments/${id}`);
        expect({ status: get.status, body: get.body?.body }).toEqual({ status: 200, body: 'SECRET pending sOwn' });
        const res = await call('sam', `/api/ottaorm/comments/${id}`, { method: 'PATCH', body: { _reaction: '👍' } });
        expect({ status: res.status, body: res.body?.body, samReacted: await reactedBy(id, 'sam') }).toEqual({
            status: 200,
            body: 'SECRET pending sOwn',
            samReacted: true,
        });
    });

    it('a moderator reads and reacts to a hidden comment, and lists unpublished ones', async () => {
        const id = ids.hMod;
        const get = await call('pat', `/api/ottaorm/comments/${id}`);
        expect({ status: get.status, body: get.body?.body }).toEqual({ status: 200, body: 'SECRET hidden hMod' });
        const res = await call('pat', `/api/ottaorm/comments/${id}`, { method: 'PATCH', body: { _reaction: '❤️' } });
        expect({ status: res.status, rowStatus: res.body?.status, patReacted: await reactedBy(id, 'pat') }).toEqual({
            status: 200,
            rowStatus: 'hidden',
            patReacted: true,
        });
        const all = await list('pat', { targetType: 'post', targetId: postId, status: { $in: ['hidden', 'pending'] } });
        expect(all.rows.some((r) => r.id === ids.hList)).toBe(true);
        expect(all.rows.some((r) => r.id === ids.gList)).toBe(true);
    });

    it('anyone signed in toggles a reaction on a visible comment, on then off', async () => {
        const id = ids.visible;
        const on = await call('kim', `/api/ottaorm/comments/${id}`, { method: 'PATCH', body: { _reaction: '👍' } });
        expect({ status: on.status, body: on.body?.body, reactions: on.body?.reactions }).toEqual({
            status: 200,
            body: 'public visible',
            reactions: { '👍': ['kim'] },
        });
        const off = await call('kim', `/api/ottaorm/comments/${id}`, { method: 'PATCH', body: { _reaction: '👍' } });
        expect({ status: off.status, reactions: off.body?.reactions, kimReacted: await reactedBy(id, 'kim') }).toEqual({
            status: 200,
            reactions: {},
            kimReacted: false,
        });
    });

    it('a non-author editing a visible comment is refused (403) and the body is unchanged', async () => {
        const res = await call('kim', `/api/ottaorm/comments/${ids.visibleEdit}`, {
            method: 'PATCH',
            body: { body: 'kim was here' },
        });
        expect({ status: res.status, stored: await storedBody(ids.visibleEdit) }).toEqual({
            status: 403,
            stored: 'public visibleEdit',
        });
    });

    it('an unknown id answers 404 to GET, a reaction and an edit', async () => {
        const get = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`);
        const react = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`, {
            method: 'PATCH',
            body: { _reaction: '👍' },
        });
        const edit = await call('kim', `/api/ottaorm/comments/${UNKNOWN_ID}`, { method: 'PATCH', body: { body: 'x' } });
        expect([get.status, react.status, edit.status]).toEqual([404, 404, 404]);
    });

    it('the author replies under his own pending comment, and a moderator under a hidden one', async () => {
        for (const [reader, key] of [
            ['sam', 'sReplyOwn'],
            ['pat', 'hReplyMod'],
        ] as const) {
            const res = await call(reader, '/api/ottaorm/comments', {
                method: 'POST',
                body: { body: `reply by ${reader}`, targetType: 'post', targetId: postId, parentId: ids[key] },
            });
            expect({ reader, status: res.status, depth: res.body?.depth, parentId: res.body?.parentId }).toEqual({
                reader,
                status: 201,
                depth: 1,
                parentId: ids[key],
            });
        }
    });

    it('the author edits his own pending comment, and a moderator publishes a guest comment', async () => {
        const edit = await call('sam', `/api/ottaorm/comments/${ids.sEditOwn}`, {
            method: 'PATCH',
            body: { body: 'sam edited this' },
        });
        const publish = await call('pat', `/api/ottaorm/comments/${ids.gPublish}`, {
            method: 'PATCH',
            body: { status: 'active' },
        });
        expect({
            edit: edit.status,
            edited: await storedBody(ids.sEditOwn),
            publish: publish.status,
            published: (await Comment.find(ids.gPublish))?.get('status'),
        }).toEqual({ edit: 200, edited: 'sam edited this', publish: 200, published: 'active' });
    });

    it('a reply to a visible comment by kim is accepted at depth 1', async () => {
        const res = await call('kim', '/api/ottaorm/comments', {
            method: 'POST',
            body: { body: 'reply to visible', targetType: 'post', targetId: postId, parentId: ids.visibleEdit },
        });
        expect({ status: res.status, depth: res.body?.depth, parentId: res.body?.parentId }).toEqual({
            status: 201,
            depth: 1,
            parentId: ids.visibleEdit,
        });
    });
});

describe('comments on a post that is not open to everyone', () => {
    const posts: Record<string, { id: string; comment: string }> = {};
    const unlock = async (id: string) =>
        signUnlockToken(String(env.AUTH_SECRET), {
            postId: id,
            appId,
            organizationId: null,
            // The hash the post has, as the unlock route would sign it
            passwordHash: String((await Post.find(id))!.get('passwordHash')),
        });
    const list = (reader: Reader, id: string, headers: Record<string, string> = {}) =>
        call(
            reader,
            `/api/ottaorm/comments?where=${encodeURIComponent(JSON.stringify({ targetType: 'post', targetId: id }))}`,
            { headers },
        );

    beforeAll(async () => {
        const cases = {
            // A draft with a password: a token for it is rightly signed, and still opens nothing
            draft: { status: 'draft', isProtected: true, passwordHash: 'z'.repeat(32) },
            archived: { status: 'archived' },
            scheduled: { status: 'scheduled', publishAt: Date.now() + 86_400_000 },
            locked: { status: 'published', isProtected: true, passwordHash: 'x'.repeat(32) },
            lockedToo: { status: 'published', isProtected: true, passwordHash: 'y'.repeat(32) },
        };
        for (const [name, fields] of Object.entries(cases)) {
            const post = await Post.create({
                title: name,
                slug: `shut-${name}`,
                appId,
                organizationId: null,
                userId: 'pat',
                authorId: 'pat',
                ...fields,
            } as never);
            const id = String(post.get('id'));
            const comment = await Comment.create({
                targetType: 'post',
                targetId: id,
                organizationId: null,
                appId,
                body: `SECRET on ${name}`,
                userId: 'sam',
            } as never);
            posts[name] = { id, comment: String(comment.get('id')) };
        }
    });

    for (const name of ['draft', 'archived', 'scheduled'] as const) {
        it(`${name}: strangers find no post, by its id or by a comment's id, and a moderator reads on`, async () => {
            for (const reader of ['anon', 'kim'] as const) {
                const listed = await list(reader, posts[name].id);
                expect(listed.status).toBe(404);
                expect(listed.text).not.toContain('SECRET');
                expect((await call(reader, `/api/ottaorm/comments/${posts[name].comment}`)).status).toBe(404);
            }
            expect((await list('pat', posts[name].id)).text).toContain('SECRET');
        });
    }

    it('locked: asks for the password, and shows the comments to a reader who unlocked it', async () => {
        const refused = await list('kim', posts.locked.id);
        expect(refused.status).toBe(403);
        expect(refused.body.code).toBe('POST_LOCKED');
        expect(refused.text).not.toContain('SECRET');

        const { token } = await unlock(posts.locked.id);
        expect((await list('kim', posts.locked.id, { 'x-post-unlock': token })).text).toContain('SECRET');
        // The proof is for this post only
        expect((await list('kim', posts.lockedToo.id, { 'x-post-unlock': token })).status).toBe(403);
    });

    it('locked: one comment by its id is not found until the post is unlocked, to read, edit or react', async () => {
        const path = `/api/ottaorm/comments/${posts.locked.comment}`;
        const { token } = await unlock(posts.locked.id);
        for (const init of [
            {},
            { method: 'PATCH', body: { _reaction: '👍' } },
            { method: 'PUT', body: { body: 'x' } },
        ]) {
            const refused = await call('kim', path, init);
            expect(refused.status).toBe(404);
            expect(refused.text).not.toContain('SECRET');
        }
        expect(await reactedBy(posts.locked.comment, 'kim')).toBe(false);
        expect((await call('kim', path, { headers: { 'x-post-unlock': token } })).text).toContain('SECRET');
    });

    it('locked: a server without a signing secret lets nobody in by token', async () => {
        const { token } = await unlock(posts.locked.id);
        const secret = env.AUTH_SECRET;
        env.AUTH_SECRET = '' as never;
        try {
            expect((await list('anon', posts.locked.id, { 'x-post-unlock': token })).status).toBe(403);
        } finally {
            env.AUTH_SECRET = secret;
        }
    });

    it('draft: a password token opens nothing, not even one made for the draft itself', async () => {
        const { token } = await unlock(posts.draft.id);
        expect((await list('kim', posts.draft.id, { 'x-post-unlock': token })).status).toBe(404);
    });

    it('draft: strangers cannot comment on it, or react to or edit a comment there', async () => {
        const target = { targetType: 'post', targetId: posts.draft.id };
        const added = await call('kim', '/api/ottaorm/comments', { method: 'POST', body: { ...target, body: 'hi' } });
        expect(added.status).toBe(404);
        const path = `/api/ottaorm/comments/${posts.draft.comment}`;
        for (const body of [{ _reaction: '👍' }, { body: 'kim was here' }]) {
            expect((await call('kim', path, { method: 'PATCH', body })).status).toBe(404);
        }
        expect(await reactedBy(posts.draft.comment, 'kim')).toBe(false);
        expect(await storedBody(posts.draft.comment)).toBe('SECRET on draft');
    });

    it("draft: a guest's comment does not count as the comment of whoever is signed out", async () => {
        const guest = await Comment.create({
            targetType: 'post',
            targetId: posts.draft.id,
            organizationId: null,
            appId,
            body: 'SECRET from a guest',
            authorName: 'Gail',
        } as never);
        guest.set('status', 'active');
        await guest.save();
        const read = await call('anon', `/api/ottaorm/comments/${String(guest.get('id'))}`);
        expect(read.status).toBe(404);
        expect(read.text).not.toContain('SECRET');
    });

    it('leaves people their own comment, wherever it is', async () => {
        expect((await call('sam', `/api/ottaorm/comments/${posts.draft.comment}`)).status).toBe(200);
    });
});
