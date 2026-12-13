// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The organization roster routes with the REAL admin guard, a REAL `User` model from `User.find`
// and real session cookies, over a real SQLite database and the Worker's own fetch handler.
// The route's unit tests mock the guard's user as `{ id: 'admin-1' }`, which a model never is.

import { createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { requireAdminAccess } from '../../lib/admin-guard';
import { getAuthOptions } from '../../lib/auth-utils';
import type { ApiRouteContext } from '../router';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let orgAdminRoleId = '';
let memberRoleId = '';
let platformOwnerRoleId = '';
const cookies: Record<string, string> = {};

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

async function org(id: string) {
    await Organization.create({ id, name: id, slug: id, ownerId: 'nobody', status: 'active', plan: 'free' } as never);
}

/** A person with a roster row and the matching RBAC grant in each organization, and a session cookie. */
async function person(
    id: string,
    memberships: Array<{ org: string; role: 'owner' | 'admin' | 'member' }>,
    options: { activeOrg?: string; platformOwner?: boolean } = {},
) {
    const user = (await User.create({
        id,
        email: `${id}@acme.test`,
        name: id,
        activeOrganizationId: options.activeOrg ?? null,
    } as never)) as User;
    let joinedAt = Date.now() - 1_000_000;
    for (const { org: organizationId, role } of memberships) {
        await OrganizationMember.create({
            userId: id,
            organizationId,
            role,
            status: 'active',
            joinedAt: joinedAt++,
        } as never);
        await user.assignRole(role === 'member' ? memberRoleId : orgAdminRoleId, undefined, organizationId);
    }
    if (options.platformOwner) await user.assignRole(platformOwnerRoleId, undefined, 'system');
    const request = new Request(`${ORIGIN}/`);
    const { cookie } = await createSessionCookieForUser(
        { id, email: `${id}@acme.test`, name: id, authAt: Date.now() },
        env as never,
        request,
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
    return user;
}

/** The roster of one organization: an owner, a second owner, an admin and a member. */
async function roster(prefix: string) {
    const o = `${prefix}-org`;
    await org(o);
    await person(`${prefix}-owner`, [{ org: o, role: 'owner' }]);
    await person(`${prefix}-owner2`, [{ org: o, role: 'owner' }]);
    await person(`${prefix}-admin`, [{ org: o, role: 'admin' }]);
    await person(`${prefix}-member`, [{ org: o, role: 'member' }]);
    // Someone with an account who is not in the organization yet.
    await User.create({ id: `${prefix}-outsider`, email: `${prefix}-outsider@acme.test`, name: 'x' } as never);
    return o;
}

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

const membership = (userId: string, organizationId: string) =>
    OrganizationMember.first({ userId, organizationId }).then((m) => (m ? (m.toJson() as any) : null));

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

    const role = async (name: string, permissions: string[]) =>
        String(((await Role.create({ name, permissions: JSON.stringify(permissions) } as never)) as Role).get('id'));
    orgAdminRoleId = await role('test_org_admin', ['org:admin']);
    memberRoleId = await role('test_member', ['posts:read']);
    platformOwnerRoleId = await role('test_platform_owner', ['*:*']);

    await org('org-a');
    await org('org-b');
    await org('ws-mia');
    await org('ws-pat');
    await person('olga', [{ org: 'org-a', role: 'owner' }]);
    await person('adam', [{ org: 'org-a', role: 'admin' }]);
    await person('mia', [{ org: 'org-a', role: 'member' }]);
    // A member of org-a whose session organization is her own workspace, where she is owner.
    await person(
        'mia2',
        [
            { org: 'org-a', role: 'member' },
            { org: 'ws-mia', role: 'owner' },
        ],
        { activeOrg: 'ws-mia' },
    );
    await person('bob', [{ org: 'org-b', role: 'admin' }]);
    // The platform owner: a system '*:*' grant, owner of their own workspace, not in org-a.
    await person('pat', [{ org: 'ws-pat', role: 'owner' }], { platformOwner: true });
}, 60_000);

