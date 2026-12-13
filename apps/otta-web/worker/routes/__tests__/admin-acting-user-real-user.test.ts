// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Other admin routes that read the acting user's id off the guard's `user`, run with the REAL admin
// guard (a `User` model from `User.find`), real session cookies and a real SQLite database.

import { createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { AuditLog } from '@ottabase/ottaorm/models'; // otta:only ottablog
import { Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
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
    await call('/api/health', null);

    const owner = (await Role.create({ name: 'test_platform_owner', permissions: '["*:*"]' } as never)) as Role;
    const admin = (await Role.create({ name: 'test_org_admin', permissions: '["org:admin"]' } as never)) as Role;
    for (const id of ['org-shared', 'org-other']) {
        await Organization.create({
            id,
            name: id,
            slug: id,
            ownerId: 'nobody',
            status: 'active',
            plan: 'free',
        } as never);
    }
    // The platform owner, owner of org-shared.
    const pat = (await User.create({ id: 'pat', email: 'pat@acme.test', name: 'pat' } as never)) as User;
    await OrganizationMember.create({
        userId: 'pat',
        organizationId: 'org-shared',
        role: 'owner',
        status: 'active',
        joinedAt: 1,
    } as never);
    await pat.assignRole(String(admin.get('id')), undefined, 'org-shared');
    await pat.assignRole(String(owner.get('id')), undefined, 'system');
    // Someone in org-shared and in an organization the platform owner is not in.
    await User.create({ id: 'sam', email: 'sam@acme.test', name: 'sam' } as never);
    for (const organizationId of ['org-shared', 'org-other']) {
        await OrganizationMember.create({
            userId: 'sam',
            organizationId,
            role: 'member',
            status: 'active',
            joinedAt: 2,
        } as never);
    }
    const { cookie } = await createSessionCookieForUser(
        { id: 'pat', email: 'pat@acme.test', name: 'pat', authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies.pat = cookie.split(';')[0];

    // Omar runs org-other and nothing else: what every sign-up is in their own workspace.
    const omar = (await User.create({
        id: 'omar',
        email: 'omar@acme.test',
        name: 'omar',
        activeOrganizationId: 'org-other',
    } as never)) as User;
    await OrganizationMember.create({
        userId: 'omar',
        organizationId: 'org-other',
        role: 'owner',
        status: 'active',
        joinedAt: 3,
    } as never);
    await omar.assignRole(String(admin.get('id')), undefined, 'org-other');
    const omarSession = await createSessionCookieForUser(
        { id: 'omar', email: 'omar@acme.test', name: 'omar', authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookies.omar = omarSession.cookie.split(';')[0];
}, 60_000);

describe('GET /api/admin/users/:userId', () => {
    it('shows the platform owner the memberships they share with the user, and only those', async () => {
        const res = await call('/api/admin/users/sam', 'pat');
        expect(res.status).toBe(200);
        const orgs = (res.body.data.memberships as Array<{ organizationId: string }>).map((m) => m.organizationId);
        expect(orgs).toEqual(['org-shared']);
    });
});

// The hub model this case writes is the blog's, so the case goes with the blog.
// otta:begin ottablog
describe('the CrudHub audit row', () => {
    it('records who made the change', async () => {
        const res = await call('/api/admin/crudhub/categories', 'pat', {
            method: 'POST',
            body: JSON.stringify({ name: 'Launch', slug: 'launch' }),
        });
        expect(res.status).toBeLessThan(300);
        const rows = (await AuditLog.where({ resourceType: 'categories' })).map((row) => row.toJson());
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ userId: 'pat', userEmail: 'pat@acme.test', action: 'create' });
    });
});

// The blog's vocabulary is one list for the whole app here (platform mode), and the hub runs none
// of the model API's own guards: an organization's admin reads it and does not write it.
describe('a hub model whose rows are shared by the whole app', () => {
    it('is read by an organization admin and written only by a platform admin', async () => {
        const made = await call('/api/admin/crudhub/categories', 'pat', {
            method: 'POST',
            body: JSON.stringify({ name: 'Guides', slug: 'guides' }),
        });
        expect(made.status).toBeLessThan(300);
        const id = String(made.body?.id ?? made.body?.data?.id ?? '');
        expect(id).toBeTruthy();

        expect((await call('/api/admin/crudhub/categories', 'omar')).status).toBe(200);

        const create = await call('/api/admin/crudhub/categories', 'omar', {
            method: 'POST',
            body: JSON.stringify({ name: 'Buy now', slug: 'buy-now' }),
        });
        expect(create.status).toBe(403);
        expect(create.body?.code).toBe('FORBIDDEN');
        expect(create.body?.error ?? create.body?.message).toMatch(/shared by the whole app/);
        const rename = await call(`/api/admin/crudhub/categories/${id}`, 'omar', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'Buy now' }),
        });
        expect(rename.status).toBe(403);
        expect((await call(`/api/admin/crudhub/categories/${id}`, 'omar', { method: 'DELETE' })).status).toBe(403);
        for (const model of ['post_tags', 'series']) {
            const res = await call(`/api/admin/crudhub/${model}`, 'omar', {
                method: 'POST',
                body: JSON.stringify({ name: 'Buy now', title: 'Buy now', slug: 'buy-now' }),
            });
            expect(res.status, model).toBe(403);
            expect(res.body?.code, model).toBe('FORBIDDEN');
        }

        const rows = (await AuditLog.where({ resourceType: 'categories' })).map((row) => row.toJson());
        expect(rows.every((row) => row.userId === 'pat')).toBe(true);
    });
});
// otta:end ottablog
