// @vitest-environment node
/// <reference path="../../../ottabase/__tests__/node-sqlite.d.ts" />
// The auth routes that mail (registration with verification required, verification resend,
// password reset request) when the mail provider refuses the message, through the Worker's own
// fetch handler, the real routes and the real mailer over SQLite. The only stand-in is the
// `OBCF_EMAIL` binding, which refuses the way Cloudflare documents for Workers Free (it throws an
// error with code E_RECIPIENT_PLAN_RESTRICTED).
//
// Resend and reset answer every valid address the same way (no account enumeration): that must
// stay true. What must change is that a refusal leaves no trace today: nothing is logged, and
// registration tells the page the verification mail went out.

import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../../cloudflare-worker';
import { getAllSchemas } from '../../../ottabase/db/schemas-helper';
import { buildAppMigrations } from '../../../ottabase/migrations';
import { packages } from '../../../ottabase/packages';
import { memoryKv, sqliteD1 } from '../../../ottabase/__tests__/sqlite-d1';

// Under vitest the app's `minimalist` template is registered in a different copy of the
// @ottabase/email registry than the one sendTemplatedEmail reads ("Email template not found:
// minimalist", the same reason auth-config-flags.test.ts records mail instead of sending it).
// So the real sendTemplatedEmail runs with the built-in `default` template in its place; the
// mailer, the provider and the binding it calls are untouched.
vi.mock('@ottabase/email', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@ottabase/email')>();
    return {
        ...actual,
        sendTemplatedEmail: (mailer: Parameters<typeof actual.sendTemplatedEmail>[0], input: any) =>
            actual.sendTemplatedEmail(mailer, {
                ...input,
                template: input.template === 'minimalist' ? 'default' : input.template,
            }),
    };
});

const ORIGIN = 'https://acme.test';
const PASSWORD = 'Str0ng!Passw0rd';
let env: CloudflareEnv;
let ipCounter = 1;
let logs: string[];

const binding = {
    send: vi.fn(async (_message: unknown): Promise<{ messageId?: string }> => {
        throw Object.assign(new Error('Recipient not allowed by plan'), { code: 'E_RECIPIENT_PLAN_RESTRICTED' });
    }),
};

async function call(path: string, init: RequestInit & { cookie?: string } = {}, extraEnv: Record<string, string> = {}) {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.body) headers.set('content-type', 'application/json');
    if (init.method && init.method !== 'GET') headers.set('origin', ORIGIN);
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

async function register(email: string, extraEnv: Record<string, string> = {}) {
    const csrf = await call('/api/auth/csrf', {}, extraEnv);
    const cookie = (csrf.setCookie ?? '').split(';')[0];
    const res = await call(
        '/api/auth/register',
        {
            method: 'POST',
            cookie,
            body: JSON.stringify({ email, password: PASSWORD, name: 'Tester', csrfToken: csrf.body.csrfToken }),
        },
        extraEnv,
    );
    return { status: res.status, body: res.body };
}

const post = async (path: string, email: string) => {
    const res = await call(path, { method: 'POST', body: JSON.stringify({ email }) });
    return { status: res.status, body: res.body };
};
const linesWith = (text: string) => logs.filter((line) => line.toLowerCase().includes(text));

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        OBCF_EMAIL: binding,
        ENVIRONMENT: 'test',
        AUTH_SECRET: 'an-auth-secret-long-enough-to-seal-with',
        AUTH_URL: ORIGIN,
        EMAIL_FROM: 'noreply@acme.test',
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
    expect((await register('first@acme.test')).status).toBe(200);
    // An existing, unverified account (registered with verification not required: no mail).
    expect((await register('known@acme.test')).status).toBe(200);
}, 60_000);

beforeEach(() => {
    binding.send.mockClear();
    logs = [];
    const record =
        (level: string) =>
        (...args: unknown[]) =>
            void logs.push(
                `${level} ${args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`,
            );
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
        vi.spyOn(console, level).mockImplementation(record(level));
    }
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('registration with verification required, the provider refusing the mail', () => {
    it('does not tell the page the verification mail was sent, and logs the refusal without the address', async () => {
        const res = await register('newcomer@acme.test', { AUTH_REQUIRE_EMAIL_VERIFIED: 'true' });

        expect(res.status).toBe(200);
        expect(binding.send).toHaveBeenCalledOnce(); // the provider really was asked, and refused
        expect({
            verificationSent: res.body?.verificationSent,
            refusalLogged: logs.some((line) => line.includes('E_RECIPIENT_PLAN_RESTRICTED')),
            linesWithAddress: linesWith('newcomer@acme.test'),
        }).toEqual({ verificationSent: false, refusalLogged: true, linesWithAddress: [] });
    });
});

describe.each([
    ['verification resend', '/api/auth/verify-email/resend'],
    ['password reset request', '/api/auth/password/reset/request'],
])('%s, the provider refusing the mail', (_name, path) => {
    it('answers a known and an unknown address identically (no enumeration), keep this', async () => {
        const known = await post(path, 'known@acme.test');
        const sendsForKnown = binding.send.mock.calls.length;
        const unknown = await post(path, `nobody-${path.length}@acme.test`);

        expect(sendsForKnown).toBe(1); // the refusal happened on the known address
        expect(binding.send).toHaveBeenCalledOnce(); // and nothing was sent for the unknown one
        expect(known).toEqual(unknown);
        expect(known).toEqual({ status: 200, body: { success: true, sent: true } });
    });

    it('logs the refusal (without the address) instead of dropping it silently', async () => {
        // A new address each run: the per-address cooldown from the test above must not apply.
        const email = `known-${path.length}@acme.test`;
        expect((await register(email)).status).toBe(200);
        binding.send.mockClear();
        logs.length = 0;

        const res = await post(path, email);

        expect(res).toEqual({ status: 200, body: { success: true, sent: true } });
        expect(binding.send).toHaveBeenCalledOnce();
        expect({
            refusalLogged: logs.some((line) => line.includes('E_RECIPIENT_PLAN_RESTRICTED')),
            linesWithAddress: linesWith(email),
        }).toEqual({ refusalLogged: true, linesWithAddress: [] });
    });
});
