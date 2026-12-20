// @vitest-environment node
// A right second-factor proof clears the count of wrong code guesses (clearAttempts). When that
// one write fails (a lost D1 connection), the right proof still finishes what it was sent for, as a
// right password does: the clear never throws, it logs `auth_factor_attempts_clear_failed`. Before,
// a recovery code was spent with no session and no restore, so the person lost it for good.
//
// End to end through handleAuthRequest over real SQLite and an in-memory KV. The only stand-in
// is one statement made to fail once: the DELETE on verification_tokens whose single parameter
// is the account's counter identifier (`factor-attempt-account:<userId>`). Not the sweep that
// counts a guess (it compares `expires` and binds more parameters), not any other write.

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
import type { AuthEnv } from '../types';
import { createSqliteD1 } from './sqlite-d1';

// First-user bootstrap (the platform owner's organization) is bootstrap.test.ts's business.
vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const { handleAuthRequest, hashPassword } = await import('../backend-handler');
const { base32Decode, hotp, totpStep } = await import('../totp');

const ORIGIN = 'https://app.example.com';
const PASSWORD = 'correct horse battery staple';

/** Armed by a test: the next statement matching `target` throws, once. */
const fault = {
    target: null as null | ((sql: string, params: unknown[]) => boolean),
    hits: [] as string[],
};

function withFault<T extends object>(d1: T): T {
    const target = d1 as unknown as { prepare: (sql: string) => any };
    const prepare = target.prepare.bind(d1);
    target.prepare = (sql: string) => {
        const stmt = prepare(sql);
        let params: unknown[] = [];
        const trip = () => {
            if (fault.target?.(sql, params)) {
                fault.target = null;
                fault.hits.push(sql);
                throw new Error('D1_ERROR: Network connection lost.');
            }
        };
        const wrapped: Record<string, unknown> = {
            bind(...p: unknown[]) {
                params = p;
                stmt.bind(...p);
                return wrapped;
            },
            allSync() {
                trip();
                return stmt.allSync();
            },
        };
        for (const method of ['all', 'raw', 'first', 'run'] as const) {
            wrapped[method] = async (...args: unknown[]) => {
                trip();
                return stmt[method](...args);
            };
        }
        return wrapped;
    };
    return d1;
}

/** Only the clear of the account's code-guess counter. */
const accountCounterClear = (sql: string, params: unknown[]) =>
    /^\s*delete\s+from\s+"?verification_tokens"?/i.test(sql) &&
    !/"expires"\s*[<>]/i.test(sql) &&
    params.length === 1 &&
    typeof params[0] === 'string' &&
    params[0].startsWith('factor-attempt-account:');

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

const d1 = withFault(createSqliteD1());
const env: AuthEnv = {
    AUTH_SECRET: 'test-secret-at-least-32-chars-long!!',
    AUTH_URL: ORIGIN,
    ENVIRONMENT: 'test',
    OBCF_D1: d1 as never,
    OBCF_KV: createFakeKv(),
};

/** The error code a JSON answer carries, or null. */
const codeOf = async (response: Response) =>
    (
        (await response
            .clone()
            .json()
            .catch(() => ({}))) as { code?: string }
    ).code ?? null;

/** A browser: keeps the cookies the server sets and sends them back. */
function browser() {
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const send = async (path: string, init: RequestInit = {}) => {
        // No try/catch: the package's router answers a handler's rejection itself (500 AUTH_ERROR).
        const response = await handleAuthRequest(
            new Request(`${ORIGIN}${path}`, {
                ...init,
                headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie(), ...init.headers },
            }),
            env,
            {},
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
        async post(path: string, body: Record<string, unknown> = {}) {
            return send(path, { method: 'POST', body: JSON.stringify({ ...body, csrfToken: await csrf() }) });
        },
        hasSession: () => [...jar.keys()].some((name) => name.endsWith('session-token')),
        hasPending: () => [...jar.keys()].some((name) => name.endsWith('second-factor')),
    };
}

const codeFor = async (secret: string, offset = 0) => hotp(base32Decode(secret), totpStep() + offset);

async function passwordSignIn() {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email: 'ana@example.com', password: PASSWORD });
    expect(response.status).toBe(200);
    return b;
}

async function anaId(): Promise<string> {
    return String((await User.first({ email: 'ana@example.com' }))!.get('id'));
}
/** The failed clear's log line: logged once, and without the user id the query carried. */
async function clearFailureLog() {
    const userId = await anaId();
    const lines = vi
        .mocked(console.warn)
        .mock.calls.map((args) => String(args[0]))
        .filter((line) => line.includes('auth_factor_attempts_clear_failed'));
    return { clearFailureLogged: lines.length === 1, userIdInLog: lines.some((line) => line.includes(userId)) };
}
const recoveryCount = async () => VerificationToken.countByIdentifier(`recovery:${await anaId()}`);
const totpConfirmed = async () => (await Authenticator.totpFor(await anaId()))?.confirmedAt != null;

/** Turn the authenticator app on; returns its secret and recovery codes. */
async function enrollTotp() {
    const b = await passwordSignIn();
    const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
    const confirm = await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) });
    expect(confirm.status).toBe(200);
    const { recoveryCodes } = (await confirm.json()) as { recoveryCodes: string[] };
    return { secret: begin.secret, recoveryCodes };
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
    fault.target = null;
    fault.hits = [];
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

describe('clearing the code-guess counter fails', { timeout: 30_000 }, () => {
    it('a sign-in finished with a recovery code does not lose the code to that failure', async () => {
        const { recoveryCodes } = await enrollTotp();
        const b = await passwordSignIn();
        expect(b.hasPending()).toBe(true);
        expect(await recoveryCount()).toBe(10);

        fault.target = accountCounterClear;
        const finished = await b.post('/api/auth/two-factor/challenge', { recoveryCode: recoveryCodes[0] });

        expect(fault.hits).toHaveLength(1);
        // The proof was right, so the sign-in finishes and the code is spent on it.
        expect({
            status: finished.status,
            code: await codeOf(finished),
            signedIn: b.hasSession(),
            pending: b.hasPending(),
            recoveryCodesLeft: await recoveryCount(),
            ...(await clearFailureLog()),
        }).toEqual({
            status: 200,
            code: null,
            signedIn: true,
            pending: false,
            recoveryCodesLeft: 9,
            clearFailureLogged: true,
            userIdInLog: false,
        });
    });

    it('a sign-in finished with an authenticator code still finishes', async () => {
        const { secret } = await enrollTotp();
        const b = await passwordSignIn();

        fault.target = accountCounterClear;
        const finished = await b.post('/api/auth/two-factor/challenge', { code: await codeFor(secret, 1) });

        expect(fault.hits).toHaveLength(1);
        expect({
            status: finished.status,
            code: await codeOf(finished),
            signedIn: b.hasSession(),
            ...(await clearFailureLog()),
        }).toEqual({ status: 200, code: null, signedIn: true, clearFailureLogged: true, userIdInLog: false });
    });

    it('confirming an authenticator app setup with a right code still turns it on', async () => {
        const b = await passwordSignIn();
        const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };

        fault.target = accountCounterClear;
        const confirm = await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) });

        expect(fault.hits).toHaveLength(1);
        expect({
            status: confirm.status,
            code: await codeOf(confirm),
            totpOn: await totpConfirmed(),
            ...(await clearFailureLog()),
        }).toEqual({ status: 200, code: null, totpOn: true, clearFailureLogged: true, userIdInLog: false });
    });
});
