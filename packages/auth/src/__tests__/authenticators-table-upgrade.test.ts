// Sign-in and the factor routes against a database that does not yet have the current
// `authenticators` table: one that never ran init since the table arrived, and one that still holds
// the Auth.js-era table of the same name (core migration 008, removed in 49847c98). Real SQLite
// behind the D1 API, init through autoInit as POST /api/ottaorm/init calls it.

import {
    Account,
    accountsTable,
    Authenticator,
    authenticatorsTable,
    autoInit,
    clearConnection,
    OrganizationMember,
    organizationMembersTable,
    organizationsTable,
    registerConnection,
    registerModels,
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
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthEnv } from '../types';
import { createSqliteD1 } from './sqlite-d1';

vi.mock('../bootstrap', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../bootstrap')>()),
    bootstrapFirstUser: vi.fn(async () => ({ isPlatformOwner: false, organizationId: null })),
}));

const { handleAuthRequest, hashPassword } = await import('../backend-handler');

const ORIGIN = 'https://app.example.com';
const PASSWORD = 'correct horse battery staple';

const everyTable = {
    usersTable,
    accountsTable,
    authenticatorsTable,
    verificationTokensTable,
    organizationsTable,
    organizationMembersTable,
    rolesTable,
    userRolesTable,
};
const { authenticatorsTable: _current, ...tablesBeforePasskeys } = everyTable;

