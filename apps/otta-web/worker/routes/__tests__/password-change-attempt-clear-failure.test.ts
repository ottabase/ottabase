// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The right current password clears the count of wrong password tries. When that one write fails
// (a lost D1 connection), the password change must still go through, as sign-in and the password
// reset already do: the clear is bookkeeping, and a stale count only runs out on its own.
//
// The real Worker fetch handler, the real routes and @ottabase/auth over SQLite. The only stand-in
// is one statement made to fail: the DELETE on verification_tokens whose single parameter is the
// change-scope counter identifier (`password-attempt:change:<hash>`). Not the expired-row sweep
// that counts the try (it filters on `expires`), not the password update, not the session writes.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

// Mail is the outside world (and the 'minimalist' template lookup fails under vitest).
vi.mock('@ottabase/email', async (importOriginal) => ({
    ...((await importOriginal()) as object),
    sendTemplatedEmail: vi.fn(async () => ({ success: true })),
}));

const ORIGIN = 'https://acme.test';
const OLD_PASSWORD = 'Str0ng!Passw0rd';
const NEW_PASSWORD = 'An0ther!Passw0rd';
let env: CloudflareEnv;
let ipCounter = 1;
let logs: string[];

/** Armed by a test: the next statement matching `target` throws, once. */
const fault = {
    target: null as null | ((sql: string, params: unknown[]) => boolean),
    hits: [] as Array<{ sql: string; params: unknown[] }>,
};

/** Wrap a D1 binding so the armed statement fails the way a dropped D1 connection does. */
function withFault(d1: D1Database): D1Database {
    const prepare = d1.prepare.bind(d1);
    (d1 as { prepare: unknown }).prepare = (sql: string) => {
        const stmt = prepare(sql) as any;
        let params: unknown[] = [];
        const guard =
            (method: 'all' | 'raw' | 'first' | 'run') =>
            async (...args: unknown[]) => {
                if (fault.target?.(sql, params)) {
                    fault.target = null;
                    fault.hits.push({ sql, params });
                    throw new Error('D1_ERROR: Network connection lost.');
                }
                return stmt[method](...args);
            };
        const wrapped = {
            bind(...p: unknown[]) {
                params = p;
                stmt.bind(...p);
                return wrapped;
            },
            all: guard('all'),
            raw: guard('raw'),
            first: guard('first'),
            run: guard('run'),
        };
        return wrapped;
    };
    return d1;
}

/**
 * Only the clear of one scope's counter: `DELETE ... WHERE identifier = ? RETURNING ...`, with no
 * expiry comparison (the sweep has `"expires" < ?`, and binds the cutoff, so two parameters).
 */
const clearOf = (scope: 'change' | 'sign-in') => (sql: string, params: unknown[]) =>
    /^\s*delete\s+from\s+"?verification_tokens"?/i.test(sql) &&
    !/"expires"\s*[<>]/i.test(sql) &&
    params.length === 1 &&
    typeof params[0] === 'string' &&
    params[0].startsWith(`password-attempt:${scope}:`);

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
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
    // A fresh client address per request: the per-IP KV rate limit is not under test.
    headers.set('CF-Connecting-IP', `10.2.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`);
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

/** Register an account with OLD_PASSWORD; returns its session cookie. */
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
    return session;
}

async function signIn(email: string, password: string) {
    const { token, cookie } = await csrf();
    const res = await call('/api/auth/callback/credentials', {
        method: 'POST',
        cookie,
        body: JSON.stringify({ email, password, csrfToken: token }),
    });
    return res.status;
}

const changePassword = (session: string) =>
    call('/api/auth/password/change', {
        method: 'POST',
        cookie: session,
        body: JSON.stringify({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD }),
    });

beforeAll(async () => {
    const d1 = withFault(sqliteD1());
    env = {
        OBCF_KV: sessionKv(),
        OBCF_D1: d1,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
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
    fault.target = null;
    fault.hits = [];
    logs = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
        vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
            logs.push(args.map((a) => (typeof a === 'string' ? a : String(a))).join(' '));
        });
    }
});

afterEach(() => {
    fault.target = null;
    vi.restoreAllMocks();
});

describe('POST /api/auth/password/change when clearing the wrong-try count fails', { timeout: 30_000 }, () => {
    it('control: with no failure the change answers 200 and only the new password signs in', async () => {
        const email = 'control@acme.test';
        const session = await account(email);

        const change = await changePassword(session);

        expect({
            change: change.status,
            newPassword: await signIn(email, NEW_PASSWORD),
            oldPassword: await signIn(email, OLD_PASSWORD),
        }).toEqual({ change: 200, newPassword: 200, oldPassword: 401 });
    });

    it('contrast: sign-in with the same clear failing answers 200 and logs the failure', async () => {
        const email = 'signin@acme.test';
        await account(email);

        fault.target = clearOf('sign-in');
        const status = await signIn(email, OLD_PASSWORD);

        expect(fault.hits).toHaveLength(1);
        expect(status).toBe(200);
        expect(logs.some((line) => line.includes('auth_password_attempts_clear_failed'))).toBe(true);
    });

    it('still changes the password, and logs the failed clear', async () => {
        const email = 'changer@acme.test';
        const session = await account(email);

        fault.target = clearOf('change');
        const change = await changePassword(session);

        // The injection hit exactly the clear of the change-scope counter, and nothing else.
        expect(fault.hits).toHaveLength(1);
        expect(fault.hits[0].sql).toMatch(
            /^delete from "verification_tokens" where "verification_tokens"\."identifier" = \?/,
        );
        expect({
            change: change.status,
            code: change.body?.code ?? null,
            newPassword: await signIn(email, NEW_PASSWORD),
            oldPassword: await signIn(email, OLD_PASSWORD),
            clearFailureLogged: logs.some((line) => line.includes('auth_password_attempts_clear_failed')),
            // The counter's identifier carries an unkeyed hash of the user id: the query error repeats
            // it, and the log leaves it out.
            identifierLogged: logs.some((line) => line.includes(String(fault.hits[0].params[0]).split(':')[2])),
        }).toEqual({
            change: 200,
            code: null,
            newPassword: 200,
            oldPassword: 401,
            clearFailureLogged: true,
            identifierLogged: false,
        });
    });
});
