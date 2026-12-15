// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The two mail requests that take any address, POST /api/auth/verify-email/resend and
// POST /api/auth/password/reset/request, give one answer whether or not the address holds an account,
// and for the resend whether or not it is verified, with or without a mail provider; a repeat inside
// the one-minute cooldown takes the same short path for every address. Through the Worker's own fetch handler, the real routes and the real
// @ottabase/auth handler, over SQLite (the setup of auth-config-flags.test.ts).

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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
// The dev trap is the only transport in the base env; turning it off leaves no mail provider.
const NO_MAIL = { DEV_EMAIL_TRAP_ENABLED: 'false' };
let env: CloudflareEnv;
let ipCounter = 1;

type Env = Record<string, string>;

async function call(path: string, init: RequestInit & { cookie?: string } = {}, extraEnv: Env = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP KV rate limit is not under test.
    headers.set('CF-Connecting-IP', `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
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
    return { status: response.status, body, setCookie: response.headers.get('set-cookie') };
}

async function register(email: string, extraEnv: Env = {}) {
    const csrf = await call('/api/auth/csrf', {}, extraEnv);
    expect(csrf.status).toBe(200);
    const cookie = (csrf.setCookie ?? '').split(';')[0];
    return call(
        '/api/auth/register',
        {
            method: 'POST',
            cookie,
            body: JSON.stringify({ email, password: PASSWORD, name: 'Tester', csrfToken: csrf.body.csrfToken }),
        },
        extraEnv,
    );
}

/** An unverified account with a password, made through registration. */
async function unverifiedAccount(email: string) {
    const res = await register(email);
    expect(res.status).toBe(200);
    const user = await User.first({ email });
    expect(user?.get('emailVerified') ?? null).toBeNull();
    return email;
}

async function verifiedAccount(email: string) {
    await unverifiedAccount(email);
    await User.update((await User.first({ email }))!.get('id') as string, { emailVerified: Date.now() });
    expect((await User.first({ email }))?.get('emailVerified')).toBeTruthy();
    return email;
}

/** An anonymous mail request (no session; Turnstile keys unset, so no bot check). */
async function ask(path: string, email: string, extraEnv: Env = {}) {
    const res = await call(path, { method: 'POST', body: JSON.stringify({ email }) }, extraEnv);
    return { status: res.status, body: res.body };
}
const resend = (email: string, extraEnv: Env = {}) => ask('/api/auth/verify-email/resend', email, extraEnv);
const resetRequest = (email: string, extraEnv: Env = {}) => ask('/api/auth/password/reset/request', email, extraEnv);

/** How many mails with this subject went to this address so far (registration may have sent one too). */
const mailsTo = (to: string, subject: string) => sentMail.filter((m) => m.to === to && m.subject === subject).length;

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        // A mail transport (the outside world): the dev trap writes to KV.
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
    await unverifiedAccount('first@acme.test');
}, 60_000);

describe('verify-email resend answers alike whether or not the address holds an account', () => {
    it('unknown address, unverified account and verified account get the same status and body (mail provider configured)', async () => {
        const unverified = await unverifiedAccount('resend-unverified@acme.test');
        const verified = await verifiedAccount('resend-verified@acme.test');
        const before = {
            unverified: mailsTo(unverified, 'Verify your email'),
            verified: mailsTo(verified, 'Verify your email'),
        };

        const unknownRes = await resend('resend-nobody@acme.test');
        const unverifiedRes = await resend(unverified);
        const verifiedRes = await resend(verified);

        // The resend itself mailed the unverified account (the route reached its sending branch),
        // and nobody else.
        expect(mailsTo(unverified, 'Verify your email')).toBe(before.unverified + 1);
        expect(mailsTo(verified, 'Verify your email')).toBe(before.verified);
        expect(mailsTo('resend-nobody@acme.test', 'Verify your email')).toBe(0);

        expect(unverifiedRes).toEqual(unknownRes);
        expect(verifiedRes).toEqual(unknownRes);
    });

    it('a repeat inside the cooldown takes the same path for an address that held no account or was verified', async () => {
        // An unknown address asks, then becomes an unverified account inside the minute.
        const unknown = 'resend-cool-nobody@acme.test';
        await resend(unknown);
        await unverifiedAccount(unknown);
        const unknownBefore = mailsTo(unknown, 'Verify your email');
        const unknownRepeat = await resend(unknown);
        expect(mailsTo(unknown, 'Verify your email')).toBe(unknownBefore);

        // A verified account asks, then loses its verification inside the minute.
        const verified = await verifiedAccount('resend-cool-verified@acme.test');
        await resend(verified);
        await User.update((await User.first({ email: verified }))!.get('id') as string, { emailVerified: null });
        const verifiedBefore = mailsTo(verified, 'Verify your email');
        const verifiedRepeat = await resend(verified);
        expect(mailsTo(verified, 'Verify your email')).toBe(verifiedBefore);

        expect(verifiedRepeat).toEqual(unknownRepeat);
        expect(unknownRepeat).toEqual({ status: 200, body: { success: true, sent: true } });
    });

    it('unknown address, unverified and verified accounts all get the same 500 with no mail provider configured', async () => {
        const unverified = await unverifiedAccount('resend-nomail-unverified@acme.test');
        const verified = await verifiedAccount('resend-nomail-verified@acme.test');

        const unknownRes = await resend('resend-nomail-nobody@acme.test', NO_MAIL);
        const unverifiedRes = await resend(unverified, NO_MAIL);
        const verifiedRes = await resend(verified, NO_MAIL);

        expect(unknownRes.status).toBe(500);
        expect(unknownRes.body).toMatchObject({ code: 'CONFIG_ERROR' });
        expect(unverifiedRes).toEqual(unknownRes);
        expect(verifiedRes).toEqual(unknownRes);
    });
});

describe('a password reset request answers alike whether or not the address holds an account', () => {
    it('unknown address and account get the same status and body (mail provider configured)', async () => {
        const account = await verifiedAccount('reset-account@acme.test');
        const before = mailsTo(account, 'Reset your password');

        const unknownRes = await resetRequest('reset-nobody@acme.test');
        const accountRes = await resetRequest(account);

        expect(mailsTo(account, 'Reset your password')).toBe(before + 1);
        expect(mailsTo('reset-nobody@acme.test', 'Reset your password')).toBe(0);
        expect(accountRes).toEqual(unknownRes);
    });

    it('a repeat inside the cooldown takes the same path for an address that held no account', async () => {
        // An unknown address asks, then becomes an account inside the minute.
        const unknown = 'reset-cool-nobody@acme.test';
        await resetRequest(unknown);
        await verifiedAccount(unknown);
        const repeat = await resetRequest(unknown);

        expect(mailsTo(unknown, 'Reset your password')).toBe(0);
        expect(repeat).toEqual({ status: 200, body: { success: true, sent: true } });
    });

    it('unknown address and account get the same 500 with no mail provider configured', async () => {
        const account = await verifiedAccount('reset-nomail-account@acme.test');

        const unknownRes = await resetRequest('reset-nomail-nobody@acme.test', NO_MAIL);
        const accountRes = await resetRequest(account, NO_MAIL);

        expect(unknownRes.status).toBe(500);
        expect(unknownRes.body).toMatchObject({ code: 'CONFIG_ERROR' });
        expect(accountRes).toEqual(unknownRes);
    });
});
