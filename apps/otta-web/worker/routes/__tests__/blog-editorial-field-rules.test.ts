// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The blog's own write routes (photo journals, import) hand author input to models whose field
// rules are stricter than the route's own checks: a post title needs 3 characters, a tag or a
// category 2 (a tag at most 50), a series 3. When a rule refuses the write, the author must get a
// 4xx that names the field, as /api/ottaorm/posts gives for the same title, never a 500.
// getSession is stubbed with a platform administrator; the Worker fetch handler, the blog router,
// the models and the SQLite database are all real.

import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

vi.mock('@ottabase/auth/backend', async () => {
    const actual = await vi.importActual<Record<string, unknown>>('@ottabase/auth/backend');
    return { ...actual, getSession: vi.fn() };
});

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;

async function call(path: string, init: RequestInit = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.body) headers.set('content-type', 'application/json');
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

const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });

/** A refused write is a 4xx whose message names the field; an accepted one is a 2xx. Never a 5xx. */
function expectClientAnswer(res: { status: number; body: any }, field: RegExp) {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(500);
    if (res.status >= 400) expect(String(res.body?.error ?? '')).toMatch(field);
}

const photo = (extra: Record<string, unknown> = {}) => ({
    id: 'm1',
    image: 'https://images.test/city.jpg',
    ...extra,
});

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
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
    await call('/api/health');

    await Organization.create({
        id: 'ws-pola',
        name: 'ws-pola',
        slug: 'ws-pola',
        ownerId: 'nobody',
        status: 'active',
        plan: 'free',
    } as never);
    const owner = (await Role.create({
        name: 'test_platform_owner',
        permissions: JSON.stringify(['*:*']),
    } as never)) as Role;
    const pola = (await User.create({ id: 'pola', email: 'pola@acme.test', name: 'pola' } as never)) as User;
    await OrganizationMember.create({
        userId: 'pola',
        organizationId: 'ws-pola',
        role: 'owner',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await pola.assignRole(String(owner.get('id')), undefined, 'system');
    vi.mocked(getSession).mockResolvedValue({
        user: { id: 'pola', organizationId: 'ws-pola', roles: [], permissions: ['*:*'], platformAdmin: true },
    } as never);
}, 60_000);

describe('the generic posts route, for reference', () => {
    it('answers 422 VALIDATION_ERROR with field errors for a two-letter title', async () => {
        const res = await call(
            '/api/ottaorm/posts',
            json('POST', {
                title: 'NY',
                slug: 'ny-generic',
                status: 'draft',
                content: { blocks: [{ type: 'paragraph', data: { text: 'Body' } }] },
            }),
        );
        expect(res.status).toBe(422);
        expect(res.body).toMatchObject({
            error: 'Validation failed: Title must be at least 3 characters',
            code: 'VALIDATION_ERROR',
            fieldErrors: { title: ['Title must be at least 3 characters'] },
        });
    });
});

describe('photo journal titles shorter than the post title rule', () => {
    let romeId = '';

    it('creates a journal titled "Rome"', async () => {
        const res = await call(
            '/api/blog/photo-journals',
            json('POST', { title: 'Rome', photos: [photo()], status: 'draft' }),
        );
        expect(res.status).toBe(201);
        romeId = String(res.body?.id ?? '');
        expect(romeId).not.toBe('');
    });

    it('answers 400 with the title rule for a journal titled "NY"', async () => {
        const res = await call(
            '/api/blog/photo-journals',
            json('POST', { title: 'NY', photos: [photo()], status: 'draft' }),
        );
        expectClientAnswer(res, /title/i);
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({
            error: 'Photo journal title must be at least 3 characters',
            code: 'VALIDATION_ERROR',
        });
    });

    it('answers 400 with the title rule when a journal is renamed "NY", and keeps its title', async () => {
        const res = await call(`/api/blog/photo-journals/${romeId}`, json('PATCH', { title: 'NY' }));
        expectClientAnswer(res, /title/i);
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Photo journal title must be at least 3 characters');
        const { Post } = await import('@ottabase/ottablog');
        expect((await Post.find(romeId))?.get('title')).toBe('Rome');
    });

    it('answers 422 with the title in fieldErrors when a photo post titled "NY" goes through generic CRUD', async () => {
        const res = await call(
            '/api/ottaorm/posts',
            json('POST', {
                title: 'NY',
                slug: 'ny-photo-generic',
                status: 'draft',
                contentType: 'photo',
                photoAlbum: [photo()],
            }),
        );
        expect(res.status, JSON.stringify(res.body)).toBe(422);
        expect(res.body).toMatchObject({
            error: 'Photo journal title must be at least 3 characters',
            fieldErrors: { title: ['Photo journal title must be at least 3 characters'] },
        });
    });

    it('gives an untitled journal the date title when its lead photograph is labelled "NY"', async () => {
        const res = await call(
            '/api/blog/photo-journals',
            json('POST', { photos: [photo({ title: 'NY' })], status: 'draft' }),
        );
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        expect(res.body.title).toMatch(/^Photo journal · \d{4}-\d{2}-\d{2}$/);
    });
});

