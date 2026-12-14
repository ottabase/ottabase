// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// In platform-blog mode (the default) the blog is one public surface for the whole app. A sign-up
// owns a workspace and can be granted posts:publish there, but publishing to the shared public blog
// is reserved for a platform administrator: an organization is not the public blog's owner, so its
// post must not surface on the shared blog. getSession is stubbed with what it would build for these
// people from the roles seeded below; the Worker fetch handler, the CRUD policy path and the SQLite
// database are all real.

import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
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

/** One request through the real Worker fetch handler. */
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

/** The session the route sees for a caller, as getSession would build it from the database. */
function signIn(userId: string | null, organizationId = 'ws-tory', permissions: string[] = [], platformAdmin = false) {
    vi.mocked(getSession).mockResolvedValue(
        userId === null
            ? null
            : ({ user: { id: userId, organizationId, roles: [], permissions, platformAdmin } } as never),
    );
}

const createPost = (slug: string, status: string) =>
    call('/api/ottaorm/posts', {
        method: 'POST',
        body: JSON.stringify({
            title: slug,
            slug,
            status,
            content: { blocks: [{ type: 'paragraph', data: { text: 'Body' } }] },
        }),
    });

const PUBLISHER = ['posts:read', 'posts:create', 'posts:update', 'posts:publish'];

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
    } as unknown as CloudflareEnv;
    // The blog is in platform mode here, the product default: one public surface for the whole app.
    expect(getOttabaseConfig(env).features.ottablog.mode).toBe('platform');
    const result = await autoInit({
        driver: createD1Driver(d1),
        schema: getAllSchemas(),
        customMigrations: buildAppMigrations(),
        suppressIndexes: packages.suppressIndexes(),
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    await call('/api/health');

    for (const id of ['ws-tory', 'ws-pola']) {
        await Organization.create({
            id,
            name: id,
            slug: id,
            ownerId: 'nobody',
            status: 'active',
            plan: 'free',
        } as never);
    }
    const publisher = (await Role.create({
        name: 'test_publisher',
        permissions: JSON.stringify(PUBLISHER),
    } as never)) as Role;
    const owner = (await Role.create({
        name: 'test_platform_owner',
        permissions: JSON.stringify(['*:*']),
    } as never)) as Role;

    // Tory: a sign-up who owns her workspace and holds posts:publish there, no platform authority.
    const tory = (await User.create({ id: 'tory', email: 'tory@acme.test', name: 'tory' } as never)) as User;
    await OrganizationMember.create({
        userId: 'tory',
        organizationId: 'ws-tory',
        role: 'owner',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await tory.assignRole(String(publisher.get('id')), undefined, 'ws-tory');

    // Pola: a platform administrator, '*:*' from a system grant.
    const pola = (await User.create({ id: 'pola', email: 'pola@acme.test', name: 'pola' } as never)) as User;
    await OrganizationMember.create({
        userId: 'pola',
        organizationId: 'ws-pola',
        role: 'owner',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await pola.assignRole(String(owner.get('id')), undefined, 'system');
}, 60_000);

describe('publishing to the platform blog in platform mode', () => {
    it('refuses a sign-up with posts:publish in their own workspace', async () => {
        signIn('tory', 'ws-tory', PUBLISHER);
        const res = await createPost('tory-live', 'published');
        expect(res.status).toBe(403);
    });

    let draftId = '';
    it('lets that sign-up save a draft', async () => {
        signIn('tory', 'ws-tory', PUBLISHER);
        const res = await createPost('tory-draft', 'draft');
        expect(res.status).toBeLessThan(300);
        draftId = String(res.body?.data?.id ?? res.body?.id ?? '');
        expect(draftId).not.toBe('');
    });

    it('refuses that sign-up turning the draft live, published or scheduled', async () => {
        signIn('tory', 'ws-tory', PUBLISHER);
        const patch = (data: Record<string, unknown>) =>
            call(`/api/ottaorm/posts/${draftId}`, { method: 'PATCH', body: JSON.stringify(data) });
        expect((await patch({ status: 'published' })).status).toBe(403);
        expect((await patch({ status: 'scheduled', publishAt: Date.now() + 86_400_000 })).status).toBe(403);
    });

    it('lets a platform administrator publish', async () => {
        signIn('pola', 'ws-pola', ['*:*'], true);
        const res = await createPost('pola-live', 'published');
        expect(res.status).toBeLessThan(300);
    });

    it('shows only the platform administrator’s post on the public blog, never the sign-up’s', async () => {
        signIn(null);
        const res = await call('/api/blog/posts');
        expect(res.status).toBe(200);
        const slugs = (res.body?.data as Array<{ slug: string }>).map((p) => p.slug);
        expect(slugs).toContain('pola-live');
        expect(slugs).not.toContain('tory-live');
    });
});
