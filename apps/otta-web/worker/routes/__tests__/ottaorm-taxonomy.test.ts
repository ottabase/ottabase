// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Platform blog mode (the template's default): tags, categories and series are ONE app-wide
// vocabulary. Who may write them, and the post<->term links, through the generic CRUD route
// `/api/ottaorm/*`. Real Worker fetch handler, real session cookies, real SQLite. The newcomer is
// provisioned the way sign-up provisions everyone after the first user: their own workspace and
// the RBAC role `features.authBehavior.signupRole` names (the template ships 'owner').

import { bootstrapFirstUser, createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Post, PostCategory, PostCategoryLink, PostSeries, PostTag, PostTagLink } from '@ottabase/ottablog';
import { autoInit } from '@ottabase/ottaorm';
import { Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';
import { provisionDefaultOrganizationForUser, signupRoleFallbacks } from '../../lib/user-provisioning';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let appId = '';
const cookies: Record<string, string> = {};

let patWorkspace = '';
let samWorkspace = '';
let samAssignedRole = '';
let patPostId = '';
const tagIds: Record<string, string> = {};
let categoryId = '';
let patLinkId = '';

async function call(path: string, as: string | null, init: RequestInit = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (as) headers.set('cookie', cookies[as]);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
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

const send = (method: string, path: string, as: string | null, body?: unknown) =>
    call(path, as, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

const idOf = (res: { body: any }) => String(res.body?.data?.id ?? res.body?.id ?? '');

/** The shared Map KV plus the metadata reads the session registry makes. */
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

async function signIn(id: string) {
    const { cookie } = await createSessionCookieForUser(
        { id, email: `${id}@acme.test`, name: id, authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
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
    // Registers the models and RLS through the app's own path, as the first request would.
    await call('/api/health', null);
    appId = getOttabaseConfig(env).appId;
    expect(getOttabaseConfig(env).features.ottablog.mode).toBe('platform');

    // The platform owner, as the first sign-in makes them: a system grant and a personal workspace.
    await User.create({ id: 'pat', email: 'pat@acme.test', name: 'pat' } as never);
    const boot = await bootstrapFirstUser(env as never, { id: 'pat', email: 'pat@acme.test', name: 'pat' });
    expect(boot.isPlatformOwner).toBe(true);
    patWorkspace = String(boot.organizationId);

    // A stranger who registers: their own workspace and the shipped sign-up role.
    await Role.ensureDefaultRoles();
    const sam = (await User.create({ id: 'sam', email: 'sam@acme.test', name: 'sam' } as never)) as User;
    const provisioned = await provisionDefaultOrganizationForUser({
        user: sam as never,
        email: 'sam@acme.test',
        name: 'sam',
        organizationRole: 'owner',
        roleFallbacks: signupRoleFallbacks(),
        appId,
    });
    samWorkspace = provisioned.organizationId;
    samAssignedRole = provisioned.assignedRole;

    await signIn('pat');
    await signIn('sam');

    // The platform's own published post, in the platform owner's workspace.
    const post = (await Post.create({
        title: 'Release 1.0',
        slug: 'release-1-0',
        status: 'published',
        appId,
        organizationId: patWorkspace,
        userId: 'pat',
        authorId: 'pat',
    } as never)) as Post;
    patPostId = String(post.get('id'));

    // The vocabulary, created by the platform owner through the same route (one term per case).
    for (const key of ['rename', 'remove', 'link', 'unlink', 'own', 'anon']) {
        const res = await send('POST', '/api/ottaorm/post_tags', 'pat', { name: `Tag ${key}`, slug: `tag-${key}` });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        tagIds[key] = idOf(res);
        expect(tagIds[key]).toBeTruthy();
    }
    const cat = await send('POST', '/api/ottaorm/categories', 'pat', { name: 'News', slug: 'news' });
    expect(cat.status, JSON.stringify(cat.body)).toBe(201);
    categoryId = idOf(cat);

    // An existing tag on the platform's post.
    const link = (await PostTagLink.create({ postId: patPostId, tagId: tagIds.unlink } as never)) as PostTagLink;
    patLinkId = String(link.get('id'));
}, 60_000);

describe('a freshly signed-up workspace owner (org:admin in their own workspace only)', () => {
    it('really is the shipped sign-up role, active in their own workspace (setup probe)', async () => {
        expect(signupRoleFallbacks()).toEqual(['owner']);
        expect(samAssignedRole).toBe('owner');
        // Their session resolves their workspace: a draft post there is accepted.
        const res = await send('POST', '/api/ottaorm/posts', 'sam', {
            title: 'Sam draft',
            slug: 'sam-draft',
            status: 'draft',
        });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        const stored = await Post.find(idOf(res));
        expect(stored?.get('organizationId')).toBe(samWorkspace);
    });

    it('cannot rename an app-wide tag', async () => {
        const res = await send('PATCH', `/api/ottaorm/post_tags/${tagIds.rename}`, 'sam', { name: 'Buy now' });
        expect(res.status).toBe(403);
        const tag = await PostTag.find(tagIds.rename);
        expect(tag?.get('name')).toBe('Tag rename');
    });

    it('cannot delete an app-wide tag', async () => {
        const res = await send('DELETE', `/api/ottaorm/post_tags/${tagIds.remove}`, 'sam');
        expect(res.status).toBe(403);
        expect(await PostTag.find(tagIds.remove)).toBeTruthy();
    });

    it('cannot create an app-wide category', async () => {
        const res = await send('POST', '/api/ottaorm/categories', 'sam', { name: 'Spam', slug: 'spam' });
        expect(res.status).toBe(403);
        expect(await PostCategory.first({ appId, slug: 'spam' })).toBeNull();
    });

    it('cannot create an app-wide series', async () => {
        const res = await send('POST', '/api/ottaorm/series', 'sam', { title: 'Spam series', slug: 'spam-series' });
        expect(res.status).toBe(403);
        expect(await PostSeries.first({ appId, slug: 'spam-series' })).toBeNull();
    });

    it("cannot tag another organization's post", async () => {
        const res = await send('POST', '/api/ottaorm/post_tag_links', 'sam', { postId: patPostId, tagId: tagIds.link });
        // Refused either way: forbidden, or "no such post" as editing the post itself answers.
        expect([403, 404]).toContain(res.status);
        expect(await PostTagLink.first({ postId: patPostId, tagId: tagIds.link })).toBeNull();
    });

    it("cannot categorize another organization's post", async () => {
        const res = await send('POST', '/api/ottaorm/post_category_links', 'sam', { postId: patPostId, categoryId });
        expect([403, 404]).toContain(res.status);
        expect(await PostCategoryLink.first({ postId: patPostId, categoryId })).toBeNull();
    });

    it("cannot strip a tag from another organization's post", async () => {
        const res = await send('DELETE', `/api/ottaorm/post_tag_links/${patLinkId}`, 'sam');
        expect([403, 404]).toContain(res.status);
        expect(await PostTagLink.find(patLinkId)).toBeTruthy();
    });

    it('a link whose post is gone is cleared by a platform admin and by nobody else', async () => {
        const orphan = (await PostTagLink.create({
            postId: 'post-that-is-gone',
            tagId: tagIds.own,
        } as never)) as PostTagLink;
        const id = String(orphan.get('id'));

        expect((await send('DELETE', `/api/ottaorm/post_tag_links/${id}`, 'sam')).status).toBe(404);
        expect(await PostTagLink.find(id)).toBeTruthy();

        expect((await send('DELETE', `/api/ottaorm/post_tag_links/${id}`, 'pat')).status).toBe(200);
        expect(await PostTagLink.find(id)).toBeNull();
    });
});

describe('the core `tags` model (listed in the gate and the allowlist)', () => {
    it('is not reachable through the route for anyone (it has no registered model)', async () => {
        const asSam = await send('POST', '/api/ottaorm/tags', 'sam', { name: 'Core', slug: 'core-sam' });
        const asPat = await send('POST', '/api/ottaorm/tags', 'pat', { name: 'Core', slug: 'core-pat' });
        // Today both answer 404 MODEL_NOT_FOUND: the core Tag model is not registered for the route.
        expect(asSam.status).not.toBe(201);
        expect(asPat.status).toBe(404);
    });
});

describe('what stays as it was', () => {
    it('the platform owner (system-scoped grant) manages the vocabulary', async () => {
        const series = await send('POST', '/api/ottaorm/series', 'pat', { title: 'Guides', slug: 'guides' });
        expect(series.status, JSON.stringify(series.body)).toBe(201);
        const tag = await send('POST', '/api/ottaorm/post_tags', 'pat', { name: 'Owner tag', slug: 'owner-tag' });
        expect(tag.status).toBe(201);
        const renamed = await send('PATCH', `/api/ottaorm/post_tags/${idOf(tag)}`, 'pat', { name: 'Owner tag 2' });
        expect(renamed.status).toBe(200);
        const linked = await send('POST', '/api/ottaorm/post_tag_links', 'pat', {
            postId: patPostId,
            tagId: idOf(tag),
        });
        expect(linked.status).toBe(201);
    });

    it('an anonymous caller is refused', async () => {
        const res = await send('PATCH', `/api/ottaorm/post_tags/${tagIds.anon}`, null, { name: 'Anon' });
        expect(res.status).toBe(403);
        expect((await PostTag.find(tagIds.anon))?.get('name')).toBe('Tag anon');
        const del = await send('DELETE', `/api/ottaorm/post_tags/${tagIds.anon}`, null);
        expect(del.status).toBe(403);
    });

    it("a workspace owner cannot edit another organization's post itself", async () => {
        const res = await send('PATCH', `/api/ottaorm/posts/${patPostId}`, 'sam', { title: 'Defaced' });
        expect([403, 404]).toContain(res.status);
        expect((await Post.find(patPostId))?.get('title')).toBe('Release 1.0');
    });

    it('a workspace owner can still read the vocabulary', async () => {
        const res = await call('/api/ottaorm/post_tags', 'sam');
        expect(res.status).toBe(200);
    });

    it('a workspace owner tags and untags their OWN post with an existing term (the editor does this)', async () => {
        const mine = await send('POST', '/api/ottaorm/posts', 'sam', {
            title: 'Sam post',
            slug: 'sam-post',
            status: 'draft',
        });
        expect(mine.status).toBe(201);
        const linked = await send('POST', '/api/ottaorm/post_tag_links', 'sam', {
            postId: idOf(mine),
            tagId: tagIds.own,
        });
        expect(linked.status, JSON.stringify(linked.body)).toBe(201);
        const unlinked = await send('DELETE', `/api/ottaorm/post_tag_links/${idOf(linked)}`, 'sam');
        expect(unlinked.status).toBe(200);
    });
});
