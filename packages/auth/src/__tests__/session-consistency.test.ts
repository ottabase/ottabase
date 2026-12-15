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

// ---------------------------------------------------------------------------------------------
describe('a change that lands while a session is being created', () => {
    it('a two-factor reset during the sign-in (onSignIn) leaves the new session confined under a policy', async () => {
        const { secret } = await enrollTotp();
        const userId = await anaId();
        const required = async () => past();
        let reset: { removed: boolean } | null = null;
        // Set only after enrolment, so the hook fires on the challenge's sign-in alone.
        options = {
            secondFactorRequiredFrom: required,
            onSignIn: async () => {
                reset = await resetTwoFactor(userId, env);
            },
        };
        const { b } = await passwordSignIn();
        expect(b.hasPending()).toBe(true);
        const finished = await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) });
        expect(finished.status).toBe(200);
        expect(b.hasSession()).toBe(true);

        options = { secondFactorRequiredFrom: required };
        expect(reset).toEqual({ removed: true });
        expect(await Authenticator.hasTwoFactor(userId)).toBe(false);
        // The policy applies and no factor is left, so the session is confined to setup.
        const things = b.request('/api/things');
        expect(await getSession(things, env, options)).toBeNull();
        expect(sessionRefusal(things)).toBe('two-factor-setup');
    });

    it('control: a sign-in after the reset is confined', async () => {
        await enrollTotp();
        const userId = await anaId();
        const required = async () => past();
        expect(await resetTwoFactor(userId, env)).toEqual({ removed: true });
        options = { secondFactorRequiredFrom: required };
        const { b } = await passwordSignIn();
        expect(b.hasSession()).toBe(true);
        const things = b.request('/api/things');
        expect(await getSession(things, env, options)).toBeNull();
        expect(sessionRefusal(things)).toBe('two-factor-setup');
    });

    it('a role revoked between loadUserContext and the version reads is not stamped as applied', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const userId = await anaId();
        // The policy hook runs at the end of loadUserContext, after the roles were read and before
        // the session is stamped with its versions. One shot.
        let armed = true;
        let revokedInGap = false;
        options = {
            secondFactorRequiredFrom: async () => {
                if (armed) {
                    armed = false;
                    await revokeRole('editor');
                    await bumpProfileVersion(userId, env);
                    revokedInGap = true;
                }
                return null;
            },
        };
        const { b, response } = await passwordSignIn();
        expect(response.status).toBe(200);
        expect(revokedInGap).toBe(true);

        const session = await getSession(b.request('/api/things'), env, options);
        expect(session).not.toBeNull();
        expect(session?.user.permissions).not.toContain('posts:write');
    });

    it('control: a role revoked in onSignIn (before loadUserContext) is not granted', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        await grantRole('editor', ['posts:write'], 'org-a');
        const userId = await anaId();
        options = {
            onSignIn: async () => {
                await revokeRole('editor');
                await bumpProfileVersion(userId, env);
            },
        };
        const { b, response } = await passwordSignIn();
        expect(response.status).toBe(200);
        const session = await getSession(b.request('/api/things'), env, options);
        expect(session?.user.permissions).not.toContain('posts:write');
    });

    it('an organization policy that changes while the session is created applies on the next request', async () => {
        await joinOrganizations(['org-a'], 'org-a');
        let required = false;
        let armed = true;
        options = {
            secondFactorRequiredFrom: async (_env, input) => {
                if (armed && input.organizationId === 'org-a') {
                    // The organization adopts the policy while this sign-in reads it.
                    armed = false;
                    required = true;
                    await bumpOrganizationVersion('org-a', env);
                    return null;
                }
                return required ? past() : null;
            },
        };
        const { b, response } = await passwordSignIn();
        expect(response.status).toBe(200);
        expect(armed).toBe(false);

        const things = b.request('/api/things');
        expect(await getSession(things, env, options)).toBeNull();
        expect(sessionRefusal(things)).toBe('two-factor-setup');
    });

    // A refresh that moves the session to another organization stamps that organization's version
    // as read before its policy.
    it('a policy change on the organization a refresh moves to, landing during that refresh, applies next request', async () => {
        await joinOrganizations(['org-a', 'org-b'], 'org-a');
        let required = false;
        let armed = false;
        options = {
            secondFactorRequiredFrom: async (_env, input) => {
                if (armed && input.organizationId === 'org-b') {
                    armed = false;
                    required = true;
                    await bumpOrganizationVersion('org-b', env);
                    return null;
                }
                return required && input.organizationId === 'org-b' ? past() : null;
            },
        };
        const { b } = await passwordSignIn();
        await User.update(await anaId(), { activeOrganizationId: 'org-b' });
        await bumpProfileVersion(await anaId(), env);
        armed = true;
        // The refresh that moves the session to org-b; the policy lands while it reads it.
        expect(await getSession(b.request('/api/things'), env, options)).not.toBeNull();
        expect(armed).toBe(false);

        const next = b.request('/api/things');
        expect(await getSession(next, env, options)).toBeNull();
        expect(sessionRefusal(next)).toBe('two-factor-setup');
    });

    // A passkey sign-in is never challenged, and its session reads the factors fresh too.
    it('a passkey sign-in whose factors are reset in onSignIn is confined under a policy', async () => {
        const { signInOrChallenge, authorizedUserFrom } = await import('../sign-in');
        const userId = await anaId();
        await Authenticator.addPasskey({
            userId,
            name: 'Laptop',
            credentialId: 'cred-ana',
            publicKey: 'pk',
            algorithm: -7,
            counter: 0,
            transports: ['internal'],
        });
        const required = async () => past();
        options = {
            secondFactorRequiredFrom: required,
            onSignIn: async () => {
                await resetTwoFactor(userId, env);
            },
        };
        const outcome = await signInOrChallenge(
            authorizedUserFrom((await User.find(userId))! as never),
            env,
            new Request(`${ORIGIN}/api/auth/callback/passkey`, { headers: { Origin: ORIGIN } }),
            options,
            'passkey',
        );
        expect(outcome.kind).toBe('session');
        options = { secondFactorRequiredFrom: required };
        expect(await Authenticator.hasTwoFactor(userId)).toBe(false);

        const cookie = (outcome as { cookie: string }).cookie.split(';')[0];
        const things = new Request(`${ORIGIN}/api/things`, { headers: { Cookie: cookie } });
        expect(await getSession(things, env, options)).toBeNull();
        expect(sessionRefusal(things)).toBe('two-factor-setup');
    });
});

