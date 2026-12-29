// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The mail after a password reset names the organization keys made from the account that still work: a reset revokes
// the person's own keys and leaves the organization's. The real Worker over SQLite. This file goes with the keys package
// (ottabase/footprints.json).

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { Authenticator, User } from '@ottabase/ottaorm/models';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

const mailFails = vi.hoisted(() => ({ subject: null as string | null }));
const sentMail = vi.hoisted(() => [] as Array<{ to: unknown; subject: unknown; body: string }>);
vi.mock('@ottabase/email', async (importOriginal) => ({
    ...((await importOriginal()) as object),
    sendTemplatedEmail: vi.fn(
        async (_mailer: unknown, message: { to: unknown; subject: unknown; variables?: { body?: string } }) => {
            if (mailFails.subject === message.subject) throw new Error('mail is away');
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
    return { email, session };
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

async function changePassword(person: Person) {
    const res = await call('/api/auth/password/change', {
        method: 'POST',
        cookie: person.session,
        body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }),
    });
    expect(res.status).toBe(200);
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

/** A POST whose session is checked first, and whose body arrives in full only after `meanwhile` ran. */
async function slowPost(path: string, cookie: string, body: unknown, meanwhile: () => Promise<unknown>) {
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    const stream = new ReadableStream<Uint8Array>(
        {
            // Asked for only when the route reads its body, which is after it asked who is calling
            async pull(controller) {
                await meanwhile();
                controller.enqueue(bytes);
                controller.close();
            },
        },
        { highWaterMark: 0 },
    );
    return call(path, {
        method: 'POST',
        cookie,
        headers: { 'content-type': 'application/json' },
        body: stream,
        duplex: 'half',
    } as RequestInit & { cookie: string });
}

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

/** A POST with a CSRF token, as the pages send it. */
async function post(path: string, cookie: string, body: Record<string, unknown> = {}) {
    const c = await csrf();
    return call(path, {
        method: 'POST',
        cookie: cookie ? `${cookie}; ${c.cookie}` : c.cookie,
        body: JSON.stringify({ ...body, csrfToken: c.token }),
    });
}

const idOf = async (email: string) => String((await User.first({ email }))!.get('id'));
const factorsOf = async (email: string) => (await Authenticator.listForUser(await idOf(email))).map((row) => row.kind);

async function givePasskey(email: string, name: string) {
    await Authenticator.addPasskey({
        userId: await idOf(email),
        name,
        credentialId: `credential-of-${email}`,
        publicKey: '{}',
        algorithm: -7,
        counter: 0,
        transports: [],
    });
}

describe('the mail after a reset, for an account that made organization keys', { timeout: 60_000 }, () => {
    const SUBJECT = 'Your password was reset';
    const noticesTo = (email: string) => sentMail.filter((m) => m.to === email && m.subject === SUBJECT);

    it('names the organization keys made from the account that still work, and no other key', async () => {
        const person = await account('notice-keys@acme.test');
        const make = (body: Record<string, unknown>) =>
            call('/api/keys', { method: 'POST', cookie: person.session, body: JSON.stringify(body) });
        const kept = await make({ name: 'Deploy <b>', scopes: ['read'], scope: 'organization' });
        const revoked = await make({ name: 'Old one', scopes: ['read'], scope: 'organization' });
        const personal = await make({ name: 'Mine', scopes: ['read'] });
        expect([kept.status, revoked.status, personal.status]).toEqual([201, 201, 201]);
        expect(kept.body.data.record).toMatchObject({ userId: null, createdBy: await idOf(person.email) });
        const gone = await call(`/api/keys/${revoked.body.data.record.id}`, {
            method: 'DELETE',
            cookie: person.session,
        });
        expect(gone.status).toBe(200);

        await resetPassword(person.email);
        const [notice] = noticesTo(person.email);
        expect(notice.body).toContain(`<li>Key "Deploy &#60;b&#62;" (${kept.body.data.record.prefix}) of `);
        expect(notice.body).not.toContain('Old one');
        // The person's own keys are revoked by the reset: nothing to tell
        expect(notice.body).not.toContain('Mine');
        expect(notice.body.match(/<li>/g)).toHaveLength(1);
        // The organization's key goes on working, and the person's own does not
        const { apiKeys } = await import('../../../ottabase/packages/apikeys');
        expect((await apiKeys.verify(env, kept.body.data.key)).ok).toBe(true);
        expect((await apiKeys.verify(env, personal.body.data.key)).ok).toBe(false);
    });

    it('names a key that still works when fifty newer ones were made and revoked after it', async () => {
        const person = await account('notice-many-keys@acme.test');
        const make = (name: string) =>
            call('/api/keys', {
                method: 'POST',
                cookie: person.session,
                body: JSON.stringify({ name, scopes: ['read'], scope: 'organization' }),
            });
        expect((await make('The one that stays')).status).toBe(201);
        for (let round = 0; round < 50; round += 1) {
            const made = await make(`Throwaway ${round}`);
            expect(made.status).toBe(201);
            const gone = await call(`/api/keys/${made.body.data.record.id}`, {
                method: 'DELETE',
                cookie: person.session,
            });
            expect(gone.status).toBe(200);
        }
        await resetPassword(person.email);
        const [notice] = noticesTo(person.email);
        expect(notice.body).toContain('<li>Key "The one that stays" (');
        expect(notice.body).not.toContain('Throwaway');
    });
});
