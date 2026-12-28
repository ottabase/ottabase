// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Which sign-in routes write to KV, and what they do when KV refuses a write. Sessions live in KV and
// Workers Free allows a fixed number of writes a day, so the public forms leave them to the sign-ins.
//
// The Worker's own fetch handler, the real routes and @ottabase/auth over SQLite. Only the KV binding
// is a stand-in: it records every put, and can refuse them. OBCF_RATE_LIMITER is an always-allow
// limiter, because wrangler.jsonc binds one in every env; the KV fallback has its own cases.

import { hashToken } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { User, VerificationToken } from '@ottabase/ottaorm/models';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

// Mail is the outside world: recorded, not rendered and sent.
const sentMail = vi.hoisted(() => [] as Array<{ to: unknown; subject: unknown }>);
vi.mock('@ottabase/email', async (importOriginal) => ({
    ...((await importOriginal()) as object),
    sendTemplatedEmail: vi.fn(async (_mailer: unknown, message: { to: unknown; subject: unknown }) => {
        sentMail.push({ to: message.to, subject: message.subject });
        return { success: true };
    }),
}));

const ORIGIN = 'https://acme.test';
const PASSWORD = 'Str0ng!Passw0rd';
/** What Cloudflare throws from put() once the day's writes are used up. */
const QUOTA_ERROR = 'KV put() limit exceeded for the day.';
/** Mirrors the OBCF_RATE_LIMITER binding wrangler.jsonc declares in every env; it never refuses here. */
const ALLOW_ALL_LIMITER = { limit: async () => ({ success: true }) };

type Env = Record<string, unknown>;
let env: CloudflareEnv;
let ipCounter = 1;
let logs: string[];

/** The KV switchboard: every put is recorded, and puts can be refused past a limit. */
const kv = {
    puts: [] as string[],
    refused: [] as string[],
    /** Refuse every put of a matching key. */
    refuse: null as null | ((key: string) => boolean),
    /** Puts still allowed; Infinity = no limit in play. */
    writesLeft: Number.POSITIVE_INFINITY,
};

function countingKv(): KVNamespace {
    const inner = memoryKv();
    const read = inner.get.bind(inner) as (name: string, type?: string) => Promise<unknown>;
    const metadata = new Map<string, unknown>();
    return Object.assign(inner, {
        async put(name: string, value: string, options?: { expirationTtl?: number; metadata?: unknown }) {
            if (kv.writesLeft <= 0 || kv.refuse?.(name)) {
                kv.refused.push(name);
                throw new Error(QUOTA_ERROR);
            }
            kv.writesLeft -= 1;
            kv.puts.push(name);
            metadata.set(name, options?.metadata ?? null);
            inner.store.set(name, {
                value,
                expiresAt: options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null,
            });
        },
        async delete(name: string) {
            inner.store.delete(name);
        },
        // KV's get takes a type string or `{ type }` (the brand cache passes the object form).
        async get(name: string, type?: string | { type?: string }) {
            return read(name, typeof type === 'object' ? type?.type : type);
        },
        async getWithMetadata(name: string, type?: string) {
            const value = await read(name, type);
            return { value, metadata: value === null ? null : (metadata.get(name) ?? null), cacheStatus: null };
        },
    }) as unknown as KVNamespace;
}

function resetKvLog() {
    kv.puts = [];
    kv.refused = [];
}