/** Core migration 008 as it stood at 49847c98^ (packages/ottaorm/src/migrations/index.ts). */
const AUTHJS_AUTHENTICATORS = [
    `CREATE TABLE IF NOT EXISTS authenticators (
        id TEXT PRIMARY KEY,
        credential_id TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        provider_account_id TEXT NOT NULL,
        credential_public_key TEXT NOT NULL,
        counter INTEGER NOT NULL,
        credential_device_type TEXT NOT NULL,
        credential_backed_up INTEGER NOT NULL,
        transports TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS idx_authenticators_user_id ON authenticators(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_authenticators_credential_id ON authenticators(credential_id)',
];

function createFakeKv() {
    const store = new Map<string, { value: string; metadata?: unknown }>();
    return {
        async get(key: string) {
            return store.get(key)?.value ?? null;
        },
        async getWithMetadata(key: string) {
            const entry = store.get(key);
            return { value: entry?.value ?? null, metadata: entry?.metadata ?? null };
        },
        async put(key: string, value: string, options?: { metadata?: unknown }) {
            store.set(key, { value, metadata: options?.metadata });
        },
        async delete(key: string) {
            store.delete(key);
        },
        async list(options: { prefix: string }) {
            return {
                keys: [...store.keys()].filter((name) => name.startsWith(options.prefix)).map((name) => ({ name })),
                list_complete: true,
            };
        },
    } as unknown as NonNullable<AuthEnv['OBCF_KV']>;
}

let d1 = createSqliteD1();
let env: AuthEnv;

/** What POST /api/ottaorm/init runs (apps/otta-web/worker/routes/ottaorm-init.ts), destructive off by default. */
const init = () => autoInit({ driver: createD1Driver(d1), schema: everyTable, verbose: false });

/** What the auth handler logged as the cause of its 500s (`auth_request_failed`). */
let failures: string[] = [];

/** A database as it stood before this deploy: every other table, `authenticators` as given. */
async function databaseWith(authenticators: 'none' | 'authjs') {
    d1 = createSqliteD1();
    env = {
        AUTH_SECRET: 'test-secret-at-least-32-chars-long!!',
        AUTH_URL: ORIGIN,
        ENVIRONMENT: 'test',
        OBCF_D1: d1 as never,
        OBCF_KV: createFakeKv(),
    };
    const before = await autoInit({ driver: createD1Driver(d1), schema: tablesBeforePasskeys, verbose: false });
    expect(before.details.errors).toEqual([]);
    if (authenticators === 'authjs') for (const sql of AUTHJS_AUTHENTICATORS) await d1.exec(sql);
    registerConnection('default', createD1Driver(d1));
    await User.create({
        email: 'ana@example.com',
        name: 'Ana',
        passwordHash: await hashPassword(PASSWORD),
        emailVerified: Date.now(),
    });
}

function browser() {
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const send = async (path: string, init: RequestInit = {}) => {
        const response = await handleAuthRequest(
            new Request(`${ORIGIN}${path}`, {
                ...init,
                headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie(), ...init.headers },
            }),
            env,
            {},
        );
        for (const header of response.headers.getSetCookie()) {
            const [pair] = header.split(';');
            const [name, ...value] = pair.split('=');
            jar.set(name.trim(), value.join('='));
        }
        return response;
    };
    const csrf = async () => ((await (await send('/api/auth/csrf')).json()) as { csrfToken: string }).csrfToken;
    const post = async (path: string, body: Record<string, unknown> = {}) =>
        send(path, { method: 'POST', body: JSON.stringify({ ...body, csrfToken: await csrf() }) });
    return { send, post };
}

async function passwordSignIn() {
    const b = browser();
    const response = await b.post('/api/auth/callback/credentials', { email: 'ana@example.com', password: PASSWORD });
    return { b, status: response.status };
}

/** The three routes the Security page needs, as status codes. */
async function factorRoutes(b: ReturnType<typeof browser>) {
    return {
        factors: (await b.send('/api/auth/factors')).status,
        totp: (await b.post('/api/auth/factors/totp')).status,
        passkeyOptions: (await b.post('/api/auth/factors/passkeys/options')).status,
    };
}

registerModels([User, Account, VerificationToken, Authenticator, OrganizationMember, Role, UserRole]);
afterAll(() => clearConnection('default'));
beforeEach(() => {
    failures = [];
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
        if (typeof line === 'string' && line.includes('auth_request_failed')) failures.push(line);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

// The upgrade note in CHANGELOG.md ("run init straight after the deploy", and the two ways past an
// older table) rests on what these show. Init itself is unchanged: the project carries no
// migration code for databases that predate the table.

describe('a database that has not run init since the authenticators table arrived', () => {
    it('refuses sign-in until init runs, which is why the upgrade note says to run it straight away', async () => {
        await databaseWith('none');
        const { status } = await passwordSignIn();
        // The 500 logs the query that found no table: the two-factor check of every sign-in.
        expect(status).toBe(500);
        expect(failures.some((line) => /Failed query: select .*? from \\"authenticators\\"/.test(line))).toBe(true);
    });

    it('signs in, and serves the factor routes, after one init', async () => {
        await databaseWith('none');
        const result = await init();
        expect(result.details.errors).toEqual([]);
        const { b, status } = await passwordSignIn();
        expect(status).toBe(200);
        expect(await factorRoutes(b)).toEqual({ factors: 200, totp: 200, passkeyOptions: 200 });
    });
});

describe('a database that still holds the Auth.js-era authenticators table', () => {
    it('is not brought into shape by a plain init, as the upgrade note warns', async () => {
        await databaseWith('authjs');
        const result = await init();
        expect(result.success).toBe(false);
        // Sign-in works again, but the factor routes do not.
        const { b, status } = await passwordSignIn();
        expect(status).toBe(200);
        expect(await factorRoutes(b)).toEqual({ factors: 500, totp: 500, passkeyOptions: 500 });
    });

    it('is rebuilt by an init with destructive changes allowed, while it is empty', async () => {
        await databaseWith('authjs');
        await init(); // the plain init the operator ran first
        const result = await autoInit({
            driver: createD1Driver(d1),
            schema: everyTable,
            verbose: false,
            allowDestructive: true,
        });
        expect(result.success).toBe(true);
        const { b, status } = await passwordSignIn();
        expect(status).toBe(200);
        expect(await factorRoutes(b)).toEqual({ factors: 200, totp: 200, passkeyOptions: 200 });
    });

    it('works once the old table is dropped and init runs again', async () => {
        await databaseWith('authjs');
        await init();
        await d1.exec('DROP TABLE authenticators');
        const result = await init();
        expect(result.success).toBe(true);
        const { b, status } = await passwordSignIn();
        expect(status).toBe(200);
        expect(await factorRoutes(b)).toEqual({ factors: 200, totp: 200, passkeyOptions: 200 });
    });
});
