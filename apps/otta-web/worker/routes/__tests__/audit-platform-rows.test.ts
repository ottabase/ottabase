// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Who sees which audit rows on GET /api/audit/logs, with the real route, the real admin guard,
// real session cookies (their organization comes from the session store, as in production) and a
// real SQLite database. The platform owner is bootstrapped the way the first sign-in does it.

import { bootstrapFirstUser, createSessionCookieForUser } from '@ottabase/auth/backend';
import { PLATFORM_ORG_SENTINEL } from '@ottabase/config';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { AuditLog, Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let patWorkspace = '';
const cookies: Record<string, string> = {};

async function logs(as: string | null, query = '', headers: Record<string, string> = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const h = new Headers(headers);
    if (as) h.set('cookie', cookies[as]);
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}/api/audit/logs${query}`, { headers: h }),
        env,
        ctx,
    );
    const body = (await response.json()) as any;
    const rows = response.ok ? (body.data as Array<{ resource_id: string; user_email: string | null }>) : [];
    return {
        status: response.status,
        ids: rows.map((row) => row.resource_id).sort(),
        who: Object.fromEntries(rows.map((row) => [row.resource_id, row.user_email])),
        total: response.ok ? body.pagination.total : null,
    };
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

async function signIn(id: string) {
    const { cookie } = await createSessionCookieForUser(
        { id, email: `${id}@acme.test`, name: id, authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
}

async function person(
    id: string,
    memberships: Array<{ org: string; role: 'owner' | 'admin' | 'member'; roleId: string }>,
) {
    const user = (await User.create({ id, email: `${id}@acme.test`, name: id } as never)) as User;
    let joinedAt = 1;
    for (const { org, role, roleId } of memberships) {
        await OrganizationMember.create({
            userId: id,
            organizationId: org,
            role,
            status: 'active',
            joinedAt: joinedAt++,
        } as never);
        await user.assignRole(roleId, undefined, org);
    }
    return user;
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
    await logs(null);

    // The platform owner, as the first sign-in makes them: a system grant and a personal workspace.
    await User.create({ id: 'pat', email: 'pat@acme.test', name: 'pat' } as never);
    const boot = await bootstrapFirstUser(env as never, { id: 'pat', email: 'pat@acme.test', name: 'pat' });
    expect(boot.isPlatformOwner).toBe(true);
    patWorkspace = String(boot.organizationId);
    expect(patWorkspace).toBeTruthy();

    for (const id of ['org-a', 'org-b', 'ws-wanda']) {
        await Organization.create({
            id,
            name: id,
            slug: id,
            ownerId: 'nobody',
            status: 'active',
            plan: 'free',
        } as never);
    }
    const role = async (name: string, permissions: string[]) =>
        String(((await Role.create({ name, permissions: JSON.stringify(permissions) } as never)) as Role).get('id'));
    const orgAdmin = await role('test_org_admin', ['org:admin']);
    const member = await role('test_member', ['posts:read']);
    const orgWildcard = await role('test_org_wildcard', ['*:*']);
    const platform = await role('test_platform_admin', ['*:*']);
    await person('olga', [{ org: 'org-a', role: 'owner', roleId: orgAdmin }]);
    await person('mia', [{ org: 'org-a', role: 'member', roleId: member }]);
    // An org-scoped '*:*' grant: an organization admin, never a platform admin.
    await person('carl', [{ org: 'org-a', role: 'admin', roleId: orgWildcard }]);
    await person('bob', [{ org: 'org-b', role: 'owner', roleId: orgAdmin }]);
    // The usual shape of an invited member: owner of her own workspace, where she is active by
    // default and passes the admin guard, and a plain member of org-a.
    await person('wanda', [
        { org: 'ws-wanda', role: 'owner', roleId: orgAdmin },
        { org: 'org-a', role: 'member', roleId: member },
    ]);
    // A platform admin with no organization at all (a single-tenant install, say).
    const solo = await person('solo', []);
    await solo.assignRole(platform, undefined, 'system');
    for (const id of ['pat', 'olga', 'mia', 'carl', 'bob', 'solo', 'wanda']) await signIn(id);

    // Rows written the way the app writes them: AuditLog.log, organizationId omitted for platform events.
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-ws', organizationId: patWorkspace });
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-a', organizationId: 'org-a' });
    await AuditLog.log({
        action: 'update',
        resourceType: 'test',
        resourceId: 'row-a-mia',
        organizationId: 'org-a',
        userId: 'mia',
    });
    await AuditLog.log({
        action: 'update',
        resourceType: 'test',
        resourceId: 'row-a-wanda',
        organizationId: 'org-a',
        userId: 'wanda',
    });
    await AuditLog.log({
        action: 'update',
        resourceType: 'test',
        resourceId: 'row-ws-wanda',
        organizationId: 'ws-wanda',
    });
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-b', organizationId: 'org-b' });
    await AuditLog.log({ action: 'log', resourceType: 'system', resourceId: 'row-null' });
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-system', organizationId: 'system' });
}, 60_000);

describe('a row that was written with an account and no address', () => {
    it('is answered with the address, and found by it', async () => {
        const { who } = await logs('olga');
        expect(who).toEqual({ 'row-a': null, 'row-a-mia': 'mia@acme.test', 'row-a-wanda': 'wanda@acme.test' });
        expect((await logs('olga', '?search=MIA@acme')).ids).toEqual(['row-a-mia']);
        // Only among the rows that were theirs to see
        expect((await logs('bob', '?search=mia@acme')).ids).toEqual([]);
    });
});

describe('the platform owner, signed in with their workspace as the active organization', () => {
    it('sees their organizations rows and the platform rows (no organization, or system)', async () => {
        const res = await logs('pat');
        expect(res.status).toBe(200);
        expect(res.ids).toEqual(['row-null', 'row-system', 'row-ws']);
        expect(res.total).toBe(3);
    });

    it('sees the same with the Platform entry of the organization switcher', async () => {
        const res = await logs('pat', '', { 'x-org-id': PLATFORM_ORG_SENTINEL });
        expect(res.ids).toEqual(['row-null', 'row-system', 'row-ws']);
    });

    it('sees the same when asking for the system scope', async () => {
        const res = await logs('pat', '', { 'x-org-id': 'system' });
        expect(res.ids).toEqual(['row-null', 'row-system', 'row-ws']);
    });

    it('may filter to the system rows', async () => {
        const res = await logs('pat', '?organizationId=system');
        expect(res.status).toBe(200);
        expect(res.ids).toEqual(['row-system']);
    });

    it('never sees an organization they are not a member of', async () => {
        expect((await logs('pat')).ids).not.toContain('row-b');
        expect((await logs('pat')).ids).not.toContain('row-a');
        expect((await logs('pat', '?organizationId=org-b')).status).toBe(403);
        expect((await logs('pat', '', { 'x-org-id': 'org-b' })).ids).not.toContain('row-b');
    });
});

describe('everyone else sees no platform rows', () => {
    it('an organization admin sees their organization only', async () => {
        const res = await logs('olga');
        expect(res.ids).toEqual(['row-a', 'row-a-mia', 'row-a-wanda']);
        expect(res.total).toBe(3);
    });

    it('an organization admin asking for the system scope gains nothing', async () => {
        expect((await logs('olga', '', { 'x-org-id': 'system' })).ids).toEqual(['row-a', 'row-a-mia', 'row-a-wanda']);
        expect((await logs('olga', '?organizationId=system')).status).toBe(403);
    });

    it("an organization admin holding '*:*' only in their organization is not a platform admin", async () => {
        const res = await logs('carl');
        expect(res.ids).toEqual(['row-a', 'row-a-mia', 'row-a-wanda']);
        expect((await logs('carl', '', { 'x-org-id': 'system' })).ids).toEqual(['row-a', 'row-a-mia', 'row-a-wanda']);
    });

    it('a member of an organization who is an admin only of her own workspace sees only her own rows there', async () => {
        // Her workspace's rows in full, and of org-a only what she did herself.
        expect((await logs('wanda')).ids).toEqual(['row-a-wanda', 'row-ws-wanda']);
        const inOrgA = await logs('wanda', '?organizationId=org-a');
        expect(inOrgA.status).toBe(200);
        expect(inOrgA.ids).toEqual(['row-a-wanda']);
        expect((await logs('wanda', '?organizationId=org-a&userId=mia')).ids).toEqual([]);
        expect((await logs('wanda', '', { 'x-org-id': 'org-a' })).ids).not.toContain('row-a');
        expect((await logs('wanda', '?organizationId=org-b')).status).toBe(403);
    });

    it('an admin of another organization sees only that one', async () => {
        expect((await logs('bob')).ids).toEqual(['row-b']);
        expect((await logs('bob', '?organizationId=org-a')).status).toBe(403);
    });

    it('a member sees only their own rows in their organization', async () => {
        const res = await logs('mia');
        expect(res.ids).toEqual(['row-a-mia']);
        expect(res.total).toBe(1);
    });

    it('a signed-out caller is refused', async () => {
        expect((await logs(null)).status).toBe(401);
    });
});

describe('the branch that shows platform rows today', () => {
    it('is reached by a platform admin with no organization', async () => {
        const res = await logs('solo');
        expect(res.ids).toEqual(['row-null', 'row-system']);
    });
});
