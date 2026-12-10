// Shared setup: real SQLite (node:sqlite, in memory) behind Drizzle's D1 driver, so the guarded
// UPDATEs run as real SQL; a clock the test moves; a session the test sets; the package's two
// mounts on one router, called like the app's worker calls it.

import { autoInit, clearConnection, registerConnection, registerModels } from '@ottabase/ottaorm';
import { Router } from '@ottabase/ottarouter';
import { drizzle } from 'drizzle-orm/d1';
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { pkceS256, randomToken } from '../crypto';
import { OAuthClient } from '../ottaorm-models/OAuthClient';
import { OAuthCode } from '../ottaorm-models/OAuthCode';
import { OAuthToken } from '../ottaorm-models/OAuthToken';
import { oauthClientsTable, oauthCodesTable, oauthTokensTable } from '../schema';
import { createOAuthServer } from '../server';
import type { OAuthEvent, OAuthServerOptions, OAuthSession } from '../types';

type Param = string | number | bigint | null | Uint8Array;
type Rows = Record<string, unknown>[];

/** The slice of the D1 binding Drizzle's D1 driver uses, over in-memory SQLite. */
function sqliteD1() {
    const db = new DatabaseSync(':memory:');
    const norm = (params: unknown[]): Param[] =>
        params.map((v) => (typeof v === 'boolean' ? Number(v) : v === undefined ? null : (v as Param)));
    const prepare = (sql: string) => {
        let params: Param[] = [];
        const stmt = {
            bind(...p: unknown[]) {
                params = norm(p);
                return stmt;
            },
            async all() {
                return { results: db.prepare(sql).all(...params) as Rows, success: true, meta: {} };
            },
            async raw() {
                return (db.prepare(sql).all(...params) as Rows).map((row) => Object.values(row));
            },
            async first(column?: string) {
                const row = db.prepare(sql).get(...params);
                return row ? (column ? row[column] : row) : null;
            },
            async run() {
                const r = db.prepare(sql).run(...params);
                return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
            },
        };
        return stmt;
    };
    return {
        sqlite: db,
        prepare,
        batch: async (stmts: Array<{ all(): Promise<unknown> }>) => Promise.all(stmts.map((s) => s.all())),
        exec: async (sql: string) => {
            db.exec(sql);
            return { count: 0, duration: 0 };
        },
    };
}

export async function openDatabase(): Promise<void> {
    const d1 = sqliteD1();
    const db = drizzle(d1 as never);
    // The DbDriver surface OttaORM and autoInit use, without @ottabase/db.
    const driver = {
        getDb: () => db,
        execute: (query: never) => db.all(query),
        executeRaw: (sql: string, params: unknown[] = []) =>
            d1
                .prepare(sql)
                .bind(...params)
                .all(),
    };
    const result = await autoInit({
        driver: driver as never,
        schema: { oauthClientsTable, oauthCodesTable, oauthTokensTable },
        verbose: false,
    });
    expect(result.details.errors).toEqual([]);
    registerConnection('default', driver as never);
    registerModels([OAuthClient, OAuthCode, OAuthToken]);
}

export const closeDatabase = () => clearConnection('default');

export const ORIGIN = 'https://app.test';
export const RESOURCE = `${ORIGIN}/api/mcp`;
export const T0 = Date.UTC(2026, 11, 8, 9, 0);

export interface TestEnv {
    appId: string;
}
export const ENV: TestEnv = { appId: 'app' };

export const ME: OAuthSession = {
    userId: 'u-1',
    organizations: [
        { id: 'org-1', name: 'Acme' },
        { id: 'system', name: 'Platform' },
    ],
};

export function makeServer(overrides: Partial<OAuthServerOptions<TestEnv>> = {}) {
    const clock = { now: T0 };
    const state: { session: OAuthSession | null } = { session: ME };
    const events: OAuthEvent[] = [];
    const server = createOAuthServer<TestEnv>({
        appId: (env) => env.appId,
        resolveSession: () => state.session,
        verifyConsent: () => null,
        now: () => clock.now,
        onEvent: (_env, event) => {
            events.push(event);
        },
        ...overrides,
    });
    const router = new Router<TestEnv>();
    for (const route of server.routes()) router.mount(route.basePath, route.build({} as never));
    const call = (request: Request, env: TestEnv = ENV) => router.fetch(request, env);
    return { server, router, call, clock, state, events };
}

export type Harness = ReturnType<typeof makeServer>;

export async function pkcePair() {
    const verifier = randomToken(64);
    return { verifier, challenge: await pkceS256(verifier) };
}

export const json = (path: string, body: unknown, init: RequestInit = {}) =>
    new Request(`${ORIGIN}${path}`, {
        method: 'POST',
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) },
        body: JSON.stringify(body),
    });

export const form = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
    new Request(`${ORIGIN}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
        body: new URLSearchParams(fields).toString(),
    });

export async function register(h: Harness, redirectUris = ['https://client.example/callback'], name = 'Test Client') {
    const response = await h.call(json('/api/oauth/register', { client_name: name, redirect_uris: redirectUris }));
    expect(response.status).toBe(201);
    return (await response.json()) as { client_id: string; redirect_uris: string[] };
}

export interface AuthorizeInput {
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    code_challenge_method?: string;
    response_type?: string;
    scope?: string;
    state?: string;
    resource?: string;
}

export function authorizeParams(input: AuthorizeInput): Record<string, string> {
    return {
        response_type: 'code',
        code_challenge_method: 'S256',
        state: 'st-1',
        resource: RESOURCE,
        ...input,
    } as Record<string, string>;
}

export const authorizeRequest = (h: Harness, params: Record<string, string>, headers: Record<string, string> = {}) =>
    h.call(new Request(`${ORIGIN}/api/oauth/authorize/request?${new URLSearchParams(params)}`, { headers }));

export const decide = (h: Harness, params: Record<string, string>, extra: Record<string, unknown> = {}) =>
    h.call(json('/api/oauth/authorize', { ...params, organizationId: 'org-1', approve: true, ...extra }));

/** Consent, approve, and return the code from the redirect. */
export async function authorize(h: Harness, input: AuthorizeInput, extra: Record<string, unknown> = {}) {
    const response = await decide(h, authorizeParams(input), extra);
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: { redirectTo: string } };
    const url = new URL(data.redirectTo);
    return { url, code: url.searchParams.get('code') ?? '' };
}

export async function exchange(h: Harness, fields: Record<string, string>) {
    const response = await h.call(
        form('/api/oauth/token', { grant_type: 'authorization_code', resource: RESOURCE, ...fields }),
    );
    return { response, body: (await response.json()) as Record<string, string> };
}

export async function refresh(h: Harness, fields: Record<string, string>) {
    const response = await h.call(
        form('/api/oauth/token', { grant_type: 'refresh_token', resource: RESOURCE, ...fields }),
    );
    return { response, body: (await response.json()) as Record<string, string> };
}

/** A registered client all the way to a token pair. */
export async function connect(h: Harness, extra: Record<string, unknown> = {}) {
    const client = await register(h);
    const { verifier, challenge } = await pkcePair();
    const redirect_uri = client.redirect_uris[0];
    const { code } = await authorize(
        h,
        { client_id: client.client_id, redirect_uri, code_challenge: challenge },
        extra,
    );
    const { body } = await exchange(h, { client_id: client.client_id, code, redirect_uri, code_verifier: verifier });
    return { client, tokens: body };
}
