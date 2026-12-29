// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A protected post gives a reader who knows its password an unlock token, good for two hours, and the comments of the
// post are read and written with it (`X-Post-Unlock`). When the password changes, the people who only know the old one
// are readers without the password again: their token must stop working at once, not two hours later.
//
// The real Worker over SQLite: the unlock route makes the tokens, the posts route changes the password.
//
// Who is who: pat runs the blog and wrote the posts. sam wrote the comments. kim is signed in and is neither. anon is
// signed out. Each test has a post of its own.

import { bootstrapFirstUser, createSessionCookieForUser, hashPassword } from '@ottabase/auth/backend';
import { Comment, CommentReaction } from '@ottabase/comments';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post, UNLOCK_TOKEN_TTL_MS } from '@ottabase/ottablog';
import { autoInit } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
const OLD = 'the old password';
const NEW = 'the new password';
type Reader = 'anon' | 'kim' | 'sam' | 'pat';

let env: CloudflareEnv;
let appId = '';
let made = 0;
const cookies: Record<Reader, string> = { anon: '', kim: '', sam: '', pat: '' };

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

async function call(reader: Reader, path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
    const headers = new Headers();
    if (cookies[reader]) headers.set('cookie', cookies[reader]);
    if (init.token) headers.set('x-post-unlock', init.token);
    // The blog belongs to the platform, not to pat's own workspace: the choice the organization switcher sends.
    if (reader === 'pat') headers.set('x-org-id', 'platform');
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

interface LockedPost {
    id: string;
    slug: string;
    /** sam's comment on it. */
    comment: string;
}

/** A published post behind OLD, with one comment by sam. */
async function lockedPost(): Promise<LockedPost> {
    const slug = `locked-${++made}`;
    const post = await Post.create({
        title: `Locked ${made}`,
        slug,
        status: 'published',
        contentType: 'blog',
        content: { time: 0, version: '2', blocks: [{ type: 'paragraph', data: { text: 'SECRET body' } }] },
        appId,
        organizationId: null,
        userId: 'pat',
        authorId: 'pat',
        isProtected: true,
        passwordHash: await hashPassword(OLD),
    } as never);
    const id = String(post.get('id'));
    const comment = await Comment.create({
        targetType: 'post',
        targetId: id,
        organizationId: null,
        appId,
        body: 'SECRET comment',
        userId: 'sam',
    } as never);
    return { id, slug, comment: String(comment.get('id')) };
}

const unlock = (post: LockedPost, password: string) =>
    call('anon', '/api/blog/posts/unlock', { method: 'POST', body: { slug: post.slug, password } });

async function tokenFor(post: LockedPost, password: string): Promise<string> {
    const res = await unlock(post, password);
    expect(res.status).toBe(200);
    expect(typeof res.body.unlockToken).toBe('string');
    return res.body.unlockToken;
}

/** The author saves the post in the editor. */
async function save(post: LockedPost, body: Record<string, unknown>) {
    const res = await call('pat', `/api/ottaorm/posts/${post.id}`, { method: 'PATCH', body });
    expect({ status: res.status, error: res.body?.error }).toEqual({ status: 200, error: undefined });
}

const list = (reader: Reader, post: LockedPost, token?: string) => {
    const where = encodeURIComponent(JSON.stringify({ targetType: 'post', targetId: post.id, status: 'active' }));
    return call(reader, `/api/ottaorm/comments?where=${where}&page=1&perPage=50`, { token });
};
const write = (reader: Reader, post: LockedPost, token?: string) =>
    call(reader, '/api/ottaorm/comments', {
        method: 'POST',
        body: { targetType: 'post', targetId: post.id, body: 'written with a token' },
        token,
    });
const react = (reader: Reader, post: LockedPost, token?: string) =>
    call(reader, `/api/ottaorm/comments/${post.comment}`, { method: 'PATCH', body: { _reaction: '👍' }, token });

/** What a token opens, at each place that takes one. kim is a stranger to the post and to its comment. */
async function opens(post: LockedPost, token?: string) {
    const listed = await list('anon', post, token);
    const one = await call('kim', `/api/ottaorm/comments/${post.comment}`, { token });
    const wrote = await write('kim', post, token);
    const reacted = await react('kim', post, token);
    return {
        list: listed.status,
        listSaysSecret: listed.text.includes('SECRET'),
        oneComment: one.status,
        write: wrote.status,
        react: reacted.status,
    };
}
const EVERYTHING = { list: 200, listSaysSecret: true, oneComment: 200, write: 201, react: 200 };
const NOTHING = { list: 403, listSaysSecret: false, oneComment: 404, write: 403, react: 404 };

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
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
    await call('anon', '/api/health');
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
}, 120_000);

