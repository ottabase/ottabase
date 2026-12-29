// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Ending a session (a new password, "sign out my other sessions", ending one from the sessions page) lives in KV, and
// another location can answer from an old copy for about a minute. Each of these also writes a mark to D1, and a request
// that changes something asks it. Here KV answers as a location that has not heard yet, through the real Worker, for
// the two things a session can hand out that outlive it: an API key and a webhook endpoint. This file goes with those
// two packages (ottabase/footprints.json); ended-sessions-change-nothing.test.ts holds what every app has.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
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
const OLD_PASSWORD = 'Str0ng!Passw0rd';
const NEW_PASSWORD = 'An0ther!Passw0rd';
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

/** Session revocation is millisecond-granular: a session made in the same ms as the marker dies. */
const pastTheMarker = () => new Promise((resolve) => setTimeout(resolve, 5));

async function resetPassword(email: string) {
    const before = sentMail.length;
    const asked = await call('/api/auth/password/reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
    });
    expect(asked.status).toBe(200);
    const mail = sentMail.slice(before).find((m) => m.to === email && m.subject === 'Reset your password');
    expect(mail).toBeDefined();
    const link = /href="([^"]+)"/.exec(mail!.body)![1].replace(/&amp;/g, '&');
    const token = new URL(link).searchParams.get('token')!;
    const confirmed = await call('/api/auth/password/reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ email, token, password: NEW_PASSWORD }),
    });
    expect(confirmed.status).toBe(200);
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
    // The first account becomes platform owner (bootstrap): take that seat out of the way.
    await account('first@acme.test');
}, 60_000);

const signedOut = async (session: string) => !(await call('/api/auth/session', { cookie: session })).body?.user?.id;

/** KV as another location sees it for up to a minute: the sign-out of everyone has not arrived. */
async function beforeTheSignOutArrives<T>(work: () => Promise<T>): Promise<T> {
    const real = env.OBCF_KV;
    env.OBCF_KV = new Proxy(real, {
        get(target, property) {
            const value = (target as any)[property];
            if (property !== 'get') return typeof value === 'function' ? value.bind(target) : value;
            return async (name: string, type?: string) => {
                const found = await value.call(target, name, type);
                if (found === null || !/revoked/.test(name)) return found;
                return null;
            };
        },
    });
    try {
        return await work();
    } finally {
        env.OBCF_KV = real;
    }
}

describe('what outlives a session, asked for on one that was ended', { timeout: 60_000 }, () => {
    const hook = { url: 'https://hooks.example/late', events: ['*'] };
    const key = { name: 'agent', scopes: ['agent:read'] };
    const post = (path: string, cookie: string, body: unknown) =>
        call(path, { method: 'POST', cookie, body: JSON.stringify(body) });

    /** POST with the CSRF token the sessions routes ask for. */
    async function postWithCsrf(path: string, session: string, method = 'POST') {
        const { token, cookie } = await csrf();
        return call(path, { method, cookie: `${session}; ${cookie}`, body: JSON.stringify({ csrfToken: token }) });
    }

    async function afterReset(email: string) {
        const person = await account(email);
        await resetPassword(email);
        await pastTheMarker();
        const owner = (await signIn(email, NEW_PASSWORD)).session;
        expect(await signedOut(owner)).toBe(false);
        return { old: person.session, owner };
    }

    /** One person signed in twice. */
    async function twoSessions(email: string) {
        const person = await account(email);
        await pastTheMarker();
        const second = (await signIn(email, OLD_PASSWORD)).session;
        expect(await signedOut(second)).toBe(false);
        await pastTheMarker();
        return { first: person.session, second };
    }

    it('control: a session opened with the new password creates a webhook endpoint and a key', async () => {
        const { owner } = await afterReset('control@acme.test');
        expect((await post('/api/webhooks', owner, hook)).status).toBe(201);
        expect((await post('/api/keys', owner, key)).status).toBe(201);
    });

    it('gets no webhook endpoint and no key after a new password', async () => {
        const { old } = await afterReset('new-password@acme.test');
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(old)).toBe(false);
            expect((await post('/api/webhooks', old, hook)).status).toBe(401);
            expect((await post('/api/keys', old, key)).status).toBe(401);
        });
    });

    it('gets no webhook endpoint and no key after "sign out my other sessions", and the session that asked does', async () => {
        const { first, second } = await twoSessions('others@acme.test');
        expect((await postWithCsrf('/api/users/me/sessions/revoke-others', first)).body).toMatchObject({ revoked: 1 });
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(second)).toBe(false);
            expect((await post('/api/keys', second, key)).status).toBe(401);
            expect((await post('/api/webhooks', second, hook)).status).toBe(401);
            expect((await post('/api/keys', first, key)).status).toBe(201);
        });
    });
});
