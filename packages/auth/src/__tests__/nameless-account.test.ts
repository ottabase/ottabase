// Accounts made before anyone has typed a name, through the REAL User model on real SQLite
// (node:sqlite behind the D1 API). account-events.test.ts mocks `User.create`, so it cannot see
// the model's validation refuse what a sign-in flow hands it.

import { autoInit, clearConnection, registerConnection, registerModels } from '@ottabase/ottaorm';
import {
    Account,
    accountsTable,
    Authenticator,
    authenticatorsTable,
    OrganizationMember,
    organizationMembersTable,
    organizationsTable,
    Role,
    rolesTable,
    User,
    UserRole,
    userRolesTable,
    usersTable,
    VerificationToken,
    verificationTokensTable,
} from '@ottabase/ottaorm';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthEnv } from '../types';
import { createSqliteD1 } from './sqlite-d1';

// First-user bootstrap (the platform owner's organization) is bootstrap.test.ts's business.
vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));
// A provider that answers without the network, with a profile that carries no name (the Google
// and Microsoft presets map `profile.name ?? null`).
vi.mock('../providers/presets', () => ({ getConfiguredProvider: () => ({ id: 'google' }) }));
vi.mock('../providers/oauth-client', () => ({
    exchangeCodeForTokens: vi.fn(async () => ({ access_token: 'token' })),
    fetchUserProfile: vi.fn(async () => ({
        email: 'noname@example.com',
        providerAccountId: 'google-noname',
        emailVerified: true,
        name: null,
        image: null,
    })),
    buildAuthorizationUrl: vi.fn(),
    createPkcePair: vi.fn(),
}));

const { handleAuthRequest, hashToken } = await import('../backend-handler');
const { signJwt } = await import('../jwt');

const ORIGIN = 'https://app.example.com';

function createFakeKv() {
    const store = new Map<string, { value: string; metadata?: unknown }>();
    return {
        store,
        async get(key: string) {
            return store.get(key)?.value ?? null;
        },
        async getWithMetadata(key: string) {
            const entry = store.get(key);
            return { value: entry?.value ?? null, metadata: entry?.metadata ?? null };
        },
        async put(key: string, value: string, options?: { metadata?: unknown }) {
            store.set(key, { value, metadata: options?.metadata });
        },
        async delete(key: string) {
            store.delete(key);
        },
        async list(options: { prefix: string }) {
            return {
                keys: [...store.keys()].filter((name) => name.startsWith(options.prefix)).map((name) => ({ name })),
                list_complete: true,
            };
        },
    } as unknown as NonNullable<AuthEnv['OBCF_KV']> & { store: typeof store };
}

const d1 = createSqliteD1();
const env: AuthEnv = {
    AUTH_SECRET: 'test-secret-at-least-32-chars-long!!',
    AUTH_URL: ORIGIN,
    ENVIRONMENT: 'test',
    OBCF_D1: d1 as never,
    OBCF_KV: createFakeKv(),
};

const get = (path: string, cookie = '') =>
    handleAuthRequest(new Request(`${ORIGIN}${path}`, { headers: { Origin: ORIGIN, Cookie: cookie } }), env, {});

const setsSession = (response: Response) =>
    response.headers.getSetCookie().some((header) => /session-token=[^;]+/.test(header) && !/max-age=0/i.test(header));

beforeAll(async () => {
    const driver = createD1Driver(d1);
    const result = await autoInit({
        driver,
        schema: {
            usersTable,
            accountsTable,
            authenticatorsTable,
            verificationTokensTable,
            organizationsTable,
            organizationMembersTable,
            rolesTable,
            userRolesTable,
        },
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    registerConnection('default', driver);
    registerModels([User, Account, VerificationToken, Authenticator, OrganizationMember, Role, UserRole]);
});
afterAll(() => clearConnection('default'));

beforeEach(async () => {
    (env.OBCF_KV as unknown as { store: Map<string, unknown> }).store.clear();
    await d1.exec('DELETE FROM accounts; DELETE FROM users; DELETE FROM verification_tokens;');
});

describe('an account created without a name', () => {
    it('a magic link for a new address creates a verified account and signs it in', async () => {
        const token = 'magic-token';
        await VerificationToken.create({
            identifier: 'login:new@example.com',
            token: await hashToken(token),
            expires: Date.now() + 60_000,
        });

        const response = await get(`/api/auth/callback/email?token=${token}&email=new@example.com&callbackUrl=/admin`);

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe(`${ORIGIN}/admin`);
        expect(setsSession(response)).toBe(true);

        const user = await User.first({ email: 'new@example.com' });
        expect(user).not.toBeNull();
        expect(user!.get('name')).toBeNull();
        expect(user!.get('emailVerified')).toBeTruthy();
    });

    it('an OAuth profile with no name creates the account and its identity link', async () => {
        const state = await signJwt(
            { state: 's', codeVerifier: 'v', callbackUrl: '/admin', providerId: 'google', purpose: 'oauth-state' },
            env.AUTH_SECRET!,
            { expiresInSeconds: 600 },
        );

        const response = await get('/api/auth/callback/google?code=c&state=s', `ottabase.oauth-state=${state}`);

        // The OAuth callback answers a failure with a redirect too, so the status proves nothing.
        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe(`${ORIGIN}/admin`);
        expect(setsSession(response)).toBe(true);

        const user = await User.first({ email: 'noname@example.com' });
        expect(user).not.toBeNull();
        expect(user!.get('name')).toBeNull();
        expect(await Account.first({ userId: String(user!.get('id')), provider: 'google' })).not.toBeNull();
    });
});