afterEach(() => vi.useRealTimers());

describe('an unlock token after the password of the post changed', () => {
    it('opens nothing once the author sets another password', async () => {
        const post = await lockedPost();
        const old = await tokenFor(post, OLD);
        expect((await list('anon', post, old)).status).toBe(200);

        await save(post, { password: NEW });
        expect((await unlock(post, OLD)).status).toBe(401);
        expect((await unlock(post, NEW)).status).toBe(200);

        expect(await opens(post, old)).toEqual(NOTHING);
    });

    it('opens nothing once the password was taken off and another one set', async () => {
        const post = await lockedPost();
        const old = await tokenFor(post, OLD);

        await save(post, { isProtected: false });
        await save(post, { isProtected: true, password: NEW });
        expect((await unlock(post, OLD)).status).toBe(401);

        expect(await opens(post, old)).toEqual(NOTHING);
    });
});

describe('what an unlock token must keep doing', () => {
    it('opens the comments of its post, to read, write and react; without it they stay shut', async () => {
        const post = await lockedPost();
        expect(await opens(post)).toEqual(NOTHING);
        expect(await opens(post, await tokenFor(post, OLD))).toEqual(EVERYTHING);
    });

    it('a new token, made with the new password, opens the post after the change', async () => {
        const post = await lockedPost();
        await save(post, { password: NEW });
        expect(await opens(post, await tokenFor(post, NEW))).toEqual(EVERYTHING);
    });

    it('stays good while the author edits the title and the hint and leaves the password alone', async () => {
        const post = await lockedPost();
        const token = await tokenFor(post, OLD);
        await save(post, { title: 'Another title', isProtected: true, passwordHint: 'the usual one' });
        expect(await opens(post, token)).toEqual(EVERYTHING);
    });

    it('is not needed once the password is taken off: the post is open, with an old token or with none', async () => {
        const post = await lockedPost();
        const old = await tokenFor(post, OLD);
        await save(post, { isProtected: false });
        expect(await opens(post)).toEqual(EVERYTHING);
        expect((await list('anon', post, old)).status).toBe(200);
        expect((await write('kim', post, old)).status).toBe(201);
        expect((await call('anon', `/api/blog/posts/by-slug/${post.slug}`)).text).toContain('SECRET body');
    });

    it('never opens another post, also one with the same password', async () => {
        const [mine, other] = [await lockedPost(), await lockedPost()];
        expect(await opens(other, await tokenFor(mine, OLD))).toEqual(NOTHING);
    });

    it('does not open the text of the post: only the password does, each time', async () => {
        const post = await lockedPost();
        const res = await unlock(post, OLD);
        expect(res.text).toContain('SECRET body');
        const read = await call('anon', `/api/blog/posts/by-slug/${post.slug}`, { token: res.body.unlockToken });
        expect(read.status).toBe(200);
        expect(read.body.content).toBeNull();
        expect(read.text).not.toContain('SECRET');
    });

    it('answers POST_LOCKED two hours later, exactly as with no token', async () => {
        const post = await lockedPost();
        const token = await tokenFor(post, OLD);
        const none = await list('anon', post);
        expect({ status: none.status, code: none.body.code }).toEqual({ status: 403, code: 'POST_LOCKED' });

        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + UNLOCK_TOKEN_TTL_MS - 60_000 });
        expect((await list('anon', post, token)).status).toBe(200);
        vi.setSystemTime(Date.now() + 120_000);
        const late = await list('anon', post, token);
        expect({ status: late.status, code: late.body.code, error: late.body.error }).toEqual({
            status: none.status,
            code: none.body.code,
            error: none.body.error,
        });
    });

    it('is not asked of someone who edits a comment of their own', async () => {
        const post = await lockedPost();
        const edited = await call('sam', `/api/ottaorm/comments/${post.comment}`, {
            method: 'PATCH',
            body: { body: 'better words' },
        });
        expect(edited.status).toBe(200);
        expect((await Comment.find(post.comment))?.get('body')).toBe('better words');
    });

    it('is asked of someone who reacts to a comment by another person', async () => {
        const post = await lockedPost();
        const refused = await react('kim', post);
        expect({ status: refused.status, code: refused.body.code }).toEqual({ status: 404, code: 'NOT_FOUND' });
        expect((await CommentReaction.reactionsFor([post.comment])).get(post.comment) ?? {}).toEqual({});
        expect((await react('kim', post, await tokenFor(post, OLD))).status).toBe(200);
    });
});

