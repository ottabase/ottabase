// A new password ends the sessions from before it, but that sign-out can take a minute to reach every location. A sign-in
// factor added on such a session would outlive it, so the factor routes and the second-factor challenge ask D1 as well
// (`markAccessEnded`). Here ONLY the mark is set and no session is revoked: what a location sees before the sign-out
// arrives. Real routes through handleAuthRequest, real SQLite behind the D1 API, an in-memory KV.
// A request that changes something finds no session at all on such a cookie (`getSession` asks the mark, see
// ended-sessions-change-nothing.test.ts). The routes here ask again around their own write, for a new password that
// comes while they work.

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
import { createPasskey } from './soft-authenticator';
import { createSqliteD1 } from './sqlite-d1';

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const { getSession, handleAuthRequest, hashPassword, markAccessEnded, requireRecentSignIn, sessionPredatesAccessEnd } =
    await import('../backend-handler');
const { base32Decode, hotp, totpStep } = await import('../totp');

const ORIGIN = 'https://app.example.com';
const RP = { rpId: 'app.example.com', origin: ORIGIN };
const PASSWORD = 'correct horse battery staple';
const EMAIL = 'ana@example.com';

function memoryKv() {
    const store = new Map<string, { value: string; metadata?: unknown }>();
    return {
        store,
        get: async (key: string) => store.get(key)?.value ?? null,
        getWithMetadata: async (key: string) => ({
            value: store.get(key)?.value ?? null,
            metadata: store.get(key)?.metadata ?? null,
        }),
        put: async (key: string, value: string, options?: { metadata?: unknown }) =>
            void store.set(key, { value, metadata: options?.metadata }),
        delete: async (key: string) => void store.delete(key),
        list: async ({ prefix }: { prefix: string }) => ({
            keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
            list_complete: true,
        }),
    } as unknown as NonNullable<AuthEnv['OBCF_KV']> & { store: typeof store };
}

const d1 = createSqliteD1();
const kv = memoryKv();
const env: AuthEnv = {
    AUTH_SECRET: 'test-secret-at-least-32-chars-long!!',
    AUTH_URL: ORIGIN,
    ENVIRONMENT: 'test',
    OBCF_D1: d1 as never,
    OBCF_KV: kv,
};
const emitted: string[] = [];
const options: CreateAuthConfigOptions = {
    emit: async (_env, name, payload) => {
        if (name === 'user.factor.changed') emitted.push(`${(payload as { factor: string }).factor}`);
    },
};

function browser() {
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const request = (path: string, init: RequestInit = {}) =>
        new Request(`${ORIGIN}${path}`, {
            ...init,
            headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie() },
        });
    const send = async (path: string, init: RequestInit = {}) => {
        const response = await handleAuthRequest(request(path, init), env, options);
        for (const header of response.headers.getSetCookie()) {
            const [pair, ...attributes] = header.split(';');
            const [name, ...value] = pair.split('=');
            if (attributes.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(name.trim());
            else jar.set(name.trim(), value.join('='));
        }
        return { status: response.status, body: (await response.json()) as any };
    };
    const call = async (method: string, path: string, body: Record<string, unknown> = {}) =>
        send(path, {
            method,
            body: JSON.stringify({ ...body, csrfToken: (await send('/api/auth/csrf')).body.csrfToken }),
        });
    return {
        request,
        send,
        call,
        post: (path: string, body?: Record<string, unknown>) => call('POST', path, body),
        hasSession: () => [...jar.keys()].some((name) => name.endsWith('session-token')),
        hasPending: () => [...jar.keys()].some((name) => name.endsWith('second-factor')),
    };
}
type Browser = ReturnType<typeof browser>;

async function signIn() {
    const b = browser();
    await b.post('/api/auth/callback/credentials', { email: EMAIL, password: PASSWORD });
    return b;
}

const userId = async () => String((await User.first({ email: EMAIL }))!.get('id'));
const factors = async () =>
    (await Authenticator.listForUser(await userId())).filter((row) => row.confirmedAt != null).map((row) => row.kind);
const recoveryCodes = async () => VerificationToken.countByIdentifier(`recovery:${await userId()}`);
const code = (secret: string, offset = 0) => hotp(base32Decode(secret), totpStep() + offset);

/** The new password, a moment after whatever came before it: a tie is not older. */
async function newPassword() {
    await new Promise((resolve) => setTimeout(resolve, 3));
    await markAccessEnded(await userId(), env);
}
const pastTheMark = () => new Promise((resolve) => setTimeout(resolve, 3));

