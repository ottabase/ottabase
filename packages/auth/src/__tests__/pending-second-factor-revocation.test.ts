// A sign-in waiting on its second factor (the pending cookie) must not outlive
// `revokeAllUserSessions` (what the app's password reset and change call). Real routes through
// handleAuthRequest, real SQLite behind the D1 API, an in-memory KV. Helpers copied from
// two-factor-flow.test.ts.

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
import type { AuthEnv, CreateAuthConfigOptions } from '../types';
import { createPasskey, signIn as signInWithPasskey } from './soft-authenticator';
import { createSqliteD1 } from './sqlite-d1';

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const { getSession, handleAuthRequest, hashPassword, revokeAllUserSessions } = await import('../backend-handler');
const { base32Decode, hotp, totpStep } = await import('../totp');
const { signJwt } = await import('../jwt');

const ORIGIN = 'https://app.example.com';
const RP = { rpId: 'app.example.com', origin: ORIGIN };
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
const options: CreateAuthConfigOptions = {};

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
        send,
        async post(path: string, body: Record<string, unknown> = {}) {
            return send(path, { method: 'POST', body: JSON.stringify({ ...body, csrfToken: await csrf() }) });
        },
        hasSession: () => [...jar.keys()].some((name) => name.endsWith('session-token')),
        hasPending: () => [...jar.keys()].some((name) => name.endsWith('second-factor')),
        /** Swap the pending cookie's token, as a cookie minted by another build would arrive. */
        replacePending(token: string) {
            const name = [...jar.keys()].find((key) => key.endsWith('second-factor'));
            if (!name) throw new Error('no pending cookie to replace');
            jar.set(name, token);
        },
        request: (path: string) => new Request(`${ORIGIN}${path}`, { headers: { Cookie: cookie() } }),
    };
}
type Browser = ReturnType<typeof browser>;

async function passwordSignIn(email = 'ana@example.com') {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email, password: PASSWORD });
    return { b, body: (await response.json()) as Record<string, unknown> };
}

async function codeFor(secret: string, offset = 0): Promise<string> {
    return hotp(base32Decode(secret), totpStep() + offset);
}

async function enrollTotp(email = 'ana@example.com') {
    const { b } = await passwordSignIn(email);
    const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
    const confirm = await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) });
    expect(confirm.status).toBe(200);
    const { recoveryCodes } = (await confirm.json()) as { recoveryCodes?: string[] };
    return { secret: begin.secret, recoveryCodes: recoveryCodes ?? [], b };
}

async function addPasskey(b: Browser) {
    const creation = (await (await b.post('/api/auth/factors/passkeys/options')).json()) as {
        challenge: string;
        user: { id: string };
    };
    const { passkey, response } = await createPasskey(RP, creation.challenge, { userHandle: creation.user.id });
    expect((await b.post('/api/auth/factors/passkeys', { credential: response, name: 'Laptop' })).status).toBe(200);
    return passkey;
}

const idOf = async (email: string) => String((await User.first({ email }))!.get('id'));
const codeOf = async (response: Response) => ((await response.json()) as { code?: string }).code;
const recoveryCount = async () => VerificationToken.countByIdentifier(`recovery:${await idOf('ana@example.com')}`);

/** The secure answer: the pending sign-in is treated as expired, and no session comes of it. */
async function expectRefused(b: Browser, response: Response) {
    expect.soft(response.status).toBe(401);
    expect.soft(await codeOf(response)).toBe('SECOND_FACTOR_EXPIRED');
    expect.soft(b.hasSession()).toBe(false);
    expect.soft(await getSession(b.request('/api/things'), env, options)).toBeNull();
}

async function expectCompleted(b: Browser, response: Response) {
    expect(response.status).toBe(200);
    expect(b.hasSession()).toBe(true);
    expect(await getSession(b.request('/api/things'), env, options)).not.toBeNull();
}

/** Freeze Date at `ms` (only Date: password hashing and KV keep running). */
function at(ms: number) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ms);
}

/**
 * Revoke Ana's sessions one millisecond after the sign-in just made. On a fast machine the two can
 * land in the same millisecond, and a tie is not older (a password change's own new session is
 * created right after its revocation and must survive it), so the case would test nothing.
 */
async function revokeAnaAfterSignIn() {
    at(Date.now() + 1);
    await revokeAllUserSessions(await idOf('ana@example.com'), env, options);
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
    (env.OBCF_KV as unknown as { store: Map<string, unknown> }).store.clear();
    await d1.exec(
        'DELETE FROM organization_members; DELETE FROM organizations; DELETE FROM accounts; DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;',
    );
    for (const [email, name] of [
        ['ana@example.com', 'Ana'],
        ['bo@example.com', 'Bo'],
    ]) {
        await User.create({ email, name, passwordHash: await hashPassword(PASSWORD), emailVerified: Date.now() });
    }
});