describe('what the admin guard hands the route', () => {
    it('is a User model, whose id is read with get and not as a property', async () => {
        const auth = await requireAdminAccess(
            {
                request: new Request(`${ORIGIN}/api/admin/organizations/org-a/members`, {
                    headers: { cookie: cookies.olga },
                }),
                env,
            } as unknown as ApiRouteContext,
            { scope: 'either' },
        );
        expect(auth).not.toBeInstanceOf(Response);
        const user = (auth as { user: any }).user;
        expect(user).toBeInstanceOf(User);
        expect(user.get('id')).toBe('olga');
        expect(user.id).toBeUndefined();
        // The session user carries the id as a property.
        expect((auth as { session: any }).session.user.id).toBe('olga');
    });

    it('passes a member of org-a whose session organization is her own workspace', async () => {
        const auth = await requireAdminAccess(
            {
                request: new Request(`${ORIGIN}/api/admin/organizations/org-a/members`, {
                    headers: { cookie: cookies.mia2 },
                }),
                env,
            } as unknown as ApiRouteContext,
            { scope: 'either' },
        );
        // So only the roster check stands between her and org-a's roster.
        expect(auth).not.toBeInstanceOf(Response);
        expect((auth as { organizationId: string }).organizationId).toBe('ws-mia');
    });
});

describe('GET /api/admin/organizations/:organizationId/members', () => {
    it('lets the owner list their own organization', async () => {
        const res = await call('/api/admin/organizations/org-a/members', 'olga');
        expect(res.status).toBe(200);
        const ids = (res.body.data as Array<{ userId: string }>).map((m) => m.userId);
        expect(ids).toEqual(expect.arrayContaining(['olga', 'adam', 'mia']));
    });

    it('lets an admin of the organization list it', async () => {
        const res = await call('/api/admin/organizations/org-a/members', 'adam');
        expect(res.status).toBe(200);
    });

    it('refuses a member who is not an admin', async () => {
        expect((await call('/api/admin/organizations/org-a/members', 'mia')).status).toBe(403);
    });

    it('refuses a member of the organization who is an admin only of their own workspace', async () => {
        expect((await call('/api/admin/organizations/org-a/members', 'mia2')).status).toBe(403);
    });

    it('refuses an admin of another organization', async () => {
        expect((await call('/api/admin/organizations/org-a/members', 'bob')).status).toBe(403);
    });

    it('refuses the platform owner for an organization they are not a member of', async () => {
        expect((await call('/api/admin/organizations/org-a/members', 'pat')).status).toBe(403);
    });

    it('refuses a signed-out caller', async () => {
        expect((await call('/api/admin/organizations/org-a/members', null)).status).toBe(401);
    });
});

describe('the owner-only rules, for an admin who is not an owner', () => {
    it('cannot invite anyone as owner', async () => {
        const o = await roster('inv');
        const res = await call(`/api/admin/organizations/${o}/members/invite`, 'inv-admin', {
            method: 'POST',
            body: JSON.stringify({ userId: 'inv-outsider', role: 'owner', status: 'active' }),
        });
        expect(res.status).toBe(403);
        expect(await membership('inv-outsider', o)).toBeNull();
    });

    it('cannot make themselves owner', async () => {
        const o = await roster('self');
        const res = await call(`/api/admin/organizations/${o}/members/self-admin`, 'self-admin', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'owner' }),
        });
        expect(res.status).toBe(403);
        expect((await membership('self-admin', o)).role).toBe('admin');
    });

    it('cannot make another member owner', async () => {
        const o = await roster('promo');
        const res = await call(`/api/admin/organizations/${o}/members/promo-member`, 'promo-admin', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'owner' }),
        });
        expect(res.status).toBe(403);
        expect((await membership('promo-member', o)).role).toBe('member');
    });

    it('cannot demote an owner', async () => {
        const o = await roster('demo');
        const res = await call(`/api/admin/organizations/${o}/members/demo-owner2`, 'demo-admin', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'member' }),
        });
        expect(res.status).toBe(403);
        expect((await membership('demo-owner2', o)).role).toBe('owner');
    });

    it('cannot suspend an owner', async () => {
        const o = await roster('susp');
        const res = await call(`/api/admin/organizations/${o}/members/susp-owner2`, 'susp-admin', {
            method: 'PATCH',
            body: JSON.stringify({ status: 'suspended' }),
        });
        expect(res.status).toBe(403);
        expect((await membership('susp-owner2', o)).status).toBe('active');
    });

    it('cannot remove an owner', async () => {
        const o = await roster('rem');
        const target = await membership('rem-owner2', o);
        const res = await call(`/api/admin/organizations/${o}/members/${target.id}`, 'rem-admin', {
            method: 'DELETE',
        });
        expect(res.status).toBe(403);
        expect(await membership('rem-owner2', o)).not.toBeNull();
    });
});

