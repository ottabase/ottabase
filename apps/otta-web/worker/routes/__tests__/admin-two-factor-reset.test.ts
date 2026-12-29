// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A platform admin takes the sign-in factors off an account: for a lost device, and for an account whose only factor
// is not its owner's, who cannot sign in to remove it. The real Worker over SQLite.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { AuditLog, Authenticator, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

const sentMail = vi.hoisted(() => [] as Array<{ to: unknown; subject: unknown; body: string }>);
vi.mock('@ottabase/email', async (importOriginal) => ({
    ...((await importOriginal()) as object),
    sendTemplatedEmail: vi.fn(
        async (_mailer: unknown, message: { to: unknown; subject: unknown; variables?: { body?: string } }) => {
            sentMail.push({ to: message.to, subject: message.subject, body: String(message.variables?.body ?? '') });
            return { success: true };
        },
    ),
}));

const ORIGIN = 'https://acme.test';
const ADMIN = 'admin@acme.test';
const OLD_PASSWORD = 'Str0ng!Passw0rd';
let env: CloudflareEnv;
let ipCounter = 1;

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

async function call(path: string, init: RequestInit & { cookie?: string } = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET' && !headers.has('origin')) headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP KV rate limit is not under test.
    headers.set('CF-Connecting-IP', `10.3.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
    const response = await workerHandler.fetch!(new Request(`${ORIGIN}${path}`, { ...init, headers }), env, ctx);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body, setCookies: response.headers.getSetCookie() };
}

async function csrf() {
    const res = await call('/api/auth/csrf');
    expect(res.status).toBe(200);
    return { token: res.body.csrfToken as string, cookie: (res.setCookies[0] ?? '').split(';')[0] };
}

const sessionCookieOf = (setCookies: string[]) =>
    (setCookies.find((c) => c.split('=')[0].includes('session-token')) ?? '').split(';')[0];

/** Register an account with OLD_PASSWORD; its session cookie and organization. */
async function account(email: string) {
    const { token, cookie } = await csrf();
    const res = await call('/api/auth/register', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, password: OLD_PASSWORD, name: 'Tester', csrfToken: token }),
    });
    expect(res.status).toBe(200);
    const session = sessionCookieOf(res.setCookies);
    expect(session).not.toBe('');
    const me = await call('/api/auth/session', { cookie: session });
    const organizationId = me.body?.user?.organizationId as string;
    expect(typeof organizationId).toBe('string');
    return { email, session, organizationId };
}

type Person = Awaited<ReturnType<typeof account>>;

async function signIn(email: string, password: string) {
    const { token, cookie } = await csrf();
    const res = await call('/api/auth/callback/credentials', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, password, csrfToken: token }),
    });
    return { status: res.status, session: sessionCookieOf(res.setCookies) };
}

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
        OBCF_RATE_LIMITER_API_KEYS: { limit: async () => ({ success: true }) },
        OBCF_RATE_LIMITER: { limit: async () => ({ success: true }) },
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        // A mail transport (the outside world); sendTemplatedEmail itself is recorded above.
        DEV_EMAIL_TRAP_ENABLED: 'true',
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
    // The first account becomes platform owner (bootstrap)
    await account(ADMIN);
}, 60_000);

const idOf = async (email: string) => String((await User.first({ email }))!.get('id'));
const factorsOf = async (email: string) => (await Authenticator.listForUser(await idOf(email))).map((row) => row.kind);
const SUBJECT = 'Two-factor sign-in was turned off for your account';
const noticesTo = (email: string) => sentMail.filter((m) => m.to === email && m.subject === SUBJECT);

async function givePasskey(email: string) {
    await Authenticator.addPasskey({
        userId: await idOf(email),
        name: 'Not their laptop',
        credentialId: `credential-of-${email}`,
        publicKey: '{}',
        algorithm: -7,
        counter: 0,
        transports: [],
    });
}

async function giveApp(email: string) {
    const userId = await idOf(email);
    await Authenticator.beginTotp(userId, 'sealed');
    const app = (await Authenticator.totpFor(userId))!;
    await Authenticator.acceptTotpStep(app.id, 1);
    await Authenticator.confirmTotp({ id: app.id, userId, secret: 'sealed', step: 1 });
}

/** A member with a passkey and an authenticator app. */
async function memberWithFactors(email: string) {
    const person = await account(email);
    await givePasskey(email);
    await giveApp(email);
    expect(await factorsOf(email)).toHaveLength(2);
    return person;
}

/** The reset as the admin page sends it: with the CSRF token and its cookie. `token: false` leaves the token out. */
async function resetById(userId: string, cookie: string, { token = true } = {}) {
    const fresh = await csrf();
    return call(`/api/admin/users/${userId}/two-factor/reset`, {
        method: 'POST',
        cookie: [cookie, fresh.cookie].filter(Boolean).join('; '),
        body: JSON.stringify(token ? { csrfToken: fresh.token } : {}),
    });
}
const reset = async (email: string, cookie: string, options?: { token?: boolean }) =>
    resetById(await idOf(email), cookie, options);
const signedOut = async (session: string) => !(await call('/api/auth/session', { cookie: session })).body?.user?.id;
const detail = async (email: string, cookie: string) =>
    (await call(`/api/admin/users/${await idOf(email)}`, { cookie })).body.data;

describe("a platform admin clears a person's two-factor sign-in", { timeout: 60_000 }, () => {
    let admin: string;
    beforeAll(async () => {
        admin = (await signIn(ADMIN, OLD_PASSWORD)).session;
        expect(admin).not.toBe('');
    });

    it('takes every factor off, signs the person out, lets them in with the password alone, and tells them', async () => {
        const email = 'locked-out@acme.test';
        // The session they have: whoever holds a factor that is not theirs, or the lost device, has one like it
        const { session } = await memberWithFactors(email);
        expect(await signedOut(session)).toBe(false);
        // The password alone opens no session: a second factor is asked for
        expect((await signIn(email, OLD_PASSWORD)).session).toBe('');
        expect((await detail(email, admin)).twoFactor).toEqual({ app: true, passkeys: 1 });

        const answer = await reset(email, admin);
        expect([answer.status, answer.body]).toEqual([200, { data: { removed: true, signedOut: true } }]);
        expect(await factorsOf(email)).toEqual([]);
        expect(await signedOut(session)).toBe(true);
        expect((await detail(email, admin)).twoFactor).toEqual({ app: false, passkeys: 0 });
        expect((await signIn(email, OLD_PASSWORD)).session).not.toBe('');

        const [notice, ...more] = noticesTo(email);
        expect(more).toEqual([]);
        expect(notice.body).toContain(`href="${ORIGIN}/security"`);
        expect(notice.body).toContain('signed you out on every device');

        // Who did it, to whom: kept for the audit page
        const userId = await idOf(email);
        const kept = await vi.waitFor(async () => {
            const row = await AuditLog.first({ action: 'reset', resourceType: 'two_factor', resourceId: userId });
            expect(row).not.toBeNull();
            return row!;
        });
        expect(kept.get('userId')).toBe(await idOf(ADMIN));
    });

    it('still signs the person out and tells them when the factors went and the last step of it failed', async () => {
        const email = 'half-done@acme.test';
        const { session } = await memberWithFactors(email);
        // KV refuses the write that tells the person's sessions about the change
        const kv = env.OBCF_KV;
        const put = kv.put.bind(kv);
        let refused = 0;
        kv.put = (async (name: string, ...rest: unknown[]) => {
            if (/profile/.test(name) && refused++ === 0) throw new Error('KV limit exceeded');
            return (put as (...args: unknown[]) => Promise<void>)(name, ...rest);
        }) as typeof kv.put;
        const answer = await reset(email, admin).finally(() => (kv.put = put));
        expect(refused).toBeGreaterThan(0);
        expect([answer.status, answer.body.data]).toEqual([200, { removed: true, signedOut: true }]);
        expect(await factorsOf(email)).toEqual([]);
        expect(await signedOut(session)).toBe(true);
        expect(noticesTo(email)).toHaveLength(1);
    });

    it('says so when there was nothing to clear, and sends no mail', async () => {
        const email = 'no-factors@acme.test';
        await account(email);
        expect((await reset(email, admin)).body).toEqual({ data: { removed: false, signedOut: true } });
        expect(noticesTo(email)).toEqual([]);
    });

    it('is refused to someone who does not run the platform, and to nobody at all', async () => {
        const email = 'kept@acme.test';
        await memberWithFactors(email);
        const other = await account('other-owner@acme.test');
        expect((await reset(email, other.session)).status).toBe(403);
        expect((await reset(other.email, other.session)).status).toBe(403);
        expect((await reset(email, '')).status).toBe(401);
        expect(await factorsOf(email)).toHaveLength(2);
        expect(noticesTo(email)).toEqual([]);
    });

    it('is refused without the CSRF token, and from another site', async () => {
        const email = 'forged@acme.test';
        const { session } = await memberWithFactors(email);
        const missing = await reset(email, admin, { token: false });
        expect([missing.status, missing.body.code]).toEqual([403, 'CSRF_INVALID']);
        const fresh = await csrf();
        const elsewhere = await call(`/api/admin/users/${await idOf(email)}/two-factor/reset`, {
            method: 'POST',
            cookie: `${admin}; ${fresh.cookie}`,
            headers: { origin: 'https://evil.acme.test' },
            body: JSON.stringify({ csrfToken: fresh.token }),
        });
        expect([elsewhere.status, elsewhere.body.code]).toEqual([403, 'UNTRUSTED_ORIGIN']);
        expect(await factorsOf(email)).toHaveLength(2);
        expect(await signedOut(session)).toBe(false);
    });

    it('is not for an admin’s own account: the security page knows the rules that hold for them', async () => {
        await givePasskey(ADMIN);
        const answer = await reset(ADMIN, admin);
        expect([answer.status, answer.body.code]).toEqual([400, 'OWN_ACCOUNT']);
        expect(await factorsOf(ADMIN)).toEqual(['passkey']);
        expect(await signedOut(admin)).toBe(false);
    });

    it('asks an admin who signed in more than 15 minutes ago to sign in again', async () => {
        const email = 'later@acme.test';
        await memberWithFactors(email);
        const now = Date.now;
        vi.spyOn(Date, 'now').mockImplementation(() => now() + 16 * 60_000);
        const answer = await reset(email, admin).finally(() => vi.restoreAllMocks());
        expect([answer.status, answer.body.code]).toEqual([403, 'REAUTH_REQUIRED']);
        expect(await factorsOf(email)).toHaveLength(2);
    });

    it('answers 404 for an account that does not exist', async () => {
        expect((await resetById('no-such-user', admin)).status).toBe(404);
    });
});