describe('the text of a protected post in another language', () => {
    const TEXT = (words: string) => ({ blocks: [{ type: 'paragraph', data: { text: words } }] });
    const found = async (words: string) => {
        const { status, body } = await call('anon', `/api/blog/posts?lang=fr&search=${encodeURIComponent(words)}`);
        return { status, slugs: ((body?.data ?? []) as Array<{ slug: string }>).map((post) => post.slug).sort() };
    };

    beforeAll(async () => {
        const { OttablogSettings, PostTranslation } = await import('@ottabase/ottablog');
        await OttablogSettings.create({
            appId,
            organizationId: null,
            defaultLanguage: 'en',
            supportedLanguages: [
                { code: 'en', name: 'English', nativeName: 'English' },
                { code: 'fr', name: 'French', nativeName: 'Francais' },
            ],
            fallbackToDefault: true,
        } as never);
        const languages = (await OttablogSettings.forScope({ appId, organizationId: null }))!.config();
        const post = async (slug: string, isProtected: boolean, french: string) => {
            const made = await Post.create({
                title: `In English ${slug}`,
                slug,
                status: 'published',
                contentType: 'blog',
                content: TEXT('english words'),
                appId,
                organizationId: null,
                userId: 'pat',
                authorId: 'pat',
                publishedAt: Date.now() - 1000,
                ...(isProtected && { isProtected: true, passwordHash: await hashPassword(OLD) }),
            } as never);
            await PostTranslation.createForPost(
                String(made.get('id')),
                {
                    language: 'fr',
                    title: `Titre ${slug}`,
                    slug: `fr-${slug}`,
                    status: 'published',
                    content: TEXT(french),
                    appId,
                    organizationId: null,
                } as never,
                languages,
            );
        };
        await post('locked-tr', true, 'le code de lancement est 7391');
        await post('open-tr', false, 'la recette du pain est 7391');
    });

    it('is not searched: a right guess and a wrong one give the same answer', async () => {
        expect(await found('lancement est 73')).toEqual({ status: 200, slugs: [] });
        expect(await found('lancement est 74')).toEqual({ status: 200, slugs: [] });
        // What it has in common with an open post finds the open one alone
        expect(await found('est 7391')).toEqual({ status: 200, slugs: ['fr-open-tr'] });
    });

    it('is still found by what a list shows of it, and an open post by its text', async () => {
        expect(await found('Titre locked-tr')).toEqual({ status: 200, slugs: ['fr-locked-tr'] });
        expect(await found('recette du pain')).toEqual({ status: 200, slugs: ['fr-open-tr'] });
    });
});
