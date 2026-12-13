// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// `features.authBehavior.requireEmailVerified` / `disableCredentials` set in the app's config FILE,
// with no AUTH_* env var: registration and password sign-in through the Worker's own fetch
// handler, the real routes, the real @ottabase/auth handler and getAuthOptions, over SQLite.
//
// The only stand-in is the configuration INPUT: the app's `ottabase.config` module returns the
// shipped config with the two flags read from a switch, exactly what an app editing the file gets.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getOttabaseConfig } from '../../../ottabase/config.loader';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

const flags = vi.hoisted(() => ({ requireEmailVerified: false, disableCredentials: false }));

vi.mock('../../../ottabase/ottabase.config', async (importOriginal) => {
    const real = ((await importOriginal()) as { default: any }).default;
    const authBehavior = { ...real.features.authBehavior };
    Object.defineProperty(authBehavior, 'requireEmailVerified', {
        enumerable: true,
        get: () => flags.requireEmailVerified,
    });
    Object.defineProperty(authBehavior, 'disableCredentials', {
        enumerable: true,
        get: () => flags.disableCredentials,
    });
    return { default: { ...real, features: { ...real.features, authBehavior } } };
});

// Mail is the outside world: the verification message is recorded, not rendered and sent (the
// 'minimalist' template lookup fails under vitest here).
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
let env: CloudflareEnv;
let ipCounter = 1;

type Env = Record<string, string>;