describe('writes from outside the roster', () => {
    it('a member who is an admin only of her own workspace cannot make herself owner of org-a', async () => {
        const res = await call('/api/admin/organizations/org-a/members/mia2', 'mia2', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'owner' }),
        });
        expect(res.status).toBe(403);
        expect((await membership('mia2', 'org-a')).role).toBe('member');
    });

    it.each(['bob', 'pat'])('%s, not an admin of org-a, cannot invite into it', async (caller) => {
        const userId = `stranger-for-${caller}`;
        await User.create({ id: userId, email: `${userId}@acme.test`, name: userId } as never);
        const res = await call('/api/admin/organizations/org-a/members/invite', caller, {
            method: 'POST',
            body: JSON.stringify({ userId, role: 'member', status: 'active' }),
        });
        expect(res.status).toBe(403);
        expect(await membership(userId, 'org-a')).toBeNull();
    });
});

describe('what an admin and an owner may do', () => {
    it('lets an admin invite a member, recording who invited them', async () => {
        const o = await roster('by');
        const res = await call(`/api/admin/organizations/${o}/members/invite`, 'by-admin', {
            method: 'POST',
            body: JSON.stringify({ userId: 'by-outsider', role: 'member', status: 'active' }),
        });
        expect(res.status).toBe(201);
        expect((await membership('by-outsider', o)).invitedBy).toBe('by-admin');
    });

    it('lets an owner invite an owner', async () => {
        const o = await roster('oinv');
        const res = await call(`/api/admin/organizations/${o}/members/invite`, 'oinv-owner', {
            method: 'POST',
            body: JSON.stringify({ userId: 'oinv-outsider', role: 'owner', status: 'active' }),
        });
        expect(res.status).toBe(201);
        expect((await membership('oinv-outsider', o)).role).toBe('owner');
    });

    it('lets an owner make an admin owner', async () => {
        const o = await roster('opro');
        const res = await call(`/api/admin/organizations/${o}/members/opro-admin`, 'opro-owner', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'owner' }),
        });
        expect(res.status).toBe(200);
        expect((await membership('opro-admin', o)).role).toBe('owner');
    });

    it('lets an owner demote another owner', async () => {
        const o = await roster('odem');
        const res = await call(`/api/admin/organizations/${o}/members/odem-owner2`, 'odem-owner', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'admin' }),
        });
        expect(res.status).toBe(200);
        expect((await membership('odem-owner2', o)).role).toBe('admin');
    });

    it('lets an owner remove another owner', async () => {
        const o = await roster('orem');
        const target = await membership('orem-owner2', o);
        const res = await call(`/api/admin/organizations/${o}/members/${target.id}`, 'orem-owner', {
            method: 'DELETE',
        });
        expect(res.status).toBe(200);
        expect(await membership('orem-owner2', o)).toBeNull();
    });

    it('refuses to set a member with an account back to invited', async () => {
        const o = await roster('back');
        const res = await call(`/api/admin/organizations/${o}/members/back-member`, 'back-owner', {
            method: 'PATCH',
            body: JSON.stringify({ status: 'invited' }),
        });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
        expect((await membership('back-member', o)).status).toBe('active');
    });

    it('keeps the last active owner: they cannot demote themselves', async () => {
        await org('last-org');
        await person('last-owner', [{ org: 'last-org', role: 'owner' }]);
        const res = await call('/api/admin/organizations/last-org/members/last-owner', 'last-owner', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'admin' }),
        });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('LAST_ACTIVE_OWNER_GUARD');
        expect((await membership('last-owner', 'last-org')).role).toBe('owner');
    });

    it('keeps the last active owner: they cannot remove themselves', async () => {
        await org('last-org2');
        await person('last-owner2', [{ org: 'last-org2', role: 'owner' }]);
        const own = await membership('last-owner2', 'last-org2');
        const res = await call(`/api/admin/organizations/last-org2/members/${own.id}`, 'last-owner2', {
            method: 'DELETE',
        });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('LAST_ACTIVE_OWNER_GUARD');
        expect(await membership('last-owner2', 'last-org2')).not.toBeNull();
    });
});
