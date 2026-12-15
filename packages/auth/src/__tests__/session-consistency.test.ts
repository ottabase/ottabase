// Sessions stay in step with what changed while they lived: a refresh that is due and fails, a
// change that lands while a session is being created, and a recovery code given back after a failed
// sign-in. Real routes through handleAuthRequest, real SQLite behind the D1 API, an in-memory KV.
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

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const {
    bumpOrganizationVersion,
    bumpProfileVersion,
    getSession,
    handleAuthRequest,
    hashPassword,
    resetTwoFactor,
    sessionRefusal,
} = await import('../backend-handler');
const { base32Decode, hotp, totpStep } = await import('../totp');

const ORIGIN = 'https://app.example.com';
const PASSWORD = 'correct horse battery staple';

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
let options: CreateAuthConfigOptions = {};

/** A browser: keeps the cookies the server sets and sends them back. */
function browser() {
    const jar = new Map<string, string>();
    const adopt = (header: string) => {
        const [pair, ...attributes] = header.split(';');
        const [name, ...value] = pair.split('=');
        const expired = attributes.some((a) => /max-age=0/i.test(a.trim()));
        if (expired) jar.delete(name.trim());
        else jar.set(name.trim(), value.join('='));
    };
    const take = (response: Response) => {
        for (const header of response.headers.getSetCookie()) adopt(header);
        return response;
    };
    const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const send = async (path: string, init: RequestInit = {}) =>
        take(
            await handleAuthRequest(
                new Request(`${ORIGIN}${path}`, {
                    ...init,
                    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie(), ...init.headers },
                }),
                env,
                options,
            ),
        );
    const csrf = async () => ((await (await send('/api/auth/csrf')).json()) as { csrfToken: string }).csrfToken;
    return {
        jar,
        send,
        async post(path: string, body: Record<string, unknown> = {}, method = 'POST') {
            return send(path, { method, body: JSON.stringify({ ...body, csrfToken: await csrf() }) });
        },
        hasSession: () => [...jar.keys()].some((name) => name.endsWith('session-token')),
        hasPending: () => [...jar.keys()].some((name) => name.endsWith('second-factor')),
        request: (path: string) => new Request(`${ORIGIN}${path}`, { headers: { Cookie: cookie() } }),
    };
}
type Browser = ReturnType<typeof browser>;

async function passwordSignIn(email = 'ana@example.com') {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email, password: PASSWORD });
    return { b, response, body: (await response.json()) as Record<string, unknown> };
}

async function codeFor(secret: string, offset = 0): Promise<string> {
    return hotp(base32Decode(secret), totpStep() + offset);
}

async function enrollTotpWith(b: Browser) {
    const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
    const confirm = await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) });
    expect(confirm.status).toBe(200);
    const { recoveryCodes } = (await confirm.json()) as { recoveryCodes?: string[] };
    return { secret: begin.secret, recoveryCodes: recoveryCodes ?? [] };
}

async function enrollTotp(email = 'ana@example.com') {
    const { b } = await passwordSignIn(email);
    return enrollTotpWith(b);
}

/** A recent session for an account with two-factor on: the password, then the next code (once per test). */
async function signInWithCode(secret: string, email = 'ana@example.com') {
    const { b } = await passwordSignIn(email);
    const finished = await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) });
    expect(finished.status).toBe(200);
    return b;
}

async function anaId(): Promise<string> {
    return String((await User.first({ email: 'ana@example.com' }))!.get('id'));
}

const recoveryCount = async () => VerificationToken.countByIdentifier(`recovery:${await anaId()}`);

