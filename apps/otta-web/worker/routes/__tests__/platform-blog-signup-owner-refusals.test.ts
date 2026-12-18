// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// In platform-blog mode (the default) a default sign-up owns a workspace (the seeded `owner` role, which
// carries org:admin and posts:publish there) but has no platform authority. The server must refuse that
// person every live write and every Studio settings change on the shared platform blog, and must not hand
// them the admin-only `?full=1` Studio state. getSession is stubbed with what it would build for this
// person; the Worker fetch handler, the guards and the SQLite database are all real.

import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { ORG_OWNER_PERMISSIONS, Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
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

function signInSignup() {
    vi.mocked(getSession).mockResolvedValue({
        user: {
            id: 'sam',
            email: 'sam@acme.test',
            organizationId: 'ws-sam',
            activeOrganizationId: 'ws-sam',
            roles: ['owner'],
            permissions: [...ORG_OWNER_PERMISSIONS],
            platformAdmin: false,
        },
    } as never);
}

const post = (path: string, body: unknown, orgHeader?: string) =>
    call(path, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: orgHeader ? { 'x-org-id': orgHeader } : {},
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

    await Role.ensureDefaultRoles();
    const owner = (await Role.findByName('owner')) as Role | null;
    expect(owner).toBeTruthy();

    await Organization.create({
        id: 'ws-sam',
        name: "Sam's Workspace",
        slug: 'ws-sam',
        ownerId: 'sam',
        status: 'active',
        plan: 'free',
    } as never);
    const sam = (await User.create({ id: 'sam', email: 'sam@acme.test', name: 'Sam' } as never)) as User;
    await OrganizationMember.create({
        userId: 'sam',
        organizationId: 'ws-sam',
        role: 'owner',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await sam.assignRole(String(owner!.get('id')), undefined, 'ws-sam');

    // A platform owner ('*:*' from a system grant), only to seed the Studio state.
    await Organization.create({
        id: 'ws-pola',
        name: 'ws-pola',
        slug: 'ws-pola',
        ownerId: 'pola',
        status: 'active',
        plan: 'free',
    } as never);
    const pola = (await User.create({ id: 'pola', email: 'pola@acme.test', name: 'Pola' } as never)) as User;
    await OrganizationMember.create({
        userId: 'pola',
        organizationId: 'ws-pola',
        role: 'owner',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    const platformOwner = (await Role.findByName('platform_owner')) as Role | null;
    expect(platformOwner).toBeTruthy();
    await pola.assignRole(String(platformOwner!.get('id')), undefined, 'system');
}, 60_000);

describe('a default sign-up (workspace owner) on the platform blog', () => {
    it('may save a blurb as a draft, but publishing it is refused', async () => {
        signInSignup();
        expect((await post('/api/blog/blurbs', { text: 'A draft thought', status: 'draft' })).status).toBeLessThan(300);
        const live = await post('/api/blog/blurbs', { text: 'A live thought', status: 'published' });
        expect(live.status).toBe(403);
        // Captured for the client: the blurb route's refusal does not say who may publish.
        expect(live.body?.error).toBe('Access denied');
    });

    it('is refused publishing a photo journal', async () => {
        signInSignup();
        const live = await post('/api/blog/photo-journals', {
            title: 'Trip',
            photos: [{ url: 'https://example.com/a.jpg' }],
            status: 'published',
        });
        expect(live.status).toBe(403);
    });

    it('is refused every Studio settings change, also when naming their own workspace', async () => {
        signInSignup();
        for (const orgHeader of [undefined, 'ws-sam']) {
            const languages = await post(
                '/api/blog/studio/languages',
                { defaultLanguage: 'en', supportedLanguages: [{ code: 'en', name: 'English', nativeName: 'English' }] },
                orgHeader,
            );
            expect(languages.status, `languages ${orgHeader}`).toBe(403);
            expect(languages.body?.error).toBe('Managing the platform blog requires a platform administrator');
            expect((await post('/api/blog/studio/theme/activate', { themeId: 'default' }, orgHeader)).status).toBe(403);
            expect(
                (await post('/api/blog/studio/theme/tokens', { themeId: 'default', tokens: {} }, orgHeader)).status,
            ).toBe(403);
            expect(
                (
                    await post(
                        '/api/blog/studio/plugin/enable',
                        { pluginId: 'content-injector-plugin', enabled: true },
                        orgHeader,
                    )
                ).status,
            ).toBe(403);
            expect(
                (
                    await post(
                        '/api/blog/studio/plugin/config',
                        { pluginId: 'content-injector-plugin', config: {} },
                        orgHeader,
                    )
                ).status,
            ).toBe(403);
        }
    });

    it('gets only the public Studio state for ?full=1, never the admin payload', async () => {
        // The platform owner's first full read seeds the default theme/plugin rows.
        vi.mocked(getSession).mockResolvedValue({
            user: {
                id: 'pola',
                email: 'pola@acme.test',
                organizationId: 'ws-pola',
                roles: [],
                permissions: ['*:*'],
                platformAdmin: true,
            },
        } as never);
        const adminFull = await call('/api/blog/studio/state?full=1');
        expect(adminFull.status).toBe(200);

        signInSignup();
        const full = await call('/api/blog/studio/state?full=1');
        const plain = await call('/api/blog/studio/state');
        expect(full.status).toBe(200);
        expect(full.body).toEqual(plain.body);
        expect(full.body).not.toEqual(adminFull.body);
    });
});
