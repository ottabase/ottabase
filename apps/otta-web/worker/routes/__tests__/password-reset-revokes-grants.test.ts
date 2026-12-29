// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// A password reset is the owner taking the account back from whoever had the password. Signing
// out every session is not enough when that person also connected an app ("Connect",
// @ottabase/oauth-server: a one-hour access token, a 30-day rotating refresh token, an
// unexchanged code) or minted a personal API key (@ottabase/apikeys): those outlive the reset.
//
// So:
//   - reset (`/api/auth/password/reset/confirm`, with the mailed token): the person's OAuth access
//     and refresh tokens stop working for every client, their unexchanged codes no longer
//     exchange, and their personal API keys are refused.
//   - change (`/api/auth/password/change`, signed in): OAuth tokens and codes as above, API keys
//     keep working.
//   - another person's grants and keys, and an organization's own keys, are untouched by either.
//
// The real Worker fetch handler, the real routes (auth, /api/keys, /api/oauth/*, /api/mcp) and
// @ottabase/auth over SQLite with a memory KV. The only stand-in is mail (the outside world): it
// is recorded so the reset link can be read from it.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { pkceS256 } from '@ottabase/oauth-server';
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
const RESOURCE = `${ORIGIN}/api/mcp`;
const REDIRECT = 'https://client.example/callback';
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

/** A personal agent key minted through the key route, as the Agent access card does. */
async function mintKey(person: Person) {
    const res = await call('/api/keys', {
        method: 'POST',
        cookie: person.session,
        body: JSON.stringify({ name: 'agent', scopes: ['agent:read'] }),
    });
    expect(res.status).toBe(201);
    expect(res.body.data.record.userId).not.toBeNull();
    return res.body.data.key as string;
}

const verifier = () => 'v'.repeat(20) + Math.random().toString(36).slice(2).padEnd(30, 'x');

async function registerClient(name: string) {
    const res = await call('/api/oauth/register', {
        method: 'POST',
        body: JSON.stringify({ client_name: name, redirect_uris: [REDIRECT] }),
    });
    expect(res.status).toBe(201);
    return res.body.client_id as string;
}

/** Consent on the app's own page (session + CSRF); the code from the redirect, not yet exchanged. */
async function consent(person: Person, clientId: string) {
    const code_verifier = verifier();
    const { token, cookie } = await csrf();
    const res = await call('/api/oauth/authorize', {
        method: 'POST',
        cookie: `${person.session}; ${cookie}`,
        body: JSON.stringify({
            response_type: 'code',
            client_id: clientId,
            redirect_uri: REDIRECT,
            code_challenge: await pkceS256(code_verifier),
            code_challenge_method: 'S256',
            state: 'st',
            resource: RESOURCE,
            organizationId: person.organizationId,
            approve: true,
            grantedScopes: ['read'],
            csrf: token,
        }),
    });
    expect(res.status).toBe(200);
    const code = new URL(res.body.data.redirectTo).searchParams.get('code');
    expect(code).toBeTruthy();
    return { client_id: clientId, code: code!, redirect_uri: REDIRECT, code_verifier };
}

const tokenEndpoint = (fields: Record<string, string>) =>
    call('/api/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ resource: RESOURCE, ...fields }).toString(),
    });

const exchange = (held: Awaited<ReturnType<typeof consent>>) =>
    tokenEndpoint({ grant_type: 'authorization_code', ...held });

const refresh = (clientId: string, refresh_token: string) =>
    tokenEndpoint({ grant_type: 'refresh_token', client_id: clientId, refresh_token });

/** A connected app: a token pair, and a second consent's code kept for later. */
async function connectApp(person: Person, name: string, existingClientId?: string) {
    const clientId = existingClientId ?? (await registerClient(name));
    const issued = await exchange(await consent(person, clientId));
    expect(issued.status).toBe(200);
    const held = await consent(person, clientId);
    return {
        clientId,
        access: issued.body.access_token as string,
        refreshToken: issued.body.refresh_token as string,
        held,
    };
}