describe(
    'a pending second-factor sign-in after revokeAllUserSessions (password reset/change)',
    { timeout: 30_000 },
    () => {
        it('refuses the authenticator-app code', async () => {
            const { secret } = await enrollTotp();
            const { b, body } = await passwordSignIn();
            expect(body).toEqual({ twoFactorRequired: true, code: 'SECOND_FACTOR_REQUIRED' });
            await revokeAnaAfterSignIn();

            await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }));
        });

        it('refuses a recovery code, and does not spend it', async () => {
            const { recoveryCodes } = await enrollTotp();
            const { b } = await passwordSignIn();
            await revokeAnaAfterSignIn();

            await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] }));
            expect(await recoveryCount()).toBe(10);
        });

        it('refuses a passkey (options fetched before the revocation)', async () => {
            const { b: enrolled } = await enrollTotp();
            const passkey = await addPasskey(enrolled);
            const { b } = await passwordSignIn();
            const { challenge } = (await (await b.post('/api/auth/two-factor/passkey-options')).json()) as {
                challenge: string;
            };
            await revokeAnaAfterSignIn();

            const assertion = await signInWithPasskey(passkey, RP, challenge);
            await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { passkey: assertion }));
        });

        it('refuses a pending sign-in started earlier in the same second as the revocation', async () => {
            const { secret } = await enrollTotp();
            const second = Math.ceil(Date.now() / 1000) * 1000 + 2000;
            at(second + 100);
            const { b } = await passwordSignIn(); // pending token iat = second / 1000
            at(second + 500);
            await revokeAllUserSessions(await idOf('ana@example.com'), env, options); // marker = second + 500
            at(second + 600);

            await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }));
        });

        // ---------- controls: must stay green after the fix ----------

        it('control: completes with no revocation', async () => {
            const { secret } = await enrollTotp();
            const { b } = await passwordSignIn();
            await expectCompleted(
                b,
                await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }),
            );
        });

        it('control: completes a pending sign-in started after the revocation, even in the same second', async () => {
            const { secret } = await enrollTotp();
            const second = Math.ceil(Date.now() / 1000) * 1000 + 2000;
            at(second + 200);
            await revokeAllUserSessions(await idOf('ana@example.com'), env, options); // marker = second + 200
            at(second + 700);
            const { b, body } = await passwordSignIn(); // iat * 1000 = second, which is < marker
            expect(body).toEqual({ twoFactorRequired: true, code: 'SECOND_FACTOR_REQUIRED' });

            await expectCompleted(
                b,
                await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }),
            );
        });

        it("control: another user's pending sign-in is unaffected", async () => {
            const { secret } = await enrollTotp('bo@example.com');
            const { b } = await passwordSignIn('bo@example.com');
            await revokeAllUserSessions(await idOf('ana@example.com'), env, options);

            await expectCompleted(
                b,
                await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }),
            );
        });
    },
);

/** A pending token for Ana, signed with the app's secret: with a creation time or without one. */
async function pendingToken(cms: number | undefined) {
    const sub = await idOf('ana@example.com');
    const claims = { sub, jti: crypto.randomUUID(), purpose: 'second-factor', method: 'password' };
    return signJwt(cms === undefined ? claims : { ...claims, cms }, env.AUTH_SECRET!, { expiresInSeconds: 600 });
}

describe('a pending sign-in the revocation check cannot place', { timeout: 30_000 }, () => {
    it('is refused at the route when it carries no creation time (a sign-in begun before the upgrade)', async () => {
        const { secret } = await enrollTotp();
        const { b } = await passwordSignIn();
        b.replacePending(await pendingToken(undefined));
        await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }));
    });

    it('completes at the route with the same forged token when it carries a creation time (the control)', async () => {
        const { secret } = await enrollTotp();
        const { b } = await passwordSignIn();
        b.replacePending(await pendingToken(Date.now()));
        await expectCompleted(b, await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }));
    });

    it('is refused at the route when the revocation marker cannot be read', async () => {
        const { secret } = await enrollTotp();
        const { b } = await passwordSignIn();
        const kv = env.OBCF_KV as unknown as { get: (key: string) => Promise<string | null> };
        const get = kv.get;
        kv.get = async (key: string) => {
            if (key.endsWith(':revoked')) throw new Error('KV unavailable');
            return get.call(kv, key);
        };
        try {
            await expectRefused(b, await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) }));
        } finally {
            kv.get = get;
        }
    });
});

// When the check cannot tell whether a reset came after the pending sign-in began, it refuses the
// sign-in: a missing creation time, no KV, a KV read that throws, or a marker that is not a time.
describe('createdBeforeRevocation fails closed', () => {
    const kv = (get: (key: string) => Promise<string | null>) => ({ OBCF_KV: { get } }) as unknown as AuthEnv;

    it.each([0, -1, Number.NaN])('refuses a pending sign-in with no usable creation time (%s)', async (createdMs) => {
        const { createdBeforeRevocation } = await import('../session-store');
        expect(
            await createdBeforeRevocation(
                'u1',
                createdMs,
                kv(async () => null),
            ),
        ).toBe(true);
    });

    it('refuses when there is no KV to ask', async () => {
        const { createdBeforeRevocation } = await import('../session-store');
        expect(await createdBeforeRevocation('u1', Date.now(), {} as AuthEnv)).toBe(true);
    });

    it('refuses when the KV read throws', async () => {
        const { createdBeforeRevocation } = await import('../session-store');
        const env = kv(async () => {
            throw new Error('KV unavailable');
        });
        expect(await createdBeforeRevocation('u1', Date.now(), env)).toBe(true);
    });

    it('refuses when the revocation marker is not a time', async () => {
        const { createdBeforeRevocation } = await import('../session-store');
        expect(
            await createdBeforeRevocation(
                'u1',
                Date.now(),
                kv(async () => 'garbage'),
            ),
        ).toBe(true);
    });

    it('lets a sign-in through when there is no marker, or it began at or after the marker', async () => {
        const { createdBeforeRevocation } = await import('../session-store');
        expect(
            await createdBeforeRevocation(
                'u1',
                1_000,
                kv(async () => null),
            ),
        ).toBe(false);
        expect(
            await createdBeforeRevocation(
                'u1',
                1_000,
                kv(async () => '1000'),
            ),
        ).toBe(false);
        expect(
            await createdBeforeRevocation(
                'u1',
                999,
                kv(async () => '1000'),
            ),
        ).toBe(true);
    });
});
