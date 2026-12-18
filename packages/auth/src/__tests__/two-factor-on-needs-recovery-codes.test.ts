// Two-factor turning on and its recovery codes being saved are one change: when the codes cannot
// be written, the person must not be left with two-factor on, no codes, and no way to finish.
// Real SQLite behind the D1 API; the codes' write is made to fail by a trigger, not a mock.

import {
    Account,
    accountsTable,
    Authenticator,
    authenticatorsTable,
    autoInit,
    clearConnection,
    OrganizationMember,
    organizationMembersTable,
    organizationsTable,
    registerConnection,
    registerModels,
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
import { hashToken } from '../crypto';
import type { AuthEnv, CreateAuthConfigOptions } from '../types';
import { createPasskey } from './soft-authenticator';
import { createSqliteD1 } from './sqlite-d1';

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const { handleAuthRequest, hashPassword } = await import('../backend-handler');
const { base32Decode, hotp, totpStep } = await import('../totp');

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

// The shared harness runs a batch as one transaction, as D1 does (one failing statement rolls
// back the rest), which is what this test relies on.
const d1 = createSqliteD1();
const d1Batch = d1 as unknown as { exec: (sql: string) => Promise<unknown> };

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
    const take = (response: Response) => {
        for (const header of response.headers.getSetCookie()) {
            const [pair, ...attributes] = header.split(';');
            const [name, ...value] = pair.split('=');
            if (attributes.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(name.trim());
            else jar.set(name.trim(), value.join('='));
        }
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
    };
}
type Browser = ReturnType<typeof browser>;

async function signIn() {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email: 'ana@example.com', password: PASSWORD });
    return { b, response, body: (await response.json()) as Record<string, unknown> };
}

const codeFor = (secret: string, offset = 0) => hotp(base32Decode(secret), totpStep() + offset);
const answer = async (response: Response) => ({
    status: response.status,
    ...((await response.json()) as { code?: string; recoveryCodes?: string[]; twoFactor?: Record<string, unknown> }),
});
const factorsOf = async (b: Browser) => answer(await b.send('/api/auth/factors'));

const failRecoveryCodes = () =>
    d1Batch.exec(
        `CREATE TRIGGER fail_codes BEFORE INSERT ON verification_tokens WHEN NEW.identifier LIKE 'recovery:%' ` +
            `BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;`,
    );
const allowRecoveryCodes = () => d1Batch.exec('DROP TRIGGER IF EXISTS fail_codes');
/** Rows of the mark that names the current set of codes (written in the same batch as the codes). */
const codeSetRows = async () =>
    VerificationToken.countByIdentifier(
        `recovery-set:${String((await User.first({ email: 'ana@example.com' }))!.get('id'))}`,
    );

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
    await allowRecoveryCodes();
    await d1Batch.exec(
        'DELETE FROM accounts; DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;',
    );
    await User.create({
        email: 'ana@example.com',
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
});

describe('authenticator-app setup whose recovery codes cannot be saved', () => {
    it('leaves two-factor off, or lets the next code finish the setup with recovery codes', async () => {
        const { b } = await signIn();
        const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };

        await failRecoveryCodes();
        const confirm = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) }),
        );
        await allowRecoveryCodes();
        const setRows = await codeSetRows();
        const after = await factorsOf(b);

        // The failure clears; the person types the next code, or starts again.
        const retry = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret, 1) }),
        );
        const restart = await answer(await b.post('/api/auth/factors/totp'));
        const nextSignIn = (await signIn()).body;
        // Asked last, since it would issue codes: does the regenerate route offer a way out?
        const regenerate = await answer(await b.post('/api/auth/factors/recovery-codes'));

        const observed = {
            confirm: [confirm.status, confirm.code],
            codeSetRowsAfterFailure: setRows,
            afterConfirm: after.twoFactor,
            retry: [retry.status, retry.code, retry.recoveryCodes?.length ?? 0],
            restart: [restart.status, restart.code],
            nextSignIn: nextSignIn.code ?? 'signed in',
            regenerate: [regenerate.status, regenerate.code, regenerate.recoveryCodes?.length ?? 0],
        };
        // The batch that failed left nothing behind (the harness batch is a transaction, as in D1).
        expect(setRows, JSON.stringify(observed)).toBe(0);
        const recovered =
            after.twoFactor?.enabled === false || (retry.status === 200 && (retry.recoveryCodes?.length ?? 0) > 0);
        expect(recovered, JSON.stringify(observed)).toBe(true);
    });
});