/** What the agent endpoint answers a bearer: 200 serves, 401 refuses. */
const mcp = async (bearer: string) =>
    (
        await call('/api/mcp', {
            method: 'POST',
            headers: {
                authorization: `Bearer ${bearer}`,
                'content-type': 'application/json',
                accept: 'application/json, text/event-stream',
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        })
    ).status;

/** Everything one person handed out while they (or someone with their password) were signed in. */
async function grants(person: Person, clients?: { a: string; b: string }) {
    const appA = await connectApp(person, 'App A', clients?.a);
    const appB = await connectApp(person, 'App B', clients?.b);
    const key = await mintKey(person);
    return { appA, appB, key };
}

/** The same two apps, connected by someone else too: revoking goes by person, not by client. */
const sameClients = (g: { appA: { clientId: string }; appB: { clientId: string } }) => ({
    a: g.appA.clientId,
    b: g.appB.clientId,
});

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

type Grants = Awaited<ReturnType<typeof grants>>;

/** Each credential, tried where it is used. Codes and refreshes are spent, so call once per grant set. */
async function probe(g: Grants) {
    return {
        accessA: await mcp(g.appA.access),
        accessB: await mcp(g.appB.access),
        key: await mcp(g.key),
        refreshA: (await refresh(g.appA.clientId, g.appA.refreshToken)).status,
        refreshB: (await refresh(g.appB.clientId, g.appB.refreshToken)).status,
        codeA: (await exchange(g.appA.held)).status,
        codeB: (await exchange(g.appB.held)).status,
    };
}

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

const ALL_WORK = { accessA: 200, accessB: 200, key: 200, refreshA: 200, refreshB: 200, codeA: 200, codeB: 200 };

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

describe('grants a password holder handed out, across a password reset or change', { timeout: 60_000 }, () => {
    it('control: with no reset, every token, refresh, held code and key works', async () => {
        const person = await account('control@acme.test');
        expect(await probe(await grants(person))).toEqual(ALL_WORK);
    });

    it('reset: refuses the OAuth access and refresh tokens of every client, the held codes and the personal key', async () => {
        const person = await account('reset@acme.test');
        const g = await grants(person);
        // Someone else connected the same two apps.
        const bystander = await grants(await account('reset-bystander@acme.test'), sameClients(g));

        await resetPassword(person.email);

        // The old session is signed out.
        expect(await signedOut(person.session)).toBe(true);
        const [mine, theirs] = [await probe(g), await probe(bystander)];
        // Control: the other person's grants on the same apps, and their key, still work.
        expect(theirs).toEqual(ALL_WORK);
        expect(mine).toEqual({
            accessA: 401,
            accessB: 401,
            key: 401,
            refreshA: 400,
            refreshB: 400,
            codeA: 400,
            codeB: 400,
        });
    });

    it('change: refuses the OAuth tokens and held codes, and the personal key keeps working', async () => {
        const person = await account('change@acme.test');
        const g = await grants(person);
        const bystander = await grants(await account('change-bystander@acme.test'), sameClients(g));

        await changePassword(person);

        const [mine, theirs] = [await probe(g), await probe(bystander)];
        expect(theirs).toEqual(ALL_WORK);
        expect(mine).toEqual({
            accessA: 401,
            accessB: 401,
            key: 200,
            refreshA: 400,
            refreshB: 400,
            codeA: 400,
            codeB: 400,
        });
    });

    it('control: after a reset the owner signs in with the new password, connects an app and mints a key that work', async () => {
        const person = await account('after-reset@acme.test');
        await resetPassword(person.email);
        await pastTheMarker();
        const fresh = await signIn(person.email, NEW_PASSWORD);
        expect(fresh.status).toBe(200);
        const again = { ...person, session: fresh.session };
        expect(await probe(await grants(again))).toEqual(ALL_WORK);
    });

    it('control: after a change the owner, on the reissued session, connects an app and mints a key that work', async () => {
        const person = await account('after-change@acme.test');
        const res = await call('/api/auth/password/change', {
            method: 'POST',
            cookie: person.session,
            body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }),
        });
        expect(res.status).toBe(200);
        const again = { ...person, session: sessionCookieOf(res.setCookies) };
        expect(await probe(await grants(again))).toEqual(ALL_WORK);
    });
});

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
    let hidden = 0;
    env.OBCF_KV = new Proxy(real, {
        get(target, property) {
            const value = (target as any)[property];
            if (property !== 'get') return typeof value === 'function' ? value.bind(target) : value;
            return async (name: string, type?: string) => {
                const found = await value.call(target, name, type);
                if (found === null || !/revoked/.test(name)) return found;
                hidden += 1;
                return null;
            };
        },
    });
    try {
        return await work();
    } finally {
        env.OBCF_KV = real;
        expect(hidden).toBeGreaterThan(0);
    }
}