async function passkeyFor(b: Browser) {
    const { body } = await b.post('/api/auth/factors/passkeys/options');
    return (await createPasskey(RP, body.challenge, { userHandle: body.user.id })).response;
}

async function turnOnApp(b: Browser) {
    const { secret } = (await b.post('/api/auth/factors/totp')).body;
    const { status, body } = await b.post('/api/auth/factors/totp/confirm', { code: await code(secret) });
    expect(status).toBe(200);
    return { secret: secret as string, recoveryCodes: body.recoveryCodes as string[] };
}

/** Runs `newPassword` right after the next call of a model's write: what lands between a write and the second look. */
function during<T extends object>(model: T, method: keyof T & string) {
    const original = (model as any)[method].bind(model);
    return vi.spyOn(model as any, method).mockImplementationOnce(async (...args: unknown[]) => {
        const result = await original(...args);
        await newPassword();
        return result;
    });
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
    kv.store.clear();
    await d1.exec('DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;');
    await User.create({
        email: EMAIL,
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
    emitted.length = 0;
});

describe('sign-in factors on a session from before a new password', { timeout: 30_000 }, () => {
    it('control: a session from after it adds a passkey', async () => {
        await newPassword();
        await pastTheMark();
        const b = await signIn();
        expect((await b.post('/api/auth/factors/passkeys', { credential: await passkeyFor(b) })).status).toBe(200);
        expect(await factors()).toEqual(['passkey']);
    });

    it('refuses every change, and leaves the factors the person has', async () => {
        const b = await signIn();
        const { secret } = (await b.post('/api/auth/factors/totp')).body;
        const credential = await passkeyFor(b);
        await newPassword();
        // The session itself still answers here: only the mark says it is over
        expect(await getSession(b.request('/'), env, options)).not.toBeNull();
        // A route that only reads and asks for a recent sign-in hears it from the mark
        expect((await requireRecentSignIn(b.request('/api/admin/x'), env, options))?.status).toBe(403);

        const answers = [
            await b.post('/api/auth/factors/totp'),
            await b.post('/api/auth/factors/totp/confirm', { code: await code(secret) }),
            await b.post('/api/auth/factors/passkeys/options'),
            await b.post('/api/auth/factors/passkeys', { credential }),
        ];
        for (const { status, body } of answers) expect([status, body.code]).toEqual([401, 'UNAUTHORIZED']);
        expect(await factors()).toEqual([]);
        // The refused change told KV here: from now on the session does not read either
        expect((await requireRecentSignIn(b.request('/api/admin/x'), env, options))?.status).toBe(401);

        await pastTheMark();
        const owner = await signIn();
        await turnOnApp(owner);
        for (const { status, body } of [
            await b.call('DELETE', '/api/auth/factors/totp'),
            await b.post('/api/auth/factors/recovery-codes'),
        ]) {
            expect([status, body.code]).toEqual([401, 'UNAUTHORIZED']);
        }
        expect(await factors()).toEqual(['totp']);
        expect(await recoveryCodes()).toBe(10);
    });

    it('takes a passkey back when the new password comes while it is stored', async () => {
        const b = await signIn();
        const credential = await passkeyFor(b);
        during(Authenticator, 'addPasskeyWith');
        const { status, body } = await b.post('/api/auth/factors/passkeys', { credential });
        expect([status, body.code]).toEqual([403, 'REAUTH_REQUIRED']);
        expect(await factors()).toEqual([]);
        expect(await recoveryCodes()).toBe(0);
        expect(emitted).toEqual([]);
    });

    it('takes a second factor back, and leaves the first one with its recovery codes', async () => {
        const b = await signIn();
        await turnOnApp(b);
        const credential = await passkeyFor(b);
        during(Authenticator, 'addPasskeyWith');
        expect((await b.post('/api/auth/factors/passkeys', { credential })).status).toBe(403);
        expect(await factors()).toEqual(['totp']);
        expect(await recoveryCodes()).toBe(10);
    });

    it('takes an authenticator app back when the new password comes while it is confirmed', async () => {
        const b = await signIn();
        const { secret } = (await b.post('/api/auth/factors/totp')).body;
        during(Authenticator, 'confirmTotp');
        const { status, body } = await b.post('/api/auth/factors/totp/confirm', { code: await code(secret) });
        expect([status, body.recoveryCodes]).toEqual([403, undefined]);
        expect(await factors()).toEqual([]);
        expect(await recoveryCodes()).toBe(0);
    });

    it('hands out no recovery codes when the new password comes while they are made', async () => {
        const b = await signIn();
        await turnOnApp(b);
        during(VerificationToken, 'replaceMarkedSet');
        const { status, body } = await b.post('/api/auth/factors/recovery-codes');
        expect([status, body.recoveryCodes]).toEqual([403, undefined]);
        expect(await recoveryCodes()).toBe(0);
    });

    it('takes a passkey back when the look after it is stored cannot be made', async () => {
        const b = await signIn();
        const credential = await passkeyFor(b);
        const where = VerificationToken.where.bind(VerificationToken);
        // Three looks at the marks: the session's own, then the route's before its write and after it
        let looks = 0;
        vi.spyOn(VerificationToken, 'where').mockImplementation((async (filter: any, ...rest: []) => {
            const marks = JSON.stringify(filter?.identifier ?? '').includes('access-ended:');
            if (marks && ++looks === 3) throw new Error('D1 is away');
            return where(filter, ...rest);
        }) as never);
        expect((await b.post('/api/auth/factors/passkeys', { credential })).status).toBe(403);
        expect(looks).toBe(3);
        expect(await factors()).toEqual([]);
    });
});

describe('a sign-in waiting for its second factor', { timeout: 30_000 }, () => {
    async function waiting() {
        const app = await turnOnApp(await signIn());
        const b = await signIn();
        expect([b.hasPending(), b.hasSession()]).toEqual([true, false]);
        return { b, ...app };
    }

    it('control: finishes with a recovery code, also when it began after the new password', async () => {
        const { recoveryCodes: codes } = await waiting();
        await newPassword();
        await pastTheMark();
        const b = await signIn();
        expect((await b.post('/api/auth/two-factor/challenge', { recoveryCode: codes[0] })).status).toBe(200);
        expect(b.hasSession()).toBe(true);
    });

    it('is over after a new password, and spends no recovery code', async () => {
        const { b, recoveryCodes: codes } = await waiting();
        await newPassword();
        expect((await b.send('/api/auth/two-factor/challenge')).body).toEqual({ pending: false });
        const { status, body } = await b.post('/api/auth/two-factor/challenge', { recoveryCode: codes[0] });
        expect([status, body.code]).toEqual([401, 'SECOND_FACTOR_EXPIRED']);
        expect(b.hasSession()).toBe(false);
        expect(await recoveryCodes()).toBe(10);
    });

    it('gives out no session when the new password comes while it finishes', async () => {
        const { b, recoveryCodes: codes } = await waiting();
        during(VerificationToken, 'consumeByIdentifierAndToken');
        const { status, body } = await b.post('/api/auth/two-factor/challenge', { recoveryCode: codes[0] });
        expect([status, body.code]).toEqual([401, 'SECOND_FACTOR_EXPIRED']);
        expect(b.hasSession()).toBe(false);
        expect(await recoveryCodes()).toBe(10);
    });
});

describe('a password sign-in that read the old password just before the new one', { timeout: 30_000 }, () => {
    const credentials = { email: EMAIL, password: PASSWORD };

    it('control: signs in when no new password comes', async () => {
        const b = browser();
        expect((await b.post('/api/auth/callback/credentials', credentials)).status).toBe(200);
        expect(b.hasSession()).toBe(true);
    });

    it('gets no session', async () => {
        const b = browser();
        during(User, 'first');
        const { status, body } = await b.post('/api/auth/callback/credentials', credentials);
        expect([status, body.code]).toEqual([401, 'INVALID_CREDENTIALS']);
        expect(b.hasSession()).toBe(false);
    });

    it('cannot be finished with a second factor either', async () => {
        await turnOnApp(await signIn());
        const b = browser();
        during(User, 'first');
        await b.post('/api/auth/callback/credentials', credentials);
        expect(b.hasPending()).toBe(true);
        expect((await b.send('/api/auth/two-factor/challenge')).body).toEqual({ pending: false });
    });
});

describe('sessionPredatesAccessEnd', { timeout: 30_000 }, () => {
    it('is yes without a session, and concerns one person only', async () => {
        const b = await signIn();
        expect(await sessionPredatesAccessEnd(browser().request('/'), env)).toBe(true);
        await markAccessEnded('someone-else', env);
        expect(await sessionPredatesAccessEnd(b.request('/'), env)).toBe(false);
        await newPassword();
        expect(await sessionPredatesAccessEnd(b.request('/'), env)).toBe(true);
    });
});
