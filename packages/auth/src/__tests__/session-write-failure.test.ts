// @vitest-environment node
// What a person gets when KV refuses a session write: a sign-in answers 503 SIGN_IN_UNAVAILABLE (or
// sends them back to the login page with that notice), and a sign-out still clears the cookie.
//
// End to end through handleAuthRequest over real SQLite and an in-memory KV whose puts can be refused.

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
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthEnv, CreateAuthConfigOptions } from '../types';
import { createSqliteD1 } from './sqlite-d1';

// First-user bootstrap (the platform owner's organization) is bootstrap.test.ts's business.
vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

// An OAuth provider that answers without the network: Ana's Google identity.
vi.mock('../providers/presets', () => ({ getConfiguredProvider: () => ({ id: 'google' }) }));
vi.mock('../providers/oauth-client', () => ({
    exchangeCodeForTokens: vi.fn(async () => ({ access_token: 'token' })),
    fetchUserProfile: vi.fn(async () => ({
        email: 'ana@example.com',
        providerAccountId: 'google-ana',
        emailVerified: true,
        name: 'Ana',
        image: null,
    })),
    buildAuthorizationUrl: vi.fn(),
    createPkcePair: vi.fn(),
}));

const { handleAuthRequest, hashPassword, hashToken } = await import('../backend-handler');
const { signJwt } = await import('../jwt');

const ORIGIN = 'https://app.example.com';
const PASSWORD = 'correct horse battery staple';

const kvFault = {
    /** The next put whose key matches throws, once. */
    throwOnce: null as null | ((key: string) => boolean),
    /** Every put throws. */
    refuseAll: false,
    refused: [] as string[],
};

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
            if (kvFault.throwOnce?.(key)) {
                kvFault.throwOnce = null;
                kvFault.refused.push(key);
                throw new Error('KV PUT failed: 500 Internal Server Error');
            }
            if (kvFault.refuseAll) {
                kvFault.refused.push(key);
                throw new Error('KV put() limit exceeded for the day.');
            }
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

const isSessionCookie = (header: string) => header.split('=')[0].trim().endsWith('session-token');
/** The Set-Cookie that clears the session cookie (Max-Age=0), or null. */
const clearingCookieOf = (response: Response) =>
    response.headers.getSetCookie().find((c) => isSessionCookie(c) && /;\s*max-age=0/i.test(c)) ?? null;

/** A browser: keeps the cookies the server sets and sends them back. */
function browser() {
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const send = async (path: string, init: RequestInit = {}, options: CreateAuthConfigOptions = {}) => {
        const response = await handleAuthRequest(
            new Request(`${ORIGIN}${path}`, {
                ...init,
                headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie(), ...init.headers },
            }),
            env,
            options,
        );
        for (const header of response.headers.getSetCookie()) {
            const [pair, ...attributes] = header.split(';');
            const [name, ...value] = pair.split('=');
            if (attributes.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(name.trim());
            else jar.set(name.trim(), value.join('='));
        }
        return response;
    };
    const csrf = async () => ((await (await send('/api/auth/csrf')).json()) as { csrfToken: string }).csrfToken;
    return {
        jar,
        send,
        async post(path: string, body: Record<string, unknown> = {}, options: CreateAuthConfigOptions = {}) {
            return send(path, { method: 'POST', body: JSON.stringify({ ...body, csrfToken: await csrf() }) }, options);
        },
        /** Who the server says this browser is (null = signed out). */
        async whoAmI(): Promise<string | null> {
            const body = (await (await send('/api/auth/session')).json().catch(() => null)) as {
                user?: { email?: string };
            } | null;
            return body?.user?.email ?? null;
        },
        hasSessionCookie: () => [...jar.keys()].some((name) => name.endsWith('session-token')),
    };
}