describe('first passkey whose recovery codes cannot be saved', () => {
    it('leaves two-factor off, or lets the person finish with recovery codes', async () => {
        const { b } = await signIn();
        const creation = (await (await b.post('/api/auth/factors/passkeys/options')).json()) as {
            challenge: string;
            user: { id: string };
        };
        const { response } = await createPasskey(RP, creation.challenge, { userHandle: creation.user.id });

        await failRecoveryCodes();
        const added = await answer(
            await b.post('/api/auth/factors/passkeys', { credential: response, name: 'Laptop' }),
        );
        await allowRecoveryCodes();
        const setRows = await codeSetRows();
        const after = await factorsOf(b);

        // Trying again once the failure clears (a new credential: the first one is already stored).
        const again = (await (await b.post('/api/auth/factors/passkeys/options')).json()) as { challenge: string };
        const retryCredential = await createPasskey(RP, again.challenge, { userHandle: creation.user.id });
        const retry = await answer(
            await b.post('/api/auth/factors/passkeys', { credential: retryCredential.response, name: 'Laptop' }),
        );
        const nextSignIn = (await signIn()).body;
        const regenerate = await answer(await b.post('/api/auth/factors/recovery-codes'));

        const observed = {
            added: [added.status, added.code],
            codeSetRowsAfterFailure: setRows,
            afterAdd: after.twoFactor,
            retry: [retry.status, retry.code, retry.recoveryCodes?.length ?? 0],
            nextSignIn: nextSignIn.code ?? 'signed in',
            regenerate: [regenerate.status, regenerate.code, regenerate.recoveryCodes?.length ?? 0],
        };
        expect(setRows, JSON.stringify(observed)).toBe(0);
        const recovered =
            after.twoFactor?.enabled === false ||
            (after.twoFactor?.recoveryCodesLeft as number) > 0 ||
            (retry.recoveryCodes?.length ?? 0) > 0;
        expect(recovered, JSON.stringify(observed)).toBe(true);
    });
});