describe('blog import against the model field rules', () => {
    const importPosts = (posts: unknown[]) => call('/api/blog/import', json('POST', { posts }));
    const body = { blocks: [{ type: 'paragraph', data: { text: 'Body' } }] };

    it('imports a post with a usable title (control)', async () => {
        const res = await importPosts([{ title: 'Rome walk', slug: 'rome-walk', status: 'draft', content: body }]);
        expect(res.status).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['rome-walk']);
    });

    it('skips a two-letter title with a reason instead of failing the whole batch', async () => {
        const res = await importPosts([
            { title: 'Paris walk', slug: 'paris-walk', status: 'draft', content: body },
            { title: 'NY', slug: 'ny-walk', status: 'draft', content: body },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['paris-walk']);
        expect(res.body.skipped).toEqual([{ slug: 'ny-walk', reason: 'Title must be at least 3 characters' }]);
    });

    it('imports the post and drops a two-letter series title, with a warning naming it', async () => {
        const res = await importPosts([
            { title: 'Series post', slug: 'series-post', status: 'draft', content: body, series: 'ab' },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['series-post']);
        expect(res.body.warnings).toContainEqual({
            slug: 'series-post',
            message: expect.stringMatching(/^Series "ab" was left out: .*3 characters/),
        });
    });

    it('imports the post and drops a one-letter tag name, with a warning naming it', async () => {
        const res = await importPosts([
            { title: 'Tagged post', slug: 'tagged-post', status: 'draft', content: body, tags: ['a', 'travel'] },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['tagged-post']);
        expect(res.body.warnings).toEqual([
            { slug: 'tagged-post', message: 'Tag "a" was left out: must be at least 2 characters' },
        ]);
    });

    it('imports the post and drops a one-letter category name, with a warning naming it', async () => {
        const res = await importPosts([
            { title: 'Filed post', slug: 'filed-post', status: 'draft', content: body, categories: ['x'] },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['filed-post']);
        expect(res.body.warnings).toContainEqual({
            slug: 'filed-post',
            message: expect.stringMatching(/^Category "x" was left out: /),
        });
    });

    it('drops a tag name of 51 characters (the tag model allows 50)', async () => {
        const res = await importPosts([
            { title: 'Long tag post', slug: 'long-tag-post', status: 'draft', content: body, tags: ['t'.repeat(51)] },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.created.map((p: { slug: string }) => p.slug)).toEqual(['long-tag-post']);
        expect(res.body.warnings).toContainEqual({
            slug: 'long-tag-post',
            message: expect.stringMatching(/^Tag "t+" was left out: .*50 characters/),
        });
    });

    it('skips a title of 201 characters with the title rule', async () => {
        const res = await importPosts([
            { title: 'T'.repeat(201), slug: 'very-long-title', status: 'draft', content: body },
        ]);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.skipped).toEqual([
            { slug: 'very-long-title', reason: 'Title must be less than 200 characters' },
        ]);
    });

    // Not red on its own: together with the answers above, it shows the batch was written up to the
    // refused item, so an author told "Internal server error" has in fact half-imported.
    it('has kept the posts written before a refused item', async () => {
        const { Post } = await import('@ottabase/ottablog');
        expect(await Post.first({ slug: 'paris-walk' })).not.toBeNull();
        expect(await Post.first({ slug: 'tagged-post' })).not.toBeNull();
    });
});

describe('Studio writes with a body the route does not type-check', () => {
    // The Studio UI always sends strings; a hand-made request does not have to. The id becomes the
    // row's `name`, a string field, so the model refuses a number.
    it('does not fail with a 500 when a theme id is a number', async () => {
        const res = await call('/api/blog/studio/theme/activate', json('POST', { themeId: 123 }));
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body).toMatchObject({ error: 'themeId must be a string', code: 'VALIDATION_ERROR' });
    });

    it('does not fail with a 500 when a plugin id is a number', async () => {
        const res = await call('/api/blog/studio/plugin/enable', json('POST', { pluginId: 7, enabled: true }));
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body).toMatchObject({ error: 'pluginId must be a string', code: 'VALIDATION_ERROR' });
    });
});
