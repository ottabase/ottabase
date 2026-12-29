// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// What a new password does to the ways of signing in: nothing is added or finished on a session from before it, and the
// owner is mailed what still works: those factors and the people the account invited lately (the organization keys made
// from it are in password-reset-mail-organization-keys.test.ts, which goes with the keys package). The Worker's own fetch handler over SQLite, with a KV that can lag behind. The passkey
// and code checks themselves are in packages/auth (factors-after-new-password.test.ts); here a factor is a row.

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

describe('sign-in factors around a new password', { timeout: 60_000 }, () => {
    for (const how of ['reset', 'change'] as const) {
        it(`${how}: a request held open across it changes no factor`, async () => {
            const person = await account(`held-${how}@acme.test`);
            const c = await csrf();
            const late = await slowPost(
                '/api/auth/factors/totp',
                `${person.session}; ${c.cookie}`,
                { csrfToken: c.token },
                () => (how === 'reset' ? resetPassword(person.email) : changePassword(person)),
            );
            // The whole request is waited for before anybody asks who sends it: by then its session is over
            expect([late.status, late.body.code]).toEqual([401, 'UNAUTHORIZED']);
            expect(await factorsOf(person.email)).toEqual([]);
        });
    }

    it('reset: an old session changes no factor before the sign-out arrives', async () => {
        const person = await account('gap@acme.test');
        // Control: until the reset this session may
        expect((await post('/api/auth/factors/passkeys/options', person.session)).status).toBe(200);
        await resetPassword(person.email);
        await beforeTheSignOutArrives(async () => {
            expect(await signedOut(person.session)).toBe(false);
            // A request that changes something finds no session on this cookie
            expect((await post('/api/auth/factors/totp', person.session)).status).toBe(401);
        });
        expect(await factorsOf(person.email)).toEqual([]);
        expect((await signIn(person.email, NEW_PASSWORD)).session).not.toBe('');
    });

    it('reset: a sign-in waiting for its second factor is over before the sign-out arrives', async () => {
        const { email } = await account('pending@acme.test');
        await givePasskey(email, 'Laptop');
        const first = await post('/api/auth/callback/credentials', '', { email, password: OLD_PASSWORD });
        const cookie = (first.setCookies.find((x) => x.includes('second-factor')) ?? '').split(';')[0];
        const waiting = async () => (await call('/api/auth/two-factor/challenge', { cookie })).body.pending;
        expect(await waiting()).toBe(true);
        await pastTheMarker();
        await resetPassword(email);
        expect(await beforeTheSignOutArrives(waiting)).toBe(false);
    });
});