async function signedIn() {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email: 'ana@example.com', password: PASSWORD });
    expect(response.status).toBe(200);
    expect(await b.whoAmI()).toBe('ana@example.com');
    return b;
}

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
afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
    kvFault.throwOnce = null;
    kvFault.refuseAll = false;
    kvFault.refused = [];
    (env.OBCF_KV as unknown as { store: Map<string, unknown> }).store.clear();
    await d1.exec(
        'DELETE FROM organization_members; DELETE FROM organizations; DELETE FROM accounts; DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;',
    );
    await User.create({
        email: 'ana@example.com',
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

const UNAVAILABLE = {
    code: 'SIGN_IN_UNAVAILABLE',
    error: "Sign-in isn't available right now. Please try again later.",
};
const registryKeys = () =>
    [...(env.OBCF_KV as unknown as { store: Map<string, unknown> }).store.keys()].filter((key) =>
        key.includes(':sess:'),
    );

describe('sign-in when the session cannot be stored', { timeout: 30_000 }, () => {
    it('answers the right password 503 with a message for the login page, and works once KV is back', async () => {
        const b = browser();
        kvFault.refuseAll = true;
        const refused = await b.post('/api/auth/callback/credentials', {
            email: 'ana@example.com',
            password: PASSWORD,
        });

        expect(refused.status).toBe(503);
        expect(await refused.json()).toMatchObject(UNAVAILABLE);
        expect(b.hasSessionCookie()).toBe(false);

        kvFault.refuseAll = false;
        const retry = await b.post('/api/auth/callback/credentials', { email: 'ana@example.com', password: PASSWORD });
        expect(retry.status).toBe(200);
        expect(await b.whoAmI()).toBe('ana@example.com');
    });

    it('still answers a wrong password 401', async () => {
        kvFault.refuseAll = true;
        const response = await browser().post('/api/auth/callback/credentials', {
            email: 'ana@example.com',
            password: 'wrong',
        });
        expect(response.status).toBe(401);
    });

    it('signs in when only the first write fails', async () => {
        kvFault.throwOnce = (key) => key.includes(':sess:');
        await signedIn();
        expect(kvFault.refused).toHaveLength(1);
    });

    it('sends a magic link back to the login page with its own notice', async () => {
        await VerificationToken.create({
            identifier: 'login:ana@example.com',
            token: await hashToken('magic-token'),
            expires: Date.now() + 60_000,
        });
        const b = browser();
        kvFault.refuseAll = true;
        const response = await b.send('/api/auth/callback/email?token=magic-token&email=ana@example.com');

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe(`${ORIGIN}/login?notice=auth.sign-in-unavailable`);
        expect(b.hasSessionCookie()).toBe(false);
    });

    it('sends an OAuth sign-in back to the login page with its own notice', async () => {
        const user = await User.first({ email: 'ana@example.com' });
        await Account.create({
            userId: String(user!.get('id')),
            type: 'oauth',
            provider: 'google',
            providerAccountId: 'google-ana',
        });
        const b = browser();
        b.jar.set(
            'ottabase.oauth-state',
            await signJwt(
                { state: 's', codeVerifier: 'v', callbackUrl: '/', providerId: 'google', purpose: 'oauth-state' },
                env.AUTH_SECRET!,
                { expiresInSeconds: 600 },
            ),
        );
        kvFault.refuseAll = true;
        const response = await b.send('/api/auth/callback/google?code=c&state=s');

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe(`${ORIGIN}/login?notice=auth.sign-in-unavailable`);
        expect(b.hasSessionCookie()).toBe(false);
        // The one-time state cookie goes either way.
        expect(b.jar.has('ottabase.oauth-state')).toBe(false);
    });
});

describe('sign-out when the revocation cannot be stored', { timeout: 30_000 }, () => {
    it('answers as always, clears the cookie and ends the session while KV works', async () => {
        const b = await signedIn();
        const response = await b.post('/api/auth/signout');

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true });
        expect(b.hasSessionCookie()).toBe(false);
        expect(await b.whoAmI()).toBeNull();
    });

    it.each([
        ['that one write fails', () => (kvFault.throwOnce = (key) => key.includes('revoked-jti'))],
        ['every write fails', () => (kvFault.refuseAll = true)],
    ])('clears the cookie and says the session was not revoked when %s', async (_case, breakIt) => {
        const b = await signedIn();
        expect(registryKeys()).toHaveLength(1);
        const onSignOut = vi.fn();
        const error = vi.mocked(console.error);
        breakIt();

        const response = await b.post('/api/auth/signout', {}, { onSignOut });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true, revoked: false });
        expect(clearingCookieOf(response)).not.toBeNull();
        expect(b.hasSessionCookie()).toBe(false);
        expect(onSignOut).toHaveBeenCalledTimes(1);
        expect(error.mock.calls.join()).toContain('auth_sign_out_revoke_failed');
        // The session's record is gone all the same.
        expect(registryKeys()).toEqual([]);
    });

    it('ends the session once the two minutes after the sign-in are over', async () => {
        const b = await signedIn();
        const cookies = new Map(b.jar);
        kvFault.throwOnce = (key) => key.includes('revoked-jti');
        expect(await (await b.post('/api/auth/signout')).json()).toEqual({ success: true, revoked: false });

        const other = browser();
        for (const [name, value] of cookies) other.jar.set(name, value);
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3 * 60_000 });
        try {
            expect(await other.whoAmI()).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });
});
