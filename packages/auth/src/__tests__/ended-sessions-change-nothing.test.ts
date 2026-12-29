// Ending a session lives in KV, which takes about a minute to say so at every location. Each way of ending one also
// writes a mark to D1, and a request that changes something asks it. Here KV is made to answer as a location that has
// not heard yet: only the mark can say the session is over. Real sign-ins through handleAuthRequest, real SQLite
// behind the D1 API, an in-memory KV.

import { autoInit, clearConnection, registerConnection, registerModels } from '@ottabase/ottaorm';
import {
    Account,
    accountsTable,
    Authenticator,
    authenticatorsTable,
    OrganizationMember,
    organizationMembersTable,
    organizationsTable,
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
import type { AuthEnv } from '../types';
import { createSqliteD1 } from './sqlite-d1';

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const {
    getSession,
    handleAuthRequest,
    hashPassword,
    markAccessEnded,
    purgeUserSessions,
    requestBodyArrived,
    revokeAllUserSessions,
    revokeOtherUserSessions,
    revokeSession,
    sessionPredatesAccessEnd,
} = await import('../backend-handler');
const { createdBeforeAccessEnd } = await import('../access-ended');
const { createdBeforeRevocation, readSessionIdentity, sessionRefusal } = await import('../session-store');

const ORIGIN = 'https://app.example.com';
const PASSWORD = 'correct horse battery staple';
const EMAIL = 'ana@example.com';

function memoryKv() {
    const store = new Map<string, { value: string; metadata?: unknown }>();
    return {
        store,
        get: async (key: string) => store.get(key)?.value ?? null,
        getWithMetadata: async (key: string) => ({
            value: store.get(key)?.value ?? null,
            metadata: store.get(key)?.metadata ?? null,
        }),
        put: async (key: string, value: string, options?: { metadata?: unknown }) =>
            void store.set(key, { value, metadata: options?.metadata }),
        delete: async (key: string) => void store.delete(key),
        list: async ({ prefix }: { prefix: string }) => ({
            keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
            list_complete: true,
        }),
    } as unknown as NonNullable<AuthEnv['OBCF_KV']> & { store: typeof store };
}

const d1 = createSqliteD1();
const kv = memoryKv();
const env: AuthEnv = {
    AUTH_SECRET: 'test-secret-at-least-32-chars-long!!',
    AUTH_URL: ORIGIN,
    ENVIRONMENT: 'test',
    OBCF_D1: d1 as never,
    OBCF_KV: kv,
};

/** The same app at a location whose KV has not heard of any sign-out yet. */
const elsewhere: AuthEnv = {
    ...env,
    OBCF_KV: {
        ...kv,
        get: async (key: string) => (/:revoked(-jti)?(:|$)/.test(key) ? null : kv.get(key)),
    } as never,
};

/** A signed-in browser: its cookie, and requests made with it. */
async function signIn() {
    const jar = new Map<string, string>();
    const request = (path: string, method = 'GET') =>
        new Request(`${ORIGIN}${path}`, {
            method,
            headers: {
                'Content-Type': 'application/json',
                Origin: ORIGIN,
                Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
            },
        });
    const send = async (path: string, init: RequestInit = {}) => {
        const response = await handleAuthRequest(
            new Request(request(path), { ...init, headers: request(path).headers }),
            env,
            {},
        );
        for (const header of response.headers.getSetCookie()) {
            const [name, ...value] = header.split(';')[0].split('=');
            jar.set(name.trim(), value.join('='));
        }
        return (await response.json()) as any;
    };
    const { csrfToken } = await send('/api/auth/csrf');
    await send('/api/auth/callback/credentials', {
        method: 'POST',
        body: JSON.stringify({ email: EMAIL, password: PASSWORD, csrfToken }),
    });
    const { jti } = (await readSessionIdentity(request('/'), env))!;
    return { request, jti };
}
type Browser = Awaited<ReturnType<typeof signIn>>;

const userId = async () => String((await User.first({ email: EMAIL }))!.get('id'));

/** What a location that has not heard of the sign-out makes of a request: signed in, or why not. */
async function seenElsewhere(browser: Browser, method: string) {
    const request = browser.request('/api/things', method);
    const session = await getSession(request, elsewhere, {});
    return session ? 'signed in' : sessionRefusal(request);
}

/** A tie is not older: let the clock move between a sign-in and what ends it, and the other way round. */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 3));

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
afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
    kv.store.clear();
    await d1.exec('DELETE FROM users; DELETE FROM authenticators; DELETE FROM verification_tokens;');
    await User.create({
        email: EMAIL,
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
});