async function call(path: string, init: RequestInit & { cookie?: string } = {}, extraEnv: Env = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP KV rate limit (10/min) is not under test.
    headers.set('CF-Connecting-IP', `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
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

async function csrf(extraEnv: Env = {}) {
    const res = await call('/api/auth/csrf', {}, extraEnv);
    expect(res.status).toBe(200);
    return { token: res.body.csrfToken as string, cookie: (res.setCookie ?? '').split(';')[0] };
}

async function register(email: string, extraEnv: Env = {}) {
    const { token, cookie } = await csrf(extraEnv);
    return call(
        '/api/auth/register',
        {
            method: 'POST',
            cookie,
            body: JSON.stringify({ email, password: PASSWORD, name: 'Tester', csrfToken: token }),
        },
        extraEnv,
    );
}

async function signIn(email: string, extraEnv: Env = {}) {
    const { token, cookie } = await csrf(extraEnv);
    return call(
        '/api/auth/callback/credentials',
        { method: 'POST', cookie, body: JSON.stringify({ email, password: PASSWORD, csrfToken: token }) },
        extraEnv,
    );
}

/** An account with a password, made through registration with both flags off (unverified). */
async function account(email: string) {
    const saved = { ...flags };
    flags.requireEmailVerified = false;
    flags.disableCredentials = false;
    const res = await register(email);
    Object.assign(flags, saved);
    expect(res.status).toBe(200);
    return email;
}

const verifiedAt = async (email: string) => {
    const user = await User.first({ email });
    return user ? (user.get('emailVerified') ?? null) : 'missing';
};

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        // A mail transport (the outside world) for verification mail: the dev trap writes to KV.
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
    flags.requireEmailVerified = false;
    flags.disableCredentials = false;
});

describe('disableCredentials: true in ottabase.config.ts, AUTH_DISABLE_CREDENTIALS unset', () => {
    it('refuses registration with a password', async () => {
        flags.disableCredentials = true;
        const res = await register('dc-register@acme.test');
        expect(res.status).toBe(403);
        expect(res.body?.code).toBe('CREDENTIALS_DISABLED');
        expect(await verifiedAt('dc-register@acme.test')).toBe('missing');
    });

    it('refuses a password sign-in', async () => {
        const email = await account('dc-signin@acme.test');
        flags.disableCredentials = true;
        const res = await signIn(email);
        expect(res.status).toBe(403);
        expect(res.body?.code).toBe('CREDENTIALS_DISABLED');
        expect(res.setCookie ?? '').not.toMatch(/session-token=/);
    });

    it('tells the login page to hide the password form', async () => {
        expect((await call('/api/auth/config')).body?.showCredentials).toBe(true);
        flags.disableCredentials = true;
        expect((await call('/api/auth/config')).body?.showCredentials).toBe(false);
    });
});

describe('requireEmailVerified: true in ottabase.config.ts, AUTH_REQUIRE_EMAIL_VERIFIED unset', () => {
    it('refuses a password sign-in for an unverified account', async () => {
        const email = await account('rv-signin@acme.test');
        flags.requireEmailVerified = true;
        const res = await signIn(email);
        expect(res.status).toBe(401);
        expect(res.body?.code).toBe('EMAIL_UNVERIFIED');
        expect(res.setCookie ?? '').not.toMatch(/session-token=/);
    });

    it('registers without a session and asks for verification (as the env var does)', async () => {
        flags.requireEmailVerified = true;
        const res = await register('rv-register@acme.test');
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ session: null, requiresEmailVerification: true, verificationSent: true });
        expect(res.setCookie).toBeNull();
        expect(await verifiedAt('rv-register@acme.test')).toBeNull();
    });
});

describe('what stays as it was', () => {
    it('the seam reaches the resolved config: getOttabaseConfig(env) carries the file flags', () => {
        flags.requireEmailVerified = true;
        flags.disableCredentials = true;
        const resolved = getOttabaseConfig(env).features.authBehavior;
        expect(resolved).toMatchObject({ requireEmailVerified: true, disableCredentials: true });
    });

    it('both flags false: register signs in, and a password sign-in works', async () => {
        const reg = await register('ok@acme.test');
        expect(reg.status).toBe(200);
        expect(reg.setCookie ?? '').toMatch(/session-token=/);
        const res = await signIn('ok@acme.test');
        expect(res.status).toBe(200);
        expect(res.setCookie ?? '').toMatch(/session-token=/);
    });

    it('AUTH_DISABLE_CREDENTIALS=true is enforced (file false)', async () => {
        const email = await account('env-dc@acme.test');
        const reg = await register('env-dc-new@acme.test', { AUTH_DISABLE_CREDENTIALS: 'true' });
        expect(reg.status).toBe(403);
        expect(reg.body?.code).toBe('CREDENTIALS_DISABLED');
        const res = await signIn(email, { AUTH_DISABLE_CREDENTIALS: 'true' });
        expect(res.status).toBe(403);
        expect(res.body?.code).toBe('CREDENTIALS_DISABLED');
    });

    // The login page reads "yes" as disabled too: what hides the form also refuses the password.
    it('AUTH_DISABLE_CREDENTIALS=yes, which hides the password form, refuses a password as well', async () => {
        const email = await account('env-dc-yes@acme.test');
        const reg = await register('env-dc-yes-new@acme.test', { AUTH_DISABLE_CREDENTIALS: 'yes' });
        expect(reg.status).toBe(403);
        expect(reg.body?.code).toBe('CREDENTIALS_DISABLED');
        const res = await signIn(email, { AUTH_DISABLE_CREDENTIALS: 'yes' });
        expect(res.status).toBe(403);
        expect(res.body?.code).toBe('CREDENTIALS_DISABLED');
    });

    it('AUTH_REQUIRE_EMAIL_VERIFIED=true is enforced (file false)', async () => {
        const email = await account('env-rv@acme.test');
        const res = await signIn(email, { AUTH_REQUIRE_EMAIL_VERIFIED: 'true' });
        expect(res.status).toBe(401);
        expect(res.body?.code).toBe('EMAIL_UNVERIFIED');
        const reg = await register('env-rv-new@acme.test', { AUTH_REQUIRE_EMAIL_VERIFIED: 'true' });
        expect(reg.status).toBe(200);
        expect(reg.body).toMatchObject({ session: null, requiresEmailVerification: true, verificationSent: true });
        expect(reg.setCookie).toBeNull();
        expect(sentMail.some((m) => m.to === 'env-rv-new@acme.test')).toBe(true);
    });

    it('a verified account signs in with requireEmailVerified: true in the file', async () => {
        const email = await account('verified@acme.test');
        await User.update((await User.first({ email }))!.get('id') as string, { emailVerified: Date.now() } as never);
        expect(await verifiedAt(email)).toBeTruthy();
        // Under enforcement that works today (the env var), a verified account passes.
        const viaEnv = await signIn(email, { AUTH_REQUIRE_EMAIL_VERIFIED: 'true' });
        expect(viaEnv.status).toBe(200);
        flags.requireEmailVerified = true;
        const res = await signIn(email);
        expect(res.status).toBe(200);
        expect(res.setCookie ?? '').toMatch(/session-token=/);
    });

    it('documented precedence (ENV >> config): env "false" overrides a file true', async () => {
        const email = await account('env-false@acme.test');
        flags.requireEmailVerified = true;
        flags.disableCredentials = true;
        const off = { AUTH_REQUIRE_EMAIL_VERIFIED: 'false', AUTH_DISABLE_CREDENTIALS: 'false' };
        const res = await signIn(email, off);
        expect(res.status).toBe(200);
        const reg = await register('env-false-new@acme.test', off);
        expect(reg.status).toBe(200);
        expect(reg.setCookie ?? '').toMatch(/session-token=/);
    });
});
