// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A session whose snapshot must be re-read (its organization's policy changed) while the read fails
// is answered 503, not 401: it is not signed out, and the next request tries again. Real session,
// the real Worker fetch handler, real SQLite, a policy installed from a package manifest.

import { bumpOrganizationVersion, createSessionCookieForUser } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import type { OttaPackage } from '@ottabase/kernel';
import { autoInit } from '@ottabase/ottaorm';
import { Authenticator, Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { definePackageList } from '../../../ottabase/registry';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';
import { getAuthOptions } from '../../lib/auth-utils';

const ORIGIN = 'https://acme.test';
let env: CloudflareEnv;
let cookie = '';

/** Set by the tests: the policy store is down. */
let policyLookupFails = false;

const policyPackage: OttaPackage<CloudflareEnv> = {
    key: 'refresh-policy',
    name: 'Two-factor policy (test)',
    version: '1.0.0',
    auth: {
        secondFactorRequiredFrom: async () => {
            if (policyLookupFails) throw new Error('policy store down');
            return null;
        },
    },
};

async function call(path: string, withCookie = true) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers: Record<string, string> = { origin: ORIGIN };
    if (withCookie) headers.cookie = cookie;
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, { headers }), env, ctx);
    const text = await response.text();
    return {
        status: response.status,
        body: text ? JSON.parse(text) : null,
        ended: response.headers.get('X-Session-Ended'),
        headers: response.headers,
    };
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

beforeAll(async () => {
    const installed = packages.packages;
    definePackageList(() => [...installed, policyPackage]);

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
    await call('/api/health');

    const roleId = String(
        (
            (await Role.create({ name: 'test_org_admin', permissions: JSON.stringify(['org:admin']) } as never)) as Role
        ).get('id'),
    );
    await Organization.create({
        id: 'org-a',
        name: 'org-a',
        slug: 'org-a',
        ownerId: 'pat',
        status: 'active',
        plan: 'free',
    } as never);
    const pat = (await User.create({
        id: 'pat',
        email: 'pat@acme.test',
        name: 'pat',
        activeOrganizationId: 'org-a',
    } as never)) as User;
    await OrganizationMember.create({
        userId: 'pat',
        organizationId: 'org-a',
        role: 'admin',
        status: 'active',
        joinedAt: Date.now(),
    } as never);
    await pat.assignRole(roleId, undefined, 'org-a');
    await Authenticator.addPasskey({
        userId: 'pat',
        name: 'Laptop',
        credentialId: 'cred-pat',
        publicKey: 'pk',
        algorithm: -7,
        counter: 0,
        transports: ['internal'],
    });
    const created = await createSessionCookieForUser(
        { id: 'pat', email: 'pat@acme.test', name: 'pat', authAt: Date.now() },
        env as never,
        new Request(`${ORIGIN}/`),
        getAuthOptions(env),
    );
    cookie = created.cookie.split(';')[0];
});

describe('a session whose refresh is due and fails', () => {
    afterEach(() => {
        policyLookupFails = false;
        vi.restoreAllMocks();
    });

    it('is answered 503 SECURITY_CONTEXT_UNAVAILABLE, then works again once the read succeeds', async () => {
        expect((await call('/api/users/me')).status).toBe(200);

        // The organization's policy changes and the policy store is down when the session re-reads it.
        await bumpOrganizationVersion('org-a', env as never);
        policyLookupFails = true;
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const during = await call('/api/users/me');
        expect(during.status).toBe(503);
        expect(during.body?.code).toBe('SECURITY_CONTEXT_UNAVAILABLE');
        expect(during.ended).toBeNull();
        // The 401 it replaces keeps its headers (caching, and CORS where the app adds it).
        const anonymous = await call('/api/users/me', false);
        expect(anonymous.status).toBe(401);
        expect([...during.headers]).toEqual([...anonymous.headers]);

        // Not signed out: the same cookie works as soon as the lookup answers.
        policyLookupFails = false;
        expect((await call('/api/users/me')).status).toBe(200);
    });
});