async function call(path: string, init: RequestInit & { cookie?: string; ip?: string } = {}, extraEnv: Env = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
    headers.set('CF-Connecting-IP', init.ip ?? `10.3.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
    const response = await workerHandler.fetch!(
        new Request(`${ORIGIN}${path}`, { ...init, headers }),
        { ...env, ...extraEnv } as CloudflareEnv,
        ctx,
    );
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, body, setCookies: response.headers.getSetCookie() };
}

const isSessionCookie = (c: string) => c.split('=')[0].includes('session-token');
const sessionCookieOf = (setCookies: string[]) => (setCookies.find(isSessionCookie) ?? '').split(';')[0];
/** The Set-Cookie that clears the session cookie (Max-Age=0), or null. */
const clearingCookieOf = (setCookies: string[]) =>
    setCookies.find((c) => isSessionCookie(c) && /;\s*max-age=0/i.test(c)) ?? null;

async function csrf(extraEnv: Env = {}) {
    const res = await call('/api/auth/csrf', {}, extraEnv);
    expect(res.status).toBe(200);
    return { token: res.body.csrfToken as string, cookie: (res.setCookies[0] ?? '').split(';')[0] };
}

/** A verified account with PASSWORD, made through registration; returns its session cookie. */
async function account(email: string) {
    const { token, cookie } = await csrf();
    const res = await call('/api/auth/register', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, password: PASSWORD, name: 'Tester', csrfToken: token }),
    });
    expect(res.status).toBe(200);
    const user = await User.first({ email });
    if (!user?.get('emailVerified')) await User.update(user!.get('id') as string, { emailVerified: Date.now() });
    return sessionCookieOf(res.setCookies);
}

async function signIn(email: string, password = PASSWORD, ip?: string, extraEnv: Env = {}) {
    const { token, cookie } = await csrf(extraEnv);
    return call(
        '/api/auth/callback/credentials',
        { method: 'POST', cookie, ip, body: JSON.stringify({ email, password, csrfToken: token }) },
        extraEnv,
    );
}

async function signOut(session: string, extraEnv: Env = {}, csrfToken?: string) {
    const { token, cookie } = await csrf();
    return call(
        '/api/auth/signout',
        {
            method: 'POST',
            cookie: `${cookie}; ${session}`,
            body: JSON.stringify({ csrfToken: csrfToken ?? token }),
        },
        extraEnv,
    );
}

async function changePassword(session: string, newPassword: string) {
    const { token, cookie } = await csrf();
    return call('/api/auth/password/change', {
        method: 'POST',
        cookie: `${cookie}; ${session}`,
        body: JSON.stringify({ currentPassword: PASSWORD, newPassword, csrfToken: token }),
    });
}

/** Who the server says this cookie belongs to (null = signed out). */
async function sessionEmail(session: string): Promise<string | null> {
    const res = await call('/api/auth/session', { cookie: session });
    return res.body?.user?.email ?? null;
}

const anonymousPost = (path: string, body: unknown, extraEnv: Env = {}, ip?: string) =>
    call(path, { method: 'POST', ip, body: JSON.stringify(body) }, extraEnv);
const resetRequest = (email: string, extraEnv: Env = {}, ip?: string) =>
    anonymousPost('/api/auth/password/reset/request', { email }, extraEnv, ip);
const resend = (email: string, extraEnv: Env = {}, ip?: string) =>
    anonymousPost('/api/auth/verify-email/resend', { email }, extraEnv, ip);

async function magicLink(email: string) {
    const { token, cookie } = await csrf();
    return call('/api/auth/signin/email', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, csrfToken: token }),
    });
}

async function register(email: string) {
    const { token, cookie } = await csrf();
    return call('/api/auth/register', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, password: PASSWORD, name: 'Tester', csrfToken: token }),
    });
}

/** The cooldown rows in the table, live and over. */
async function cooldownRows() {
    const { results } = await (env.OBCF_D1 as D1Database)
        .prepare("SELECT identifier, expires FROM verification_tokens WHERE identifier LIKE 'mail-cooldown:%'")
        .all<{ identifier: string; expires: number }>();
    return results;
}

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: countingKv(),
        OBCF_D1: d1,
        OBCF_RATE_LIMITER: ALLOW_ALL_LIMITER,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        // A mail transport (the outside world): the dev trap, which stores mail in KV.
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
    // The first account becomes platform owner (bootstrap): take that seat out of the way.
    await account('first@acme.test');
}, 60_000);

beforeEach(() => {
    kv.writesLeft = Number.POSITIVE_INFINITY;
    resetKvLog();
    logs = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
        vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
            logs.push(args.map((a) => (typeof a === 'string' ? a : String(a))).join(' '));
        });
    }
});

afterEach(() => {
    kv.writesLeft = Number.POSITIVE_INFINITY;
    kv.refuse = null;
    vi.restoreAllMocks();
});

describe('the forms that mail an address', { timeout: 30_000 }, () => {
    it.each([
        ['password reset', resetRequest],
        ['verification resend', resend],
    ])('%s writes nothing to KV, with or without an account', async (name, ask) => {
        const slug = name.replace(' ', '-');
        await account(`${slug}@acme.test`);
        // Not verified, so both forms have a mail to send.
        const user = await User.first({ email: `${slug}@acme.test` });
        await User.update(user!.get('id') as string, { emailVerified: null });
        sentMail.length = 0;
        resetKvLog();

        for (const email of [`${slug}@acme.test`, `${slug}-nobody@acme.test`]) {
            expect(await ask(email)).toMatchObject({ status: 200, body: { success: true, sent: true } });
        }
        expect(sentMail.map((mail) => mail.to)).toEqual([`${slug}@acme.test`]);
        expect(kv.puts).toEqual([]);
    });

    it('a magic link writes nothing to KV but the mail the dev trap keeps, and mails once a minute', async () => {
        const trapped = () => kv.puts.filter((key) => key.startsWith('dev-email-trap:'));
        const first = await magicLink('magic-nobody@acme.test');
        const second = await magicLink('magic-nobody@acme.test');

        expect(first).toMatchObject({ status: 200, body: { success: true } });
        expect({ status: second.status, body: second.body }).toEqual({ status: first.status, body: first.body });
        expect(trapped()).toHaveLength(1);
        expect(kv.puts).toEqual(trapped());
    });

    it('mails an account once a minute also when KV refuses writes', async () => {
        const email = 'once-a-minute@acme.test';
        await account(email);
        kv.writesLeft = 0;
        const mails = () => sentMail.filter((m) => m.to === email && m.subject === 'Reset your password').length;
        for (let i = 0; i < 3; i++) expect((await resetRequest(email)).status).toBe(200);
        expect(mails()).toBe(1);

        // Over: the next one mails again.
        await (env.OBCF_D1 as D1Database)
            .prepare("UPDATE verification_tokens SET expires = 1 WHERE identifier LIKE 'mail-cooldown:%'")
            .run();
        await resetRequest(email);
        expect(mails()).toBe(2);
    });

    it('keeps no address in the row, and sweeps the rows that are over but no other row', async () => {
        const d1 = env.OBCF_D1 as D1Database;
        await d1.prepare("DELETE FROM verification_tokens WHERE identifier LIKE 'mail-cooldown:%'").run();
        // Expired rows of other kinds, on both sides of the range the sweep covers.
        for (const identifier of ['login:keep@acme.test', 'verify:keep@acme.test']) {
            await VerificationToken.create({ identifier, token: 'keep', expires: 1 });
        }

        await resetRequest('swept@acme.test');
        const [row, ...others] = await cooldownRows();
        expect(others).toEqual([]);
        expect(row.identifier).toBe(`mail-cooldown:password-reset:${await hashToken('swept@acme.test')}`);
        expect(row.expires - Date.now()).toBeGreaterThan(30_000);
        expect(row.expires - Date.now()).toBeLessThanOrEqual(60_000);

        await d1.prepare("UPDATE verification_tokens SET expires = 1 WHERE identifier LIKE 'mail-cooldown:%'").run();
        await resetRequest('live@acme.test');
        await resend('sweeper@acme.test');
        expect((await cooldownRows()).map((r) => r.identifier).sort()).toEqual(
            [
                `mail-cooldown:password-reset:${await hashToken('live@acme.test')}`,
                `mail-cooldown:verify-resend:${await hashToken('sweeper@acme.test')}`,
            ].sort(),
        );
        expect(await VerificationToken.countByIdentifier('login:keep@acme.test')).toBe(1);
        expect(await VerificationToken.countByIdentifier('verify:keep@acme.test')).toBe(1);
    });

    it('answers as always when the cooldown cannot be stored, and logs no hash of the address', async () => {
        // D1 drops every write to the table; the error text is the ORM's own.
        const d1 = env.OBCF_D1 as D1Database;
        const prepare = d1.prepare.bind(d1);
        vi.spyOn(d1, 'prepare').mockImplementation((sql: string) => {
            if (!/^\s*(insert into|delete from)\s+"?verification_tokens/i.test(sql)) return prepare(sql);
            const lost = async () => {
                throw new Error('D1_ERROR: Network connection lost.');
            };
            const statement = { bind: () => statement, all: lost, raw: lost, first: lost, run: lost };
            return statement as unknown as D1PreparedStatement;
        });
        const res = await resetRequest('no-row@acme.test');

        expect(res).toMatchObject({ status: 200, body: { success: true, sent: true } });
        expect(logs.filter((entry) => entry.includes('auth_mail_cooldown_write_failed'))).toHaveLength(1);
        expect(logs.join('\n')).not.toContain(await hashToken('no-row@acme.test'));
        expect(logs.join('\n')).not.toContain('no-row@acme.test');
    });

    it('leave the KV writes a sign-in needs', async () => {
        const email = 'signs-in@acme.test';
        await account(email);
        kv.writesLeft = 1;
        for (let i = 0; i < 3; i++) {
            await resetRequest(`somebody-${i}@acme.test`);
            await resend(`somebody-${i}@acme.test`);
        }
        expect((await signIn(email)).status).toBe(200);
    });
});

describe('when KV refuses writes', { timeout: 30_000 }, () => {
    it('sign-out clears the cookie and says the session was not revoked', async () => {
        const session = await account('signs-out@acme.test');
        kv.writesLeft = 0;
        const res = await signOut(session);

        expect(res).toMatchObject({ status: 200, body: { success: true, revoked: false } });
        expect(clearingCookieOf(res.setCookies)).not.toBeNull();
    });

    it('ending the current session on the sessions page clears the cookie too', async () => {
        const session = await account('ends-own@acme.test');
        const list = await call('/api/users/me/sessions', { cookie: session });
        const current = list.body.sessions.find((entry: { current: boolean }) => entry.current);
        kv.writesLeft = 0;
        const res = await call(`/api/users/me/sessions/${current.id}`, { method: 'DELETE', cookie: session });

        expect(res).toMatchObject({ status: 200, body: { signedOut: true } });
        expect(clearingCookieOf(res.setCookies)).not.toBeNull();
        expect(logs.join('\n')).toContain('auth_sign_out_revoke_failed');
    });

    it('a right password answers 503 with a message for the login page', async () => {
        await account('refused@acme.test');
        kv.writesLeft = 0;
        const res = await signIn('refused@acme.test');

        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({
            code: 'SIGN_IN_UNAVAILABLE',
            error: "Sign-in isn't available right now. Please try again later.",
        });
        expect(sessionCookieOf(res.setCookies)).toBe('');
    });

    it('registration says the account was made, and it signs in once KV is back', async () => {
        const email = 'registered@acme.test';
        kv.writesLeft = 0;
        const res = await register(email);

        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({
            code: 'SIGN_IN_UNAVAILABLE',
            error: "Your account was created, but sign-in isn't available right now. Please sign in later.",
        });
        expect(sessionCookieOf(res.setCookies)).toBe('');

        kv.writesLeft = Number.POSITIVE_INFINITY;
        const later = await signIn(email);
        expect(later.status).toBe(200);
        expect(later.body.session.user.organizationId).toBeTruthy();
    });

    it('a password change that cannot renew the session says the password was changed', async () => {
        const email = 'changes-password@acme.test';
        const session = await account(email);
        // The old sessions are ended; only the new session's record is refused.
        kv.refuse = (key) => key.includes(':sess:');
        const res = await changePassword(session, 'N3w!Passw0rd');

        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({
            code: 'SIGN_IN_UNAVAILABLE',
            error: 'Your password was changed, but you were signed out. Please sign in again later.',
        });
        expect(kv.refused).not.toEqual([]);
        expect(sessionCookieOf(res.setCookies)).toBe('');
        kv.refuse = null;
        expect(await sessionEmail(session)).toBeNull();
        expect((await signIn(email, 'N3w!Passw0rd')).status).toBe(200);
    });

    it('a password change that cannot sign out the other devices says both', async () => {
        const email = 'changes-only@acme.test';
        const session = await account(email);
        kv.writesLeft = 0;
        const res = await changePassword(session, 'N3w!Passw0rd');

        expect(res.status).toBe(500);
        expect(res.body).toMatchObject({
            code: 'REVOCATION_FAILED',
            error: 'Your password was changed, but devices that were already signed in could not be signed out. Please change your password again later to finish this.',
        });
        kv.writesLeft = Number.POSITIVE_INFINITY;
        expect((await signIn(email, 'N3w!Passw0rd')).status).toBe(200);
    });

    it('a password reset that cannot sign out the other devices says both', async () => {
        const email = 'resets-only@acme.test';
        await account(email);
        await VerificationToken.create({
            identifier: `reset:${email}`,
            token: await hashToken('reset-token'),
            expires: Date.now() + 60_000,
        });
        kv.writesLeft = 0;
        const res = await anonymousPost('/api/auth/password/reset/confirm', {
            email,
            token: 'reset-token',
            password: 'N3w!Passw0rd',
        });

        expect(res.status).toBe(500);
        expect(res.body).toMatchObject({
            code: 'REVOCATION_FAILED',
            error: 'Your password was reset, but devices that were already signed in could not be signed out. Please ask for a new reset link later to finish this.',
        });
        kv.writesLeft = Number.POSITIVE_INFINITY;
        expect((await signIn(email, 'N3w!Passw0rd')).status).toBe(200);
    });
});

describe('the verify link', { timeout: 30_000 }, () => {
    it('stores the time of the first verification, and the password still signs in', async () => {
        const email = 'verify@acme.test';
        await register(email);
        const link = async (token: string) => {
            await VerificationToken.create({
                identifier: `verify:${email}`,
                token: await hashToken(token),
                expires: Date.now() + 60_000,
            });
            return call(`/api/auth/verify-email?token=${token}&email=${encodeURIComponent(email)}`);
        };
        const time = async () => new Date((await User.first({ email }))!.get('emailVerified') as never).getTime();

        expect((await User.first({ email }))!.get('emailVerified')).toBeFalsy();
        const started = Date.now();
        expect((await link('first')).status).toBe(200);
        const first = await time();
        expect(first).toBeGreaterThanOrEqual(started);
        expect((await link('second')).status).toBe(200);
        expect(await time()).toBe(first);
        expect((await signIn(email, PASSWORD)).status).toBe(200);
    });
});

describe('a sign-out over the rate limit', { timeout: 30_000 }, () => {
    const REFUSING = { OBCF_RATE_LIMITER: { limit: async () => ({ success: false }) } };

    it('still clears the cookie, and writes nothing to KV', async () => {
        const session = await account('over-the-limit@acme.test');
        resetKvLog();
        const res = await signOut(session, REFUSING);

        expect(res).toMatchObject({ status: 200, body: { success: true, revoked: false } });
        expect(clearingCookieOf(res.setCookies)).not.toBeNull();
        expect(kv.puts).toEqual([]);
    });

    it('still needs the CSRF token', async () => {
        const session = await account('over-the-limit-csrf@acme.test');
        const res = await signOut(session, REFUSING, 'not-the-token');

        expect(res.status).toBe(403);
        expect(clearingCookieOf(res.setCookies)).toBeNull();
    });
});

describe('the KV fallback limiter (no OBCF_RATE_LIMITER binding)', { timeout: 30_000 }, () => {
    const NO_LIMITER = { OBCF_RATE_LIMITER: undefined };
    const thirteen = async (ip: string) => {
        const statuses: number[] = [];
        for (let i = 0; i < 13; i++) {
            statuses.push((await resetRequest(`fallback-${i}@acme.test`, NO_LIMITER, ip)).status);
        }
        return statuses;
    };

    it('writes once per allowed request and not at all for a refused one', async () => {
        const statuses = await thirteen('203.0.113.7');
        expect(statuses).toEqual([...Array(10).fill(200), ...Array(3).fill(429)]);
        expect(kv.puts.filter((key) => key.includes('ratelimit'))).toHaveLength(10);
    });

    it('lets requests through when KV cannot store the count', async () => {
        kv.writesLeft = 0;
        expect(await thirteen('203.0.113.8')).toEqual(Array(13).fill(200));
        expect(kv.refused.filter((key) => key.includes('ratelimit'))).toHaveLength(13);
    });
});