describe('access asked for on an old session while the password changes', { timeout: 60_000 }, () => {
    const newKey = { name: 'late', scopes: ['agent:read'] };
    async function newConsent(person: Person, clientId: string) {
        const { token, cookie } = await csrf();
        return {
            cookie: `${person.session}; ${cookie}`,
            body: {
                response_type: 'code',
                client_id: clientId,
                redirect_uri: REDIRECT,
                code_challenge: await pkceS256(verifier()),
                code_challenge_method: 'S256',
                resource: RESOURCE,
                organizationId: person.organizationId,
                approve: true,
                grantedScopes: ['read'],
                csrf: token,
            },
        };
    }

    for (const how of ['reset', 'change'] as const) {
        const newPassword = (person: Person) =>
            how === 'reset' ? resetPassword(person.email) : changePassword(person);

        it(`${how}: a request that was already under way gets no key and no code`, async () => {
            const person = await account(`under-way-${how}@acme.test`);
            const key = await slowPost('/api/keys', person.session, newKey, () => newPassword(person));
            expect(key.status).toBe(401);
            expect(key.body?.data).toBeUndefined();

            const other = await account(`under-way-app-${how}@acme.test`);
            const { cookie, body } = await newConsent(other, await registerClient('Late app'));
            const consented = await slowPost('/api/oauth/authorize', cookie, body, () => newPassword(other));
            expect(consented.status).toBe(401);
            expect(JSON.stringify(consented.body)).not.toContain('code=');
        });

        it(`${how}: a session whose sign-out has not arrived yet gets no key and no code`, async () => {
            const person = await account(`gap-${how}@acme.test`);
            const clientId = await registerClient('Gap app');
            const { cookie, body } = await newConsent(person, clientId);
            await newPassword(person);
            await beforeTheSignOutArrives(async () => {
                // The old session is still taken for a live one here
                expect(await signedOut(person.session)).toBe(false);
                const init = { method: 'POST', cookie: person.session, body: JSON.stringify(newKey) };
                expect((await call('/api/keys', init)).status).toBe(401);
                const asked = { method: 'POST', cookie, body: JSON.stringify(body) };
                expect((await call('/api/oauth/authorize', asked)).status).toBe(401);
            });
        });
    }

    it('reset: a key asked for right after the keys were revoked is refused too', async () => {
        const { apiKeys } = await import('../../../ottabase/packages/apikeys');
        const person = await account('just-after@acme.test');
        const revoke = apiKeys.revokeAllForUser.bind(apiKeys);
        let asked: number | undefined;
        const spy = vi.spyOn(apiKeys, 'revokeAllForUser').mockImplementationOnce(async (...args) => {
            const revoked = await revoke(...args);
            const init = { method: 'POST', cookie: person.session, body: JSON.stringify(newKey) };
            asked = await beforeTheSignOutArrives(async () => (await call('/api/keys', init)).status);
            return revoked;
        });
        await resetPassword(person.email);
        spy.mockRestore();
        expect(asked).toBe(401);
    });

    // The old password must not come back after a reset, by a request that read the account before it
    for (const [what, start] of [
        [
            'a password change',
            (person: Person) =>
                call('/api/auth/password/change', {
                    method: 'POST',
                    cookie: person.session,
                    body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: 'Th1rd!Passw0rd' }),
                }),
        ],
        [
            'a referral name',
            (person: Person) =>
                call('/api/referrals/username', {
                    method: 'PUT',
                    cookie: person.session,
                    body: JSON.stringify({ referralUsername: 'latename' }),
                }),
        ],
        ['a first look at the referrals', (person: Person) => call('/api/referrals/user', { cookie: person.session })],
    ] as const) {
        it(`reset: ${what} under way does not undo it`, async () => {
            const { User } = await import('@ottabase/ottaorm/models');
            const person = await account(`undo-${what.replaceAll(' ', '-')}@acme.test`);
            // The reset runs right before the late request writes to the account
            const spies = (['update', 'updateConstrained'] as const).map((method) => {
                const write = (User as any)[method].bind(User);
                return vi.spyOn(User as any, method).mockImplementationOnce(async (...args: unknown[]) => {
                    spies.forEach((spy) => spy.mockRestore());
                    await resetPassword(person.email);
                    return write(...args);
                });
            });
            const late = await start(person);
            spies.forEach((spy) => spy.mockRestore());
            if (what === 'a password change') {
                expect(late.status).toBe(409);
                expect(sessionCookieOf(late.setCookies)).toBe('');
            } else {
                expect(late.status).toBe(200);
            }
            await pastTheMarker();
            expect((await signIn(person.email, NEW_PASSWORD)).status).toBe(200);
            expect((await signIn(person.email, OLD_PASSWORD)).status).toBe(401);
        });
    }

    it('reset: a password change that wrote just before it hands out no session', async () => {
        const person = await account('just-before@acme.test');
        const { oauthServer } = await import('../../../ottabase/packages/oauth-server');
        const revoke = oauthServer.revokeAllForUser.bind(oauthServer);
        const spy = vi.spyOn(oauthServer, 'revokeAllForUser').mockImplementationOnce(async (...args) => {
            await resetPassword(person.email);
            return revoke(...args);
        });
        const late = await call('/api/auth/password/change', {
            method: 'POST',
            cookie: person.session,
            body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: 'Th1rd!Passw0rd' }),
        });
        spy.mockRestore();
        expect(late.status).toBe(409);
        expect(sessionCookieOf(late.setCookies)).toBe('');
        await pastTheMarker();
        expect((await signIn(person.email, NEW_PASSWORD)).status).toBe(200);
    });

    it('gives nothing when the database cannot say whether the session is too old', async () => {
        const { VerificationToken } = await import('@ottabase/ottaorm/models');
        const person = await account('unsure@acme.test');
        const { cookie, body } = await newConsent(person, await registerClient('Unsure app'));
        const where = VerificationToken.where.bind(VerificationToken);
        const away = vi.spyOn(VerificationToken, 'where').mockImplementation((async (filter: any, ...rest: []) => {
            if (JSON.stringify(filter?.identifier ?? '').includes('access-ended:')) throw new Error('D1 is away');
            return where(filter, ...rest);
        }) as never);
        try {
            const init = { method: 'POST', cookie: person.session, body: JSON.stringify(newKey) };
            const key = await call('/api/keys', init);
            const consented = await call('/api/oauth/authorize', {
                method: 'POST',
                cookie,
                body: JSON.stringify(body),
            });
            expect(away).toHaveBeenCalled();
            // The session itself cannot be judged: try again, without being signed out
            expect([key.status, consented.status]).toEqual([503, 503]);
        } finally {
            away.mockRestore();
        }
    });
});

