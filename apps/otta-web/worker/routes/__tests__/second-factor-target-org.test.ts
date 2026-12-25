// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// An organization's two-factor policy (`auth.secondFactorRequiredFrom` on a package manifest) and
// the routes that act on an organization named in the URL or the query rather than the session's
// active one: the `organizations` model of generic CRUD, the audit log's `?organizationId=`, and
// the organization members routes. Real sessions, the real Worker fetch handler, real SQLite.
//
// The policy is installed the way an app installs one: a manifest with `auth.secondFactorRequiredFrom`
// added to the package list (`definePackageList`, which `ottabase/packages.ts` calls).

import { createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import type { OttaPackage } from '@ottabase/kernel';
import { autoInit } from '@ottabase/ottaorm';
import { Post } from '@ottabase/ottablog'; // otta:only ottablog
import { AuditLog, Authenticator, Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader'; // otta:only ottablog
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { definePackageList } from '../../../ottabase/registry';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let orgAdminRoleId = '';
const cookies: Record<string, string> = {};

/**
 * An organization policy package: two-factor required in org-strict, since a moment ago, except for
 * a session that signed in through the organization's own single sign-on (its identity provider
 * asks for the second factor). An unknown sign-in method (null) gets the strict answer.
 */
/** Set by the lookup-failure tests: the policy store is down for org-strict. */
let policyLookupFails = false;

const strictPolicyPackage: OttaPackage<CloudflareEnv> = {
    key: 'strict-two-factor',
    name: 'Strict two-factor policy (test)',
    version: '1.0.0',
    auth: {
        secondFactorRequiredFrom: async (_env, input) => {
            if (policyLookupFails && input.organizationId === 'org-strict') throw new Error('policy store down');
            return input.organizationId === 'org-strict' && input.signInMethod !== 'sso:strict'
                ? Date.now() - 60_000
                : null;
        },
    },
};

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

async function auditIds(as: string, query = '') {
    const res = await call(`/api/audit/logs${query}`, as);
    const ids =
        res.status === 200
            ? (res.body.data as Array<{ resource_id: string; resource_type: string }>)
                  // The seeded rows only: what these requests do is on the trail as well (lib/audit-trail)
                  .filter((r) => r.resource_type === 'test')
                  .map((r) => r.resource_id)
                  .sort()
            : [];
    return { status: res.status, ids };
}

async function org(id: string) {
    await Organization.create({ id, name: id, slug: id, ownerId: 'nobody', status: 'active', plan: 'free' } as never);
}

/** A person with roster rows + the matching RBAC grant, an active organization, and a session cookie. */
async function person(
    id: string,
    memberships: Array<{ org: string; role: 'owner' | 'admin' | 'member' }>,
    activeOrg: string,
    options: { passkey?: boolean; signInMethod?: string } = {},
) {
    const user = (await User.create({
        id,
        email: `${id}@acme.test`,
        name: id,
        activeOrganizationId: activeOrg,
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
        await user.assignRole(orgAdminRoleId, undefined, organizationId);
    }
    // A second factor, as enrolment stores it: a passkey row (confirmed when added).
    if (options.passkey) {
        await Authenticator.addPasskey({
            userId: id,
            name: 'Laptop',
            credentialId: `cred-${id}`,
            publicKey: 'pk',
            algorithm: -7,
            counter: 0,
            transports: ['internal'],
        });
    }
    const { cookie } = await createSessionCookieForUser(
        {
            id,
            email: `${id}@acme.test`,
            name: id,
            authAt: Date.now(),
            ...(options.signInMethod ? { signInMethod: options.signInMethod } : {}),
        },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies[id] = cookie.split(';')[0];
    return user;
}

async function outsider(id: string) {
    await User.create({ id, email: `${id}@acme.test`, name: id } as never);
    return id;
}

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

const orgName = async (id: string) => String(((await Organization.find(id)) as Organization).get('name'));
const membership = (userId: string, organizationId: string) =>
    OrganizationMember.first({ userId, organizationId }).then((m) => (m ? (m.toJson() as any) : null));
/** The two-factor policy's own refusal, not any 401/403. */
const heldBack = (res: { status: number; body: any }) => {
    expect(res.status).toBe(403);
    expect(res.body?.code).toBe('SECOND_FACTOR_REQUIRED');
};

beforeAll(async () => {
    // The installed packages plus the policy package, as an app adding a manifest to its list.
    const installed = packages.packages;
    definePackageList(() => [...installed, strictPolicyPackage]);
    expect(packages.has('strict-two-factor')).toBe(true);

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
    await call('/api/health', null);

    orgAdminRoleId = String(
        (
            (await Role.create({ name: 'test_org_admin', permissions: JSON.stringify(['org:admin']) } as never)) as Role
        ).get('id'),
    );
    for (const id of ['org-strict', 'org-open', 'ws-sam', 'ws-tess', 'ws-sid', 'ws-sue']) await org(id);
    // Sam: admin of org-strict and org-open, NO second factor, his own workspace active.
    await person(
        'sam',
        [
            { org: 'ws-sam', role: 'owner' },
            { org: 'org-strict', role: 'admin' },
            { org: 'org-open', role: 'admin' },
        ],
        'ws-sam',
    );
    // Tess: the same standing in org-strict, WITH a passkey.
    await person(
        'tess',
        [
            { org: 'ws-tess', role: 'owner' },
            { org: 'org-strict', role: 'admin' },
        ],
        'ws-tess',
        { passkey: true },
    );
    // Sid: like Sam, but with org-strict as the active organization.
    await person(
        'sid',
        [
            { org: 'ws-sid', role: 'owner' },
            { org: 'org-strict', role: 'admin' },
        ],
        'org-strict',
    );

    // Sue and Una: Sam's standing and no second factor either, signed in through org-strict's single
    // sign-on, which the policy exempts. Sue works from her own workspace, Una inside org-strict.
    await person(
        'sue',
        [
            { org: 'ws-sue', role: 'owner' },
            { org: 'org-strict', role: 'admin' },
        ],
        'ws-sue',
        { signInMethod: 'sso:strict' },
    );
    await person('una', [{ org: 'org-strict', role: 'admin' }], 'org-strict', { signInMethod: 'sso:strict' });

    // otta:begin ottablog
    // Blog authors for the preview-token mint. Each may edit posts in their own active workspace
    // (the editor grant there, which the mint's baseline guard reads), and each owns a DRAFT post
    // that lives in org-strict. The author fast-path would mint it; org-strict's two-factor policy
    // is what should decide.
    {
        const editorRoleId = String(
            (
                (await Role.create({
                    name: 'test_editor',
                    permissions: JSON.stringify(['posts:update', 'posts:create']),
                } as never)) as Role
            ).get('id'),
        );
        const platformRoleId = String(
            (
                (await Role.create({
                    name: 'test_platform_owner',
                    permissions: JSON.stringify(['*:*']),
                } as never)) as Role
            ).get('id'),
        );
        const blogAppId = getOttabaseConfig(env).appId;
        for (const id of ['ws-pete', 'ws-pam', 'ws-sven', 'ws-pax']) await org(id);
        const authorPost = async (id: string, organizationId: string) => {
            await Post.create({
                title: `${id} draft`,
                slug: `${id}-draft`,
                contentType: 'blog',
                status: 'draft',
                appId: blogAppId,
                organizationId,
                authorId: id,
                userId: id,
            } as never);
        };
        // Pete: admin of org-strict, editor in his own workspace, NO second factor, active in ws-pete.
        const pete = await person(
            'pete',
            [
                { org: 'ws-pete', role: 'owner' },
                { org: 'org-strict', role: 'admin' },
            ],
            'ws-pete',
        );
        await pete.assignRole(editorRoleId, undefined, 'ws-pete');
        await authorPost('pete', 'org-strict');
        // Pam: Pete's standing, WITH a passkey.
        const pam = await person(
            'pam',
            [
                { org: 'ws-pam', role: 'owner' },
                { org: 'org-strict', role: 'admin' },
            ],
            'ws-pam',
            { passkey: true },
        );
        await pam.assignRole(editorRoleId, undefined, 'ws-pam');
        await authorPost('pam', 'org-strict');
        // Sven: Pete's standing, no second factor, but signed in through org-strict's SSO (exempt).
        const sven = await person(
            'sven',
            [
                { org: 'ws-sven', role: 'owner' },
                { org: 'org-strict', role: 'admin' },
            ],
            'ws-sven',
            { signInMethod: 'sso:strict' },
        );
        await sven.assignRole(editorRoleId, undefined, 'ws-sven');
        await authorPost('sven', 'org-strict');
        // Pax: a PLATFORM admin (system `*:*`), no second factor, active in ws-pax. Never held back.
        const pax = await person('pax', [{ org: 'ws-pax', role: 'owner' }], 'ws-pax');
        await pax.assignRole(platformRoleId, undefined, 'system');
        await authorPost('pax', 'org-strict');
    }
    // otta:end ottablog

    await AuditLog.log({
        action: 'update',
        resourceType: 'test',
        resourceId: 'row-strict',
        organizationId: 'org-strict',
    });
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-open', organizationId: 'org-open' });
    await AuditLog.log({ action: 'update', resourceType: 'test', resourceId: 'row-ws-sam', organizationId: 'ws-sam' });
}, 60_000);

// otta:begin ottablog
describe('a blog author minting a preview of their OWN post in org-strict (via the x-org-id header)', () => {
    const mint = (as: string, slug: string) =>
        call('/api/blog/posts/preview-token', as, {
            method: 'POST',
            body: JSON.stringify({ slug }),
            headers: { 'x-org-id': 'org-strict' },
        });

    it('refuses Pete (no second factor) with 404, the same as a missing post', async () => {
        const res = await mint('pete', 'pete-draft');
        expect(res.status).toBe(404);
    });

    it('mints for Pam (passkey)', async () => {
        const res = await mint('pam', 'pam-draft');
        expect(res.status).toBe(200);
        expect(typeof res.body?.token).toBe('string');
    });

    it('mints for Sven (SSO-exempt, no passkey)', async () => {
        const res = await mint('sven', 'sven-draft');
        expect(res.status).toBe(200);
        expect(typeof res.body?.token).toBe('string');
    });

    it('mints for a platform admin (never held back), no second factor', async () => {
        const res = await mint('pax', 'pax-draft');
        expect(res.status).toBe(200);
        expect(typeof res.body?.token).toBe('string');
    });
});
// otta:end ottablog

describe('the policy is installed and holds a session whose ACTIVE organization is org-strict', () => {
    it('refuses Sid (org-strict active, no second factor) everywhere but setup', async () => {
        const res = await call('/api/audit/logs', 'sid');
        expect(res.status).toBe(401);
        expect((await call('/api/admin/organizations/org-strict/members', 'sid')).status).toBe(401);
    });
});

describe('an admin of org-strict with NO second factor, acting from his own workspace', () => {
    it('(a) cannot rename org-strict through generic CRUD', async () => {
        const res = await call('/api/ottaorm/organizations/org-strict', 'sam', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'renamed-by-sam' }),
        });
        heldBack(res);
        expect(await orgName('org-strict')).not.toBe('renamed-by-sam');
    });

    it('(b) cannot read org-strict audit rows with ?organizationId=', async () => {
        const res = await auditIds('sam', '?organizationId=org-strict');
        // The audit log treats a held-back organization as one the caller is not in: its plain 403.
        expect(res.status).toBe(403);
        expect(res.ids).not.toContain('row-strict');
    });

    it('(b) does not get org-strict rows in the unfiltered audit list', async () => {
        const res = await auditIds('sam');
        expect(res.status).toBe(200);
        expect(res.ids).not.toContain('row-strict');
    });

    it('(c) cannot list the members of org-strict', async () => {
        const res = await call('/api/admin/organizations/org-strict/members', 'sam');
        heldBack(res);
    });

    it('(d) cannot invite into org-strict', async () => {
        const target = await outsider('out-sam-strict');
        const res = await call('/api/admin/organizations/org-strict/members/invite', 'sam', {
            method: 'POST',
            body: JSON.stringify({ userId: target, role: 'admin', status: 'active' }),
        });
        heldBack(res);
        expect(await membership(target, 'org-strict')).toBeNull();
    });
});

describe("when org-strict's policy cannot be looked up", () => {
    const unavailable = (res: { status: number; body: any }) => {
        expect(res.status).toBe(503);
        expect(res.body?.code).toBe('SECURITY_CONTEXT_UNAVAILABLE');
    };
    const failing = async (run: () => Promise<void>) => {
        policyLookupFails = true;
        try {
            await run();
        } finally {
            policyLookupFails = false;
        }
    };

    it('the model API answers 503 and changes nothing', () =>
        failing(async () => {
            const res = await call('/api/ottaorm/organizations/org-strict', 'sam', {
                method: 'PATCH',
                body: JSON.stringify({ name: 'renamed-while-down' }),
            });
            unavailable(res);
            expect(await orgName('org-strict')).not.toBe('renamed-while-down');
        }));

    it('the member routes answer 503', () =>
        failing(async () => unavailable(await call('/api/admin/organizations/org-strict/members', 'sam'))));

    it('the audit log answers 503', () => failing(async () => unavailable(await call('/api/audit/logs', 'sam'))));

    // otta:begin ottablog
    it('the preview mint refuses with 404, as for a missing post', () =>
        failing(async () => {
            const res = await call('/api/blog/posts/preview-token', 'pam', {
                method: 'POST',
                body: JSON.stringify({ slug: 'pam-draft' }),
                headers: { 'x-org-id': 'org-strict' },
            });
            expect(res.status).toBe(404);
        }));
    // otta:end ottablog
});

describe('controls that stay green', () => {
    it('Sam acts on his own workspace (no policy)', async () => {
        const res = await call('/api/ottaorm/organizations/ws-sam', 'sam', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'ws-sam-renamed' }),
        });
        expect(res.status).toBe(200);
        expect(await orgName('ws-sam')).toBe('ws-sam-renamed');
        expect((await call('/api/admin/organizations/ws-sam/members', 'sam')).status).toBe(200);
        expect((await auditIds('sam', '?organizationId=ws-sam')).ids).toEqual(['row-ws-sam']);
    });

    it('Sam acts on org-open, an organization with no policy', async () => {
        const res = await call('/api/ottaorm/organizations/org-open', 'sam', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'org-open-renamed' }),
        });
        expect(res.status).toBe(200);
        expect((await call('/api/admin/organizations/org-open/members', 'sam')).status).toBe(200);
        expect((await auditIds('sam', '?organizationId=org-open')).ids).toEqual(['row-open']);
        expect((await auditIds('sam')).ids).toEqual(expect.arrayContaining(['row-open', 'row-ws-sam']));
        const target = await outsider('out-sam-open');
        const invite = await call('/api/admin/organizations/org-open/members/invite', 'sam', {
            method: 'POST',
            body: JSON.stringify({ userId: target, role: 'member', status: 'active' }),
        });
        expect(invite.status).toBe(201);
    });

    it('Tess, who has a passkey, acts on org-strict from her workspace', async () => {
        const res = await call('/api/ottaorm/organizations/org-strict', 'tess', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'renamed-by-tess' }),
        });
        expect(res.status).toBe(200);
        expect(await orgName('org-strict')).toBe('renamed-by-tess');
        expect((await auditIds('tess', '?organizationId=org-strict')).ids).toEqual(['row-strict']);
        expect((await call('/api/admin/organizations/org-strict/members', 'tess')).status).toBe(200);
        const target = await outsider('out-tess-strict');
        const invite = await call('/api/admin/organizations/org-strict/members/invite', 'tess', {
            method: 'POST',
            body: JSON.stringify({ userId: target, role: 'member', status: 'active' }),
        });
        expect(invite.status).toBe(201);
    });

    // The routes ask the policy with the session's own sign-in method, as the session check does.
    it.each(['sue', 'una'])('%s, exempt through single sign-on, acts on org-strict', async (who) => {
        const res = await call('/api/ottaorm/organizations/org-strict', who, {
            method: 'PATCH',
            body: JSON.stringify({ name: `renamed-by-${who}` }),
        });
        expect(res.status).toBe(200);
        expect(await orgName('org-strict')).toBe(`renamed-by-${who}`);
        expect((await auditIds(who, '?organizationId=org-strict')).ids).toContain('row-strict');
        expect((await auditIds(who)).ids).toContain('row-strict');
        expect((await call('/api/admin/organizations/org-strict/members', who)).status).toBe(200);
        const target = await outsider(`out-${who}-strict`);
        const invite = await call('/api/admin/organizations/org-strict/members/invite', who, {
            method: 'POST',
            body: JSON.stringify({ userId: target, role: 'member', status: 'active' }),
        });
        expect(invite.status).toBe(201);
    });
});