describe('a session that was ended, where KV has not heard yet', { timeout: 30_000 }, () => {
    it('control: a session nobody ended reads and changes things', async () => {
        const browser = await signIn();
        for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
            expect(await seenElsewhere(browser, method)).toBe('signed in');
        }
    });

    it('changes nothing after every session was ended, and one opened later does', async () => {
        const old = await signIn();
        await aMoment();
        await revokeAllUserSessions(await userId(), env);
        // KV at this location still says the session lives: reading is all it does for that minute
        for (const method of ['GET', 'HEAD', 'OPTIONS']) expect(await seenElsewhere(old, method)).toBe('signed in');
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
            expect(await seenElsewhere(old, method)).toBe('revoked');
        expect(await sessionPredatesAccessEnd(old.request('/'), elsewhere)).toBe(true);

        await aMoment();
        const fresh = await signIn();
        expect(await seenElsewhere(fresh, 'POST')).toBe('signed in');
        expect(await sessionPredatesAccessEnd(fresh.request('/'), elsewhere)).toBe(false);
    });

    it('changes nothing after the records of every session were deleted (an erasure)', async () => {
        const old = await signIn();
        await aMoment();
        expect(await purgeUserSessions(await userId(), env)).toBe(1);
        expect(await seenElsewhere(old, 'POST')).toBe('revoked');
    });

    it('changes nothing after its own sign-out, and the other sessions go on', async () => {
        const gone = await signIn();
        const other = await signIn();
        await revokeSession(await userId(), gone.jti, env);
        expect(await seenElsewhere(gone, 'POST')).toBe('revoked');
        expect(await sessionPredatesAccessEnd(gone.request('/'), elsewhere)).toBe(true);
        expect(await seenElsewhere(other, 'POST')).toBe('signed in');
        expect(await sessionPredatesAccessEnd(other.request('/'), elsewhere)).toBe(false);
    });

    it('changes nothing after "sign out my other sessions", and the one that asked goes on', async () => {
        const kept = await signIn();
        const other = await signIn();
        await aMoment();
        expect(await revokeOtherUserSessions(await userId(), kept.jti, env)).toBe(1);
        expect(await seenElsewhere(other, 'POST')).toBe('revoked');
        expect(await sessionPredatesAccessEnd(other.request('/'), elsewhere)).toBe(true);
        expect(await seenElsewhere(kept, 'POST')).toBe('signed in');
        expect(await sessionPredatesAccessEnd(kept.request('/'), elsewhere)).toBe(false);

        await aMoment();
        const later = await signIn();
        expect(await seenElsewhere(later, 'POST')).toBe('signed in');
    });

    it('is over after "sign out my other sessions" also when the list of sessions had not heard of it', async () => {
        const kept = await signIn();
        const unlisted = await signIn();
        // A session opened in the last minute may be missing from KV's listing
        const list = kv.list.bind(kv);
        vi.spyOn(kv, 'list').mockImplementation((async (options: { prefix: string }) => {
            const page = await list(options as never);
            return { ...page, keys: page.keys.filter((key) => !key.name.endsWith(unlisted.jti)) };
        }) as never);
        await aMoment();
        expect(await revokeOtherUserSessions(await userId(), kept.jti, env)).toBe(0);
        // Where KV has not heard: it changes nothing
        expect(await seenElsewhere(unlisted, 'POST')).toBe('revoked');
        expect(await seenElsewhere(kept, 'POST')).toBe('signed in');
        // Where KV has heard: it does not read either, though it never got a tombstone of its own
        vi.restoreAllMocks();
        for (const method of ['GET', 'POST']) {
            const request = unlisted.request('/api/things', method);
            expect(await getSession(request, env, {})).toBeNull();
            expect(sessionRefusal(request)).toBe('revoked');
        }
        expect(await getSession(kept.request('/api/things'), env, {})).not.toBeNull();
    });

    it('leaves a sign-in that is under way alone after one sign-out, and ends it with every other session', async () => {
        const kept = await signIn();
        const other = await signIn();
        const began = Date.now();
        await aMoment();
        await revokeSession(await userId(), other.jti, env);
        expect(await createdBeforeAccessEnd(await userId(), began, env)).toBe(false);
        expect(await createdBeforeRevocation(await userId(), began, env)).toBe(false);
        // "Sign out my other sessions" is about everything but this device, a sign-in half done elsewhere included
        await revokeOtherUserSessions(await userId(), kept.jti, env);
        expect(await createdBeforeAccessEnd(await userId(), began, env)).toBe(true);
        expect(await createdBeforeRevocation(await userId(), began, env)).toBe(true);
        // One that begins afterwards goes on
        await aMoment();
        expect(await createdBeforeAccessEnd(await userId(), Date.now(), env)).toBe(false);
        expect(await createdBeforeRevocation(await userId(), Date.now(), env)).toBe(false);
    });

    it('asks D1 once for a request, however often the session is looked at, and then tells KV', async () => {
        const browser = await signIn();
        await aMoment();
        await markAccessEnded(await userId(), env);
        const asked = vi.spyOn(VerificationToken, 'where');
        const request = browser.request('/api/things', 'POST');
        for (let look = 0; look < 3; look += 1) expect(await getSession(request, elsewhere, {})).toBeNull();
        expect(asked).toHaveBeenCalledTimes(1);
        // The location that refused the write now knows without asking: a read there agrees
        const read = browser.request('/api/things');
        expect(await getSession(read, env, {})).toBeNull();
        expect(sessionRefusal(read)).toBe('revoked');
    });

    it('refuses this request only, without signing out, when D1 cannot say', async () => {
        const browser = await signIn();
        vi.spyOn(VerificationToken, 'where').mockRejectedValue(new Error('D1 is away'));
        expect(await seenElsewhere(browser, 'POST')).toBe('unavailable');
        expect(await seenElsewhere(browser, 'GET')).toBe('signed in');
    });

    it('counts a mark it cannot read as one that applies', async () => {
        const browser = await signIn();
        await VerificationToken.create({
            identifier: `access-ended:${await userId()}`,
            token: 'not a moment',
            expires: Date.now() + 60_000,
        });
        expect(await seenElsewhere(browser, 'POST')).toBe('revoked');
    });

    it('ends the session in D1 when KV refuses the sign-out, and in KV when D1 refuses the mark', async () => {
        const first = await signIn();
        vi.spyOn(kv, 'put').mockRejectedValueOnce(new Error('KV limit exceeded'));
        await expect(revokeSession(await userId(), first.jti, env)).rejects.toThrow('KV limit exceeded');
        expect(await seenElsewhere(first, 'POST')).toBe('revoked');

        const second = await signIn();
        vi.spyOn(VerificationToken, 'create').mockRejectedValueOnce(new Error('D1 is away'));
        await expect(revokeSession(await userId(), second.jti, env)).rejects.toThrow('D1 is away');
        const request = second.request('/api/things');
        expect(await getSession(request, env, {})).toBeNull();
        expect(sessionRefusal(request)).toBe('revoked');
    });

    it('works on KV alone in an app without a database', async () => {
        const browser = await signIn();
        const withoutD1 = { ...env, OBCF_D1: undefined };
        await revokeOtherUserSessions(await userId(), browser.jti, withoutD1);
        await revokeSession(await userId(), browser.jti, withoutD1);
        await revokeAllUserSessions(await userId(), withoutD1);
        expect(await VerificationToken.where({ identifier: `access-ended:${await userId()}` })).toEqual([]);
        expect(await getSession(browser.request('/api/things', 'POST'), withoutD1, {})).toBeNull();
    });

    const rows = async () =>
        (
            (await d1.prepare('SELECT identifier FROM verification_tokens ORDER BY identifier').all())
                .results as Array<{
                identifier: string;
            }>
        ).map((row) => row.identifier);

    it('keeps one row for a person, whatever they end and however often', async () => {
        const browser = await signIn();
        const id = await userId();
        for (let round = 0; round < 5; round += 1) await revokeOtherUserSessions(id, browser.jti, env);
        expect(await rows()).toEqual([`access-ended:${id}`]);
        // Sessions ended one by one since then have a row each
        await revokeSession(id, 'one', env);
        await revokeSession(id, 'two', env);
        expect(await rows()).toEqual([`access-ended:${id}`, `access-ended:${id}:one`, `access-ended:${id}:two`]);
        // The next mark for everything covers them
        await revokeAllUserSessions(id, env);
        expect(await rows()).toEqual([`access-ended:${id}`]);
        expect(await seenElsewhere(browser, 'POST')).toBe('revoked');
    });

    it('sweeps the rows of ended sessions once no session can be that old, and never another person’s', async () => {
        const id = await userId();
        // An id that begins like this person's: its rows are not this person's
        await revokeSession(`${id}0`, 'theirs', env);
        await revokeAllUserSessions(`${id}0`, env);
        await revokeSession(`${id}0`, 'theirs-too', env);
        await revokeSession(id, 'old', env);
        await d1.exec(`UPDATE verification_tokens SET expires = 1 WHERE identifier = 'access-ended:${id}:old'`);
        await revokeSession(id, 'new', env);
        await revokeAllUserSessions(id, env);
        expect(await rows()).toEqual([`access-ended:${id}`, `access-ended:${id}0`, `access-ended:${id}0:theirs-too`]);
    });

    it('still ends the session when the tidying after a mark fails', async () => {
        const browser = await signIn();
        vi.spyOn(VerificationToken, 'deleteReplacedBy').mockRejectedValue(new Error('D1 is away'));
        vi.spyOn(VerificationToken, 'deleteExpiredUnder').mockRejectedValue(new Error('D1 is away'));
        await aMoment();
        await expect(revokeAllUserSessions(await userId(), env)).resolves.toBeUndefined();
        await expect(revokeSession(await userId(), 'another', env)).resolves.toBeUndefined();
        expect(await seenElsewhere(browser, 'POST')).toBe('revoked');
    });
});