describe('when the grants cannot be ended', { timeout: 60_000 }, () => {
    /** Ask for a reset and use its link; the answer, whatever it is. */
    async function tryReset(email: string, password: string) {
        const before = sentMail.length;
        await call('/api/auth/password/reset/request', { method: 'POST', body: JSON.stringify({ email }) });
        const link = /href="([^"]+)"/.exec(sentMail[before].body)![1].replace(/&amp;/g, '&');
        const token = new URL(link).searchParams.get('token')!;
        return call('/api/auth/password/reset/confirm', {
            method: 'POST',
            body: JSON.stringify({ email, token, password }),
        });
    }

    it.each(['connected apps', 'API keys', 'sessions'] as const)(
        'reset: says that the %s are still open, ends the rest, and the new password works at once',
        async (what) => {
            const { apiKeys } = await import('../../../ottabase/packages/apikeys');
            const { oauthServer } = await import('../../../ottabase/packages/oauth-server');
            const person = await account(`stuck-${what.replace(' ', '-').toLowerCase()}@acme.test`);
            const g = await grants(person);
            for (let guess = 0; guess < 12; guess += 1) await signIn(person.email, 'Wr0ng!Passw0rd');
            expect((await signIn(person.email, OLD_PASSWORD)).status).toBe(429);

            const away = new Error('the store is away');
            const spies = {
                'connected apps': () => vi.spyOn(oauthServer, 'revokeAllForUser').mockRejectedValueOnce(away),
                'API keys': () => vi.spyOn(apiKeys, 'revokeAllForUser').mockRejectedValueOnce(away),
                sessions: () => {
                    const put = env.OBCF_KV!.put.bind(env.OBCF_KV);
                    return vi.spyOn(env.OBCF_KV!, 'put').mockImplementation((async (name: string, ...rest: [any]) => {
                        if (/revoked/.test(name)) throw away;
                        return put(name, ...rest);
                    }) as never);
                },
            };
            const spy = spies[what]();
            const res = await tryReset(person.email, NEW_PASSWORD);
            spy.mockRestore();
            expect(res.status).toBe(500);
            expect(res.body.code).toBe('REVOCATION_FAILED');
            const said = {
                'connected apps': 'connected apps could not be disconnected',
                'API keys': 'your API keys could not be revoked',
                sessions: 'devices that were already signed in could not be signed out',
            };
            for (const [name, message] of Object.entries(said)) {
                expect(res.body.error.includes(message)).toBe(name === what);
            }
            expect(await mcp(g.appA.access)).toBe(what === 'connected apps' ? 200 : 401);
            expect(await mcp(g.key)).toBe(what === 'API keys' ? 200 : 401);
            expect(await signedOut(person.session)).toBe(what !== 'sessions');
            expect((await signIn(person.email, NEW_PASSWORD)).status).toBe(200);
        },
    );

    it('change: says so, ends the rest, and leaves this device signed in to try again', async () => {
        const { oauthServer } = await import('../../../ottabase/packages/oauth-server');
        const person = await account('stuck@acme.test');
        const apps = vi.spyOn(oauthServer, 'revokeAllForUser').mockRejectedValueOnce(new Error('D1 is away'));

        const res = await call('/api/auth/password/change', {
            method: 'POST',
            cookie: person.session,
            body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }),
        });
        expect(res.status).toBe(500);
        expect(res.body).toMatchObject({ code: 'REVOCATION_FAILED' });
        expect(res.body.error).toContain('connected apps could not be disconnected');
        expect(await signedOut(person.session)).toBe(true);

        apps.mockRestore();
        const again = sessionCookieOf(res.setCookies);
        expect(await signedOut(again)).toBe(false);
        expect(await mintKey({ ...person, session: again })).toMatch(/^ok_live_/);
    });

    it("a reset leaves an organization's own key alone", async () => {
        const { apiKeys } = await import('../../../ottabase/packages/apikeys');
        const { getOttabaseConfig } = await import('../../../ottabase/config.loader');
        const person = await account('orgkey@acme.test');
        const { appId } = getOttabaseConfig(env);
        const { key } = await apiKeys.issue(
            env,
            { appId, organizationId: person.organizationId, userId: null },
            { name: 'shared', scopes: ['read'] },
        );
        await resetPassword(person.email);
        expect((await apiKeys.verify(env, key)).ok).toBe(true);
        expect(await apiKeys.revokeAllForUser(env, { appId, userId: '' })).toBe(0);
        expect((await apiKeys.verify(env, key)).ok).toBe(true);
    });
});