// Requests that land between the code being accepted and the app being confirmed. The confirm is
// held at Authenticator.confirmTotp (the real method still runs after the other request) so the
// interleaving is exact, not left to timing.
describe('a setup changed between its code being accepted and the app being confirmed', () => {
    const userId = async () => String((await User.first({ email: 'ana@example.com' }))!.get('id'));
    const storedCodes = async () => VerificationToken.countByIdentifier(`recovery:${await userId()}`);
    /** The stored hash of a code the person was shown (stored lowercase, without the dashes). */
    const isStored = async (code: string) =>
        (await VerificationToken.first({
            identifier: `recovery:${await userId()}`,
            token: await hashToken(code.replace(/-/g, '')),
        })) !== null;
    const remove = async (b: Browser, path: string) => {
        const { csrfToken } = (await (await b.send('/api/auth/csrf')).json()) as { csrfToken: string };
        return b.send(path, { method: 'DELETE', body: JSON.stringify({ csrfToken }) });
    };
    /** Run `meanwhile` once, just before the first confirm writes. */
    const holdFirstConfirm = (meanwhile: () => Promise<unknown>) => {
        const original = Authenticator.confirmTotp.bind(Authenticator);
        let held = false;
        return vi.spyOn(Authenticator, 'confirmTotp').mockImplementation(async (...args) => {
            if (!held) {
                held = true;
                await meanwhile();
            }
            return original(...args);
        });
    };
    afterEach(() => vi.restoreAllMocks());

    it('a restart in between: the confirm is refused, the new setup stays pending, the old secret never turns on', async () => {
        const { b } = await signIn();
        const first = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        let second = { secret: '' };
        holdFirstConfirm(async () => {
            second = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        });

        const confirm = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(first.secret) }),
        );
        vi.restoreAllMocks();
        const after = await factorsOf(b);
        // The phone holding the first secret cannot finish; the second secret can.
        const oldSecret = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(first.secret, 1) }),
        );
        const newSecret = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(second.secret, 1) }),
        );

        expect({
            confirm: [confirm.status, confirm.code, confirm.recoveryCodes?.length ?? 0],
            after: [after.twoFactor?.enabled, after.twoFactor?.totpPending],
            oldSecret: oldSecret.status,
            newSecret: [newSecret.status, newSecret.recoveryCodes?.length ?? 0],
        }).toEqual({
            confirm: [409, 'NO_PENDING_SETUP', 0],
            after: [false, true],
            oldSecret: 401,
            newSecret: [200, 10],
        });
    });

    it('a restart confirmed in between, in the same millisecond: the held confirm writes no codes over it', async () => {
        // One clock for every request, so both confirms stamp the same confirmed_at and accept the
        // same step: only the secret tells the two setups apart.
        vi.spyOn(Date, 'now').mockReturnValue(Date.now());
        const { b } = await signIn();
        const first = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        let other = { status: 0 } as Awaited<ReturnType<typeof answer>>;
        holdFirstConfirm(async () => {
            const second = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
            other = await answer(
                await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(second.secret) }),
            );
        });

        const held = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(first.secret) }),
        );

        expect({
            held: [held.status, held.recoveryCodes?.length ?? 0],
            other: [other.status, other.recoveryCodes?.length ?? 0],
            stored: await storedCodes(),
            setRows: await codeSetRows(),
            shownAreStored: (other.recoveryCodes?.length ?? 0) > 0 && (await isStored(other.recoveryCodes![0])),
        }).toEqual({ held: [409, 0], other: [200, 10], stored: 10, setRows: 1, shownAreStored: true });
    });

    it('a removal in between: the confirm is refused and leaves no recovery codes behind', async () => {
        const { b } = await signIn();
        const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        holdFirstConfirm(() => remove(b, '/api/auth/factors/totp'));

        const confirm = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) }),
        );
        const after = await factorsOf(b);

        expect({
            confirm: [confirm.status, confirm.code, confirm.recoveryCodes?.length ?? 0],
            enabled: after.twoFactor?.enabled,
            codes: await storedCodes(),
            setRows: await codeSetRows(),
        }).toEqual({ confirm: [409, 'NO_PENDING_SETUP', 0], enabled: false, codes: 0, setRows: 0 });
    });

    it('two confirms with neighbouring codes: one finishes with codes, the other is refused', async () => {
        const { b } = await signIn();
        const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        let other = { status: 0 } as Awaited<ReturnType<typeof answer>>;
        holdFirstConfirm(async () => {
            other = await answer(
                await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret, 1) }),
            );
        });

        const held = await answer(
            await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) }),
        );
        const shown = [held, other].filter((r) => (r.recoveryCodes?.length ?? 0) > 0);

        expect({
            statuses: [held.status, other.status],
            sets: shown.length,
            stored: await storedCodes(),
            setRows: await codeSetRows(),
            shownAreStored: shown.length === 1 && (await isStored(shown[0].recoveryCodes![0])),
        }).toEqual({ statuses: [409, 200], sets: 1, stored: 10, setRows: 1, shownAreStored: true });
    });

    it('an app confirmed while a first passkey is added: the passkey keeps no codes of its own', async () => {
        const { b } = await signIn();
        const begin = (await (await b.post('/api/auth/factors/totp')).json()) as { secret: string };
        const creation = (await (await b.post('/api/auth/factors/passkeys/options')).json()) as {
            challenge: string;
            user: { id: string };
        };
        const { response } = await createPasskey(RP, creation.challenge, { userHandle: creation.user.id });
        let app = { status: 0 } as Awaited<ReturnType<typeof answer>>;
        const original = Authenticator.addPasskeyWith.bind(Authenticator);
        vi.spyOn(Authenticator, 'addPasskeyWith').mockImplementation(async (...args) => {
            app = await answer(await b.post('/api/auth/factors/totp/confirm', { code: await codeFor(begin.secret) }));
            return original(...args);
        });

        const passkey = await answer(
            await b.post('/api/auth/factors/passkeys', { credential: response, name: 'Laptop' }),
        );

        expect({
            app: [app.status, app.recoveryCodes?.length ?? 0],
            passkey: [passkey.status, passkey.recoveryCodes?.length ?? 0],
            stored: await storedCodes(),
            appCodesStored: await isStored(app.recoveryCodes![0]),
        }).toEqual({ app: [200, 10], passkey: [200, 0], stored: 10, appCodesStored: true });
    });
});