describe('a request that is still being sent', { timeout: 30_000 }, () => {
    /** A request of this browser whose body ends when `finish` is called; `first` bytes of it go at once. */
    function sending(browser: Browser, first = 0) {
        let finish = () => undefined as void;
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                for (let left = first; left > 0; left -= 65_536) {
                    controller.enqueue(new Uint8Array(Math.min(left, 65_536)).fill(7));
                }
                finish = () => {
                    controller.enqueue(new Uint8Array([1, 2, 3]));
                    controller.close();
                };
            },
        });
        const request = new Request(browser.request('/api/things', 'POST'), { body, duplex: 'half' } as RequestInit);
        return { request, finish };
    }
    const LARGE = 9 * 1024 * 1024;

    it('has nothing to wait for without a body or without a session cookie', async () => {
        const browser = await signIn();
        const read = browser.request('/api/things');
        expect(await requestBodyArrived(read, env)).toBe(read);
        const visitor = new Request(`${ORIGIN}/api/things`, { method: 'POST', body: 'x' });
        expect(await requestBodyArrived(visitor, env)).toBe(visitor);
        expect(await visitor.text()).toBe('x');
    });

    it('waits for the body, and leaves it for the route to read', async () => {
        const { request, finish } = sending(await signIn());
        let arrived = false;
        const waiting = requestBodyArrived(request, env).then((whole) => {
            arrived = true;
            return whole;
        });
        await aMoment();
        expect(arrived).toBe(false);
        finish();
        expect(await waiting).toBe(request);
        expect(new Uint8Array(await request.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    });

    it('lets a large body on as it comes, every byte of it', async () => {
        const { request, finish } = sending(await signIn(), LARGE);
        const whole = await requestBodyArrived(request, env);
        const read = whole.arrayBuffer();
        finish();
        const bytes = new Uint8Array(await read);
        expect(bytes.byteLength).toBe(LARGE + 3);
        expect(bytes.subarray(0, LARGE).every((byte) => byte === 7)).toBe(true);
        expect([...bytes.subarray(LARGE)]).toEqual([1, 2, 3]);
        expect(whole.method).toBe('POST');
        expect(whole.headers.get('Cookie')).toBe(request.headers.get('Cookie'));
    });

    it('breaks a large body off when its session ended before the last byte came', async () => {
        const { request, finish } = sending(await signIn(), LARGE);
        const whole = await requestBodyArrived(request, elsewhere);
        const read = whole.arrayBuffer();
        await aMoment();
        await revokeAllUserSessions(await userId(), env);
        finish();
        await expect(read).rejects.toThrow('The session ended while the request was being sent');
    });

    it('breaks a large body off when D1 cannot say whether its session ended', async () => {
        const { request, finish } = sending(await signIn(), LARGE);
        const whole = await requestBodyArrived(request, env);
        const read = whole.arrayBuffer();
        vi.spyOn(VerificationToken, 'where').mockRejectedValue(new Error('D1 is away'));
        finish();
        await expect(read).rejects.toThrow();
    });
});