/** Ana is an active member of each organization; `active` is the one she works in. */
async function joinOrganizations(orgIds: string[], active: string) {
    const userId = await anaId();
    const now = Date.now();
    for (const [i, id] of orgIds.entries()) {
        await d1
            .prepare('INSERT INTO organizations (id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
            .bind(id, id, id, now, now)
            .run();
        await d1
            .prepare(
                'INSERT INTO organization_members (id, organization_id, user_id, role, status, joined_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            )
            .bind(`m-${id}`, id, userId, 'member', 'active', now + i, now, now)
            .run();
    }
    await User.update(userId, { activeOrganizationId: active });
}

/** Grant Ana a role carrying `permissions` in an organization. */
async function grantRole(roleName: string, permissions: string[], organizationId: string) {
    const now = Date.now();
    const roleId = `role-${roleName}`;
    await d1
        .prepare(
            'INSERT INTO roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(roleId, roleName, null, JSON.stringify(permissions), 0, now, now)
        .run();
    await d1
        .prepare('INSERT INTO user_roles (user_id, role_id, organization_id, assigned_at) VALUES (?, ?, ?, ?)')
        .bind(await anaId(), roleId, organizationId, now)
        .run();
}

/** Take the role away in D1 (what an administrator's revocation does before bumping the version). */
async function revokeRole(roleName: string) {
    await d1
        .prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?')
        .bind(await anaId(), `role-${roleName}`)
        .run();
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

beforeEach(async () => {
    vi.useRealTimers();
    options = {};
    (env.OBCF_KV as unknown as { store: Map<string, unknown> }).store.clear();
    await d1.exec(
        'DELETE FROM user_roles; DELETE FROM roles; DELETE FROM organization_members; DELETE FROM organizations; DELETE FROM accounts; DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;',
    );
    await User.create({
        email: 'ana@example.com',
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
    // The refresh and sign-in hook failures below are logged on purpose.
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
    vi.restoreAllMocks();
});

const past = () => Date.now() - 1000;

// ---------------------------------------------------------------------------------------------
describe('a session whose refresh is due and fails', () => {
    it('refuses the session while the policy lookup fails after bumpOrganizationVersion', async () => {
        let mode: 'none' | 'broken' | 'required' = 'none';
        options = {
            secondFactorRequiredFrom: async () => {
                if (mode === 'broken') throw new Error('policy table unreachable');
                return mode === 'required' ? past() : null;
            },
        };
        await joinOrganizations(['org-a'], 'org-a');
        const { b } = await passwordSignIn();
        expect(await getSession(b.request('/api/things'), env, options)).not.toBeNull();

        // The organization adopts a two-factor policy, and the lookup fails on the refresh.
        mode = 'broken';
        await bumpOrganizationVersion('org-a', env);
        // A new sign-in at this moment fails closed (500)...
        expect((await passwordSignIn()).response.status).toBe(500);
        // ...so the live session is not served as if nothing were required either.
        const during = b.request('/api/things');
        expect(await getSession(during, env, options)).toBeNull();
        expect(sessionRefusal(during)).toBe('unavailable');
        // The browser's session read says so too, rather than a null that reads as signed out.
        const read = await b.send('/api/auth/session');
        expect(read.status).toBe(503);
        expect(((await read.json()) as { code?: string }).code).toBe('SECURITY_CONTEXT_UNAVAILABLE');
        expect(b.hasSession()).toBe(true);

        // Once the lookup answers, the same session is confined by the new policy, not signed out.
        mode = 'required';
        const after = b.request('/api/things');
        expect(await getSession(after, env, options)).toBeNull();
        expect(sessionRefusal(after)).toBe('two-factor-setup');
    });

    it('control: a throwing policy hook does not touch a session whose versions have not moved', async () => {
        let broken = false;
        options = {
            secondFactorRequiredFrom: async () => {
                if (broken) throw new Error('policy table unreachable');
                return null;
            },
        };
        await joinOrganizations(['org-a'], 'org-a');
        const { b } = await passwordSignIn();

        broken = true;
        const unmoved = b.request('/api/things');
        const session = await getSession(unmoved, env, options);
        expect(session).not.toBeNull();
        expect(session?.user.twoFactorSetupRequired).toBe(false);
        expect(sessionRefusal(unmoved)).toBeNull();
    });

    it('does not keep serving a revoked permission when the refresh after bumpProfileVersion fails (policy hook throws)', async () => {
        let broken = false;
        options = {
            secondFactorRequiredFrom: async () => {
                if (broken) throw new Error('policy table unreachable');
                return null;
            },
        };
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const { b } = await passwordSignIn();
        const before = await getSession(b.request('/api/things'), env, options);
        expect(before?.user.permissions).toContain('posts:write');

        await revokeRole('editor');
        await bumpProfileVersion(await anaId(), env);
        broken = true;

        const during = b.request('/api/things');
        expect(await getSession(during, env, options)).toBeNull();
        expect(sessionRefusal(during)).toBe('unavailable');

        broken = false;
        const after = await getSession(b.request('/api/things'), env, options);
        expect(after).not.toBeNull();
        expect(after?.user.permissions).not.toContain('posts:write');
    });

    it('does not keep serving a revoked permission when the refresh fails on the factor lookup (no policy hook at all)', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const { b } = await passwordSignIn();
        const before = await getSession(b.request('/api/things'), env, options);
        expect(before?.user.permissions).toContain('posts:write');

        await revokeRole('editor');
        await bumpProfileVersion(await anaId(), env);
        // A D1 hiccup on the one query in loadUserContext whose failure propagates.
        vi.spyOn(Authenticator, 'hasTwoFactor').mockRejectedValueOnce(new Error('D1 unavailable'));

        const during = b.request('/api/things');
        expect(await getSession(during, env, options)).toBeNull();
        expect(sessionRefusal(during)).toBe('unavailable');
    });

    it('control: the same revocation with a working refresh drops the permission', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const { b } = await passwordSignIn();
        expect((await getSession(b.request('/api/things'), env, options))?.user.permissions).toContain('posts:write');

        await revokeRole('editor');
        await bumpProfileVersion(await anaId(), env);
        const after = await getSession(b.request('/api/things'), env, options);
        expect(after).not.toBeNull();
        expect(after?.user.permissions).not.toContain('posts:write');
    });

    it('a role whose stored permissions are not a list still refreshes, granting nothing from it', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const { b } = await passwordSignIn();
        // A string that is itself JSON for an object: what storing a string body as the permissions gives.
        await d1.exec(
            `UPDATE roles SET permissions = '${JSON.stringify(JSON.stringify({ 'posts:write': true }))}' WHERE name = 'editor'`,
        );
        await bumpProfileVersion(await anaId(), env);

        const session = await getSession(b.request('/api/things'), env, options);
        expect(session).not.toBeNull();
        expect(session?.user.permissions).not.toContain('posts:write');
    });

    // Every read the reload makes, failing once. What a failed read would have given (no organization,
    // no roles) must not be stamped as current: the next good read has to see the change.
    describe.each([
        ['the user', () => vi.spyOn(User, 'find')],
        ['the memberships', () => vi.spyOn(OrganizationMember, 'where')],
        ['the roles', () => vi.spyOn(User.prototype, 'roles')],
    ])('when the read of %s fails after the organization adopts a policy', (_name, spy) => {
        it('refuses the request, and the next one is confined by the policy', async () => {
            let required = false;
            options = {
                secondFactorRequiredFrom: async (_env, input) =>
                    required && input.organizationId === 'org-a' ? past() : null,
            };
            await joinOrganizations(['org-a'], 'org-a');
            const { b } = await passwordSignIn();
            expect(await getSession(b.request('/api/things'), env, options)).not.toBeNull();

            required = true;
            await bumpOrganizationVersion('org-a', env);
            (spy() as ReturnType<typeof vi.spyOn>).mockRejectedValueOnce(new Error('D1 network connection lost'));

            const during = b.request('/api/things');
            expect(await getSession(during, env, options)).toBeNull();
            expect(sessionRefusal(during)).toBe('unavailable');

            const after = b.request('/api/things');
            expect(await getSession(after, env, options)).toBeNull();
            expect(sessionRefusal(after)).toBe('two-factor-setup');
        });
    });
});