describe('the mail after a reset', { timeout: 60_000 }, () => {
    const SUBJECT = 'Your password was reset';
    const noticesTo = (email: string) => sentMail.filter((m) => m.to === email && m.subject === SUBJECT);

    it('names the factors that stay to the owner, as text', async () => {
        const { email } = await account('notice@acme.test');
        await givePasskey(email, '<a href="https://x.test">Laptop</a>');
        const userId = await idOf(email);
        await Authenticator.beginTotp(userId, 'sealed');
        // Started and never confirmed: signs nobody in, so it is not named
        await resetPassword(email);

        expect(await factorsOf(email)).toHaveLength(2);
        const [notice, ...more] = noticesTo(email);
        expect(more).toEqual([]);
        expect(notice.body).toContain('Passkey "&#60;a href=&#34;https://x.test&#34;&#62;Laptop&#60;/a&#62;", added ');
        expect(notice.body).toContain(`href="${ORIGIN}/security"`);
        expect(notice.body.match(/<li>/g)).toHaveLength(1);
    });

    it('names the authenticator app too', async () => {
        const { email } = await account('notice-app@acme.test');
        const userId = await idOf(email);
        await Authenticator.beginTotp(userId, 'sealed');
        const app = (await Authenticator.totpFor(userId))!;
        await Authenticator.acceptTotpStep(app.id, 1);
        await Authenticator.confirmTotp({ id: app.id, userId, secret: 'sealed', step: 1 });
        await resetPassword(email);
        expect(noticesTo(email)[0].body).toContain('<li>Authenticator app, added ');
    });

    it('is not sent to someone with neither', async () => {
        const { email } = await account('notice-none@acme.test');
        await resetPassword(email);
        expect(noticesTo(email)).toEqual([]);
    });

    it('does not undo the reset when it cannot be sent', async () => {
        const { email, session } = await account('notice-fails@acme.test');
        await givePasskey(email, 'Laptop');
        mailFails.subject = SUBJECT;
        try {
            // Expects 200 from the reset
            await resetPassword(email);
        } finally {
            mailFails.subject = null;
        }
        expect(await signedOut(session)).toBe(true);
        expect(await factorsOf(email)).toEqual(['passkey']);
    });

    /** Invite an address to the person's own organization, as the members page does. */
    const invite = async (person: Person, email: string) => {
        const me = await call('/api/auth/session', { cookie: person.session });
        return call(`/api/admin/organizations/${me.body.user.organizationId}/members/invite`, {
            method: 'POST',
            cookie: person.session,
            body: JSON.stringify({ email, role: 'admin' }),
        });
    };

    it('names the people the account invited or added lately, and nobody from long ago', async () => {
        const person = await account('notice-invites@acme.test');
        const joined = await account('joined@acme.test');
        const longAgo = await account('long-ago@acme.test');
        expect((await invite(person, 'stranger@example.test')).status).toBe(201);
        expect((await invite(person, joined.email)).status).toBe(201);
        expect((await invite(person, longAgo.email)).status).toBe(201);
        const { Organization, OrganizationMember } = await import('@ottabase/ottaorm/models');
        // A name is somebody's own words: it goes into the mail as text
        const me = await call('/api/auth/session', { cookie: person.session });
        await Organization.update(me.body.user.organizationId, { name: 'Acme <b>bold</b>' });
        const old = (await OrganizationMember.first({
            userId: await idOf(longAgo.email),
            invitedBy: await idOf(person.email),
        }))!;
        await OrganizationMember.update(String(old.get('id')), { invitedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 });

        await resetPassword(person.email);
        const [notice, ...more] = noticesTo(person.email);
        expect(more).toEqual([]);
        expect(notice.body).toContain('<li>stranger@example.test, invited to Acme &#60;b&#62;bold&#60;/b&#62; on ');
        expect(notice.body).not.toContain('<b>');
        expect(notice.body).toContain(', has not joined yet</li>');
        expect(notice.body).toContain('<li>joined@acme.test, added to ');
        expect(notice.body).not.toContain('long-ago@acme.test');
        // Their own place in their own organization is not an invitation
        expect(notice.body).not.toContain(person.email);
        expect(notice.body.match(/<li>/g)).toHaveLength(2);
    });

    it('names an invitation that is still open, however old it is', async () => {
        const person = await account('notice-open@acme.test');
        expect((await invite(person, 'waiting@example.test')).status).toBeLessThan(300);
        const { OrganizationMember } = await import('@ottabase/ottaorm/models');
        const open = (await OrganizationMember.first({ invitedEmail: 'waiting@example.test' }))!;
        await OrganizationMember.update(String(open.get('id')), { invitedAt: Date.now() - 400 * 24 * 60 * 60 * 1000 });
        await resetPassword(person.email);
        expect(noticesTo(person.email)[0].body).toContain('<li>waiting@example.test, invited to ');
    });

    it('puts the open invitations first, shows twenty people and counts the rest', async () => {
        const person = await account('notice-many@acme.test');
        const me = await call('/api/auth/session', { cookie: person.session });
        const organizationId = me.body.user.organizationId as string;
        const invitedBy = await idOf(person.email);
        const { OrganizationMember, User: Users } = await import('@ottabase/ottaorm/models');
        // Twenty-one people added today, each a second before the one before, and one invitation from long ago that
        // nobody took up
        const today = Date.now();
        for (let n = 0; n < 21; n += 1) {
            const user = await Users.create({ email: `added-${n}@acme.test`, name: `Added ${n}` } as never);
            await OrganizationMember.create({
                userId: String(user.get('id')),
                organizationId,
                role: 'member',
                status: 'active',
                invitedBy,
                invitedAt: today - n * 1000,
            } as never);
        }
        await OrganizationMember.create({
            invitedEmail: 'forgotten@example.test',
            organizationId,
            role: 'owner',
            status: 'invited',
            invitedBy,
            invitedAt: Date.now() - 200 * 24 * 60 * 60 * 1000,
        } as never);

        await resetPassword(person.email);
        const { body } = noticesTo(person.email)[0];
        const items = body.match(/<li>.*?<\/li>/g)!;
        expect(items).toHaveLength(21);
        expect(items[0]).toContain('forgotten@example.test, invited to ');
        expect(items[1]).toContain('added-0@acme.test, added to ');
        expect(items[20]).toBe('<li>and 2 more</li>');
    });

    it('still names the passkey when the invitations cannot be read, and says that a part is missing', async () => {
        const { email } = await account('notice-unread@acme.test');
        await givePasskey(email, 'Laptop');
        const { OrganizationMember } = await import('@ottabase/ottaorm/models');
        const where = OrganizationMember.where.bind(OrganizationMember);
        const away = vi.spyOn(OrganizationMember, 'where').mockImplementation((async (filter: any, ...rest: []) => {
            if (filter?.invitedBy) throw new Error('D1 is away');
            return where(filter, ...rest);
        }) as never);
        await resetPassword(email).finally(() => away.mockRestore());
        const [notice] = noticesTo(email);
        expect(notice.body).toContain('Passkey "Laptop", added ');
        expect(notice.body).toContain('A part of this could not be read just now.');
    });
});
