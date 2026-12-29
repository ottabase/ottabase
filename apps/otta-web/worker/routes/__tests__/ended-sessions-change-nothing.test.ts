// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// Ending a session (a new password, "sign out my other sessions", ending one from the sessions page) lives in KV, and
// another location can answer from an old copy for about a minute. Each of these also writes a mark to D1, and a request
// that changes something asks it. Here KV answers as a location that has not heard yet, through the real Worker.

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

describe('a session that was ended, at a location that has not heard yet', { timeout: 60_000 }, () => {
    /** Something every signed-in person may change: their own name. The status of the answer. */
    const rename = async (session: string) =>
        (await call('/api/users/me', { method: 'PATCH', cookie: session, body: JSON.stringify({ name: 'Renamed' }) }))
            .status;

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

    it('control: a session opened with the new password changes things and signs out the others', async () => {
        const { owner } = await afterReset('control@acme.test');
        expect(await rename(owner)).toBe(200);
        expect((await postWithCsrf('/api/users/me/sessions/revoke-others', owner)).status).toBe(200);
    });

    it('changes nothing after a new password, and cannot sign out the session opened with it', async () => {
        const { old, owner } = await afterReset('new-password@acme.test');
        await beforeTheSignOutArrives(async () => {
            // It still reads here
            expect(await signedOut(old)).toBe(false);
            expect(await rename(old)).toBe(401);
            expect((await postWithCsrf('/api/users/me/sessions/revoke-others', old)).status).toBe(401);
        });
        expect(await signedOut(owner)).toBe(false);
    });

    it('changes nothing after "sign out my other sessions", and the session that asked does', async () => {
        const { first, second } = await twoSessions('others@acme.test');
        expect((await postWithCsrf('/api/users/me/sessions/revoke-others', first)).body).toMatchObject({ revoked: 1 });
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(second)).toBe(false);
            expect(await rename(second)).toBe(401);
            expect(await rename(first)).toBe(200);
        });
    });

    it('changes nothing after it was ended from the sessions page, and the other session does', async () => {
        const { first, second } = await twoSessions('one@acme.test');
        const listed = await call('/api/users/me/sessions', { cookie: first });
        const other = (listed.body.sessions as Array<{ id: string; current: boolean }>).find((s) => !s.current)!;
        expect((await postWithCsrf(`/api/users/me/sessions/${other.id}`, first, 'DELETE')).status).toBe(200);
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(second)).toBe(false);
            expect(await rename(second)).toBe(401);
            expect(await rename(first)).toBe(200);
        });
    });

    /**
     * A request whose body is sent when `finish` is called: the headers, cookie included, arrive at once. With
     * `spacesFirst`, that many bytes of blank space go ahead of it straight away, which JSON allows.
     */
    function held(session: string, body: unknown, spacesFirst = 0) {
        let finish = () => undefined as void;
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                for (let left = spacesFirst; left > 0; left -= 65_536) {
                    controller.enqueue(new Uint8Array(Math.min(left, 65_536)).fill(32));
                }
                finish = () => {
                    controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
                    controller.close();
                };
            },
        });
        const ctx = {
            waitUntil: () => undefined,
            passThroughOnException: () => undefined,
        } as unknown as ExecutionContext;
        const answer = workerHandler.fetch!(
            new Request(`${ORIGIN}/api/users/me`, {
                method: 'PATCH',
                // Not JSON by its label: nothing reads the body ahead of the handler on that account
                headers: {
                    cookie: session,
                    origin: ORIGIN,
                    'content-type': 'text/plain',
                    'CF-Connecting-IP': '10.9.9.9',
                },
                body: stream,
                duplex: 'half',
            } as RequestInit),
            env,
            ctx,
        );
        return { finish, answer };
    }
    const aWhile = () => new Promise((resolve) => setTimeout(resolve, 30));

    it('control: a request whose body comes late is answered as usual', async () => {
        const person = await account('late@acme.test');
        const { finish, answer } = held(person.session, { name: 'Late' });
        await aWhile();
        finish();
        expect((await answer).status).toBe(200);
        expect((await call('/api/auth/session', { cookie: person.session })).body.user.name).toBe('Late');
    });

    it('changes nothing with a request that was begun before a new password and finished after it', async () => {
        const person = await account('held@acme.test');
        const { finish, answer } = held(person.session, { name: 'Held' });
        await aWhile();
        await resetPassword(person.email);
        finish();
        expect((await answer).status).toBe(401);
        const owner = (await signIn(person.email, NEW_PASSWORD)).session;
        expect((await call('/api/auth/session', { cookie: owner })).body.user.name).toBe('Tester');
    });

    // Past this size the request is not kept whole before it is answered
    const LARGE = 9 * 1024 * 1024;

    it('control: a large request whose end comes late is answered as usual', async () => {
        const person = await account('large@acme.test');
        const { finish, answer } = held(person.session, { name: 'Large' }, LARGE);
        await aWhile();
        finish();
        expect((await answer).status).toBe(200);
        expect((await call('/api/auth/session', { cookie: person.session })).body.user.name).toBe('Large');
    });

    it('changes nothing with a large request that was begun before a new password and finished after it', async () => {
        const person = await account('large-held@acme.test');
        const { finish, answer } = held(person.session, { name: 'Held' }, LARGE);
        await aWhile();
        await resetPassword(person.email);
        finish();
        expect((await answer).status).not.toBe(200);
        const owner = (await signIn(person.email, NEW_PASSWORD)).session;
        expect((await call('/api/auth/session', { cookie: owner })).body.user.name).toBe('Tester');
    });

    it('changes nothing on a copy of the cookie after its own sign-out', async () => {
        const { first, second } = await twoSessions('sign-out@acme.test');
        expect((await postWithCsrf('/api/auth/signout', second)).status).toBe(200);
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(second)).toBe(false);
            expect(await rename(second)).toBe(401);
            expect(await rename(first)).toBe(200);
        });
    });
});