// ---------------------------------------------------------------------------------------------
describe('a recovery code given back after a failed sign-in', () => {
    /** The owner regenerates their codes inside a recovery-code sign-in that then fails. */
    async function failedSignInAcrossRegeneration() {
        const { secret, recoveryCodes } = await enrollTotp();
        const owner = await signInWithCode(secret);
        const { b } = await passwordSignIn();
        expect(b.hasPending()).toBe(true);

        // The hook's own failures are swallowed into a failed sign-in, so what it saw is kept here.
        const regenerated = { status: 0, codes: [] as string[] };
        options = {
            onSignIn: async () => {
                const response = await owner.post('/api/auth/factors/recovery-codes');
                const body = (await response.json()) as { recoveryCodes?: string[] };
                regenerated.status = response.status;
                regenerated.codes = body.recoveryCodes ?? [];
                throw new Error('workspace unavailable');
            },
        };
        const failed = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });
        options = {};
        expect(failed.status).toBe(500);
        expect(regenerated.status).toBe(200);
        expect(regenerated.codes).toHaveLength(10);
        return { oldCode: recoveryCodes[0], newCodes: regenerated.codes };
    }

    it('leaves exactly the ten new codes (the spent old one is not put back)', async () => {
        await failedSignInAcrossRegeneration();
        expect(await recoveryCount()).toBe(10);
    });

    it('refuses the regenerated-away code afterwards (401)', async () => {
        const { oldCode, newCodes } = await failedSignInAcrossRegeneration();
        const { b } = await passwordSignIn();
        const again = await b.post('/api/auth/two-factor/challenge', { recoveryCode: oldCode });
        expect(again.status).toBe(401);
        // The new set is what works.
        const fresh = await passwordSignIn();
        expect((await fresh.b.post('/api/auth/two-factor/challenge', { recoveryCode: newCodes[0] })).status).toBe(200);
    });

    it('control: a failed sign-in with no regeneration gives the code back, and it works once', async () => {
        const { recoveryCodes } = await enrollTotp();
        const { b } = await passwordSignIn();
        options = {
            onSignIn: () => {
                throw new Error('workspace unavailable');
            },
        };
        const failed = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });
        expect(failed.status).toBe(500);
        options = {};
        expect(await recoveryCount()).toBe(10);

        const retry = await passwordSignIn();
        expect((await retry.b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] })).status).toBe(
            200,
        );
        expect(await recoveryCount()).toBe(9);
    });

    it('a reset of two-factor inside the failed sign-in leaves no recovery code behind', async () => {
        const { recoveryCodes } = await enrollTotp();
        const userId = await anaId();
        const { b } = await passwordSignIn();
        let reset: { removed: boolean } | null = null;
        options = {
            onSignIn: async () => {
                reset = await resetTwoFactor(userId, env);
                throw new Error('workspace unavailable');
            },
        };
        const failed = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });
        options = {};
        expect(failed.status).toBe(500);
        expect(reset).toEqual({ removed: true });
        expect(await Authenticator.hasTwoFactor(userId)).toBe(false);
        expect(await recoveryCount()).toBe(0);
    });
    it('keeps a code spent when its set has no mark', async () => {
        const { recoveryCodes } = await enrollTotp();
        await VerificationToken.deleteByIdentifier(`recovery-set:${await anaId()}`);
        const { b } = await passwordSignIn();
        options = {
            onSignIn: () => {
                throw new Error('workspace unavailable');
            },
        };
        expect((await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] })).status).toBe(500);
        options = {};
        expect(await recoveryCount()).toBe(9);
    });

    it('keeps one mark per person however often the codes are regenerated', async () => {
        const { secret } = await enrollTotp();
        const owner = await signInWithCode(secret);
        const results = await Promise.all([1, 2, 3].map(() => owner.post('/api/auth/factors/recovery-codes')));
        expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
        expect(await VerificationToken.countByIdentifier(`recovery-set:${await anaId()}`)).toBe(1);
        expect(await recoveryCount()).toBe(10);
    });

    it('removing the last factor inside the failed sign-in leaves no recovery code behind', async () => {
        const { secret, recoveryCodes } = await enrollTotp();
        const owner = await signInWithCode(secret);
        const { b } = await passwordSignIn();
        let removedStatus = 0;
        options = {
            onSignIn: async () => {
                removedStatus = (await owner.post('/api/auth/factors/totp', {}, 'DELETE')).status;
                throw new Error('workspace unavailable');
            },
        };
        const failed = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });
        options = {};
        expect(failed.status).toBe(500);
        expect(removedStatus).toBe(200);
        expect(await Authenticator.hasTwoFactor(await anaId())).toBe(false);
        expect(await recoveryCount()).toBe(0);
    });

    // remove and enrol again inside the failed sign-in; only the new set stands.
    it('a remove-and-re-enrol inside the failed sign-in does not bring the old code back', async () => {
        const { secret, recoveryCodes } = await enrollTotp();
        const owner = await signInWithCode(secret);
        const { b } = await passwordSignIn();
        const seen = { removed: 0, codes: [] as string[] };
        options = {
            onSignIn: async () => {
                seen.removed = (await owner.post('/api/auth/factors/totp', {}, 'DELETE')).status;
                seen.codes = (await enrollTotpWith(owner)).recoveryCodes;
                throw new Error('workspace unavailable');
            },
        };
        const failed = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });
        options = {};
        expect(failed.status).toBe(500);
        expect(seen.removed).toBe(200);
        expect(seen.codes).toHaveLength(10);
        expect(await recoveryCount()).toBe(10);
    });
});
