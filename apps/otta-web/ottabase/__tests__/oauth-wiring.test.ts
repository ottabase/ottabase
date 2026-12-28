// @vitest-environment node
/// <reference path="./node-sqlite.d.ts" />
// ============================================================
// "Connect" (@ottabase/oauth-server), end to end through otta-web's own wiring: the official MCP
// client's OAuth flow against the real Worker fetch handler and a real SQLite database. It finds
// the authorization server from `/api/mcp`'s 401, registers, is sent to the consent page (driven
// here with the person's session and the app's real CSRF check), redeems the code and calls the
// tools with its token, which must resolve exactly like a personal API key.
// ============================================================

import {
    Client,
    StreamableHTTPClientTransport,
    UnauthorizedError,
    type OAuthClientProvider,
} from '@modelcontextprotocol/client';
import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { autoInit } from '@ottabase/ottaorm';
import { AuditLog, Organization, OrganizationMember, Role, User } from '@ottabase/ottaorm/models';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import workerHandler from '../../cloudflare-worker';
import { invalidateMembershipCache } from '../../worker/lib/auth-utils';
import { getAllSchemas } from '../db/schemas-helper';
import { buildAppMigrations } from '../migrations';
import { packages } from '../packages';
import { agentModels } from '../packages/mcp';
import { memoryKv, sqliteD1 } from './sqlite-d1';

vi.mock('@ottabase/auth/backend', async () => {
    const actual = await vi.importActual<Record<string, unknown>>('@ottabase/auth/backend');
    // No cookie behind the session here, so what hands out keys and codes cannot ask how old it is
    return { ...actual, getSession: vi.fn(), sessionPredatesAccessEnd: vi.fn(async () => false) };
});

const ORIGIN = 'https://acme.test';
/** What the app lets agents touch; empty once its packages are stripped (no tools then). */
const MODELS = Object.keys(agentModels);
const REDIRECT = 'http://127.0.0.1:33418/callback';
let env: CloudflareEnv;

const workerFetch = async (input: string | URL | Request, init?: RequestInit) => {
    const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;
    return workerHandler.fetch!(new Request(input, init), env, ctx);
};

async function call(path: string, init: RequestInit = {}) {
    const response = await workerFetch(`${ORIGIN}${path}`, init);
    const text = await response.text();
    let body: any = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { status: response.status, headers: response.headers, body };
}

function signIn(userId: string, organizationId: string) {
    vi.mocked(getSession).mockResolvedValue({
        user: { id: userId, organizationId, roles: [], permissions: [], platformAdmin: false },
    } as never);
}

/** An in-memory OAuth client, as an MCP host keeps one: it registers itself and stores what it gets. */
function memoryProvider(clientMetadataUrl?: string) {
    const store: Record<string, any> = {};
    const provider: OAuthClientProvider = {
        clientMetadataUrl,
        get redirectUrl() {
            return REDIRECT;
        },
        get clientMetadata() {
            return {
                client_name: 'Wiring Test Agent',
                redirect_uris: [REDIRECT],
                grant_types: ['authorization_code', 'refresh_token'],
                response_types: ['code'],
                token_endpoint_auth_method: 'none',
            };
        },
        clientInformation: () => store.client,
        saveClientInformation: (client) => void (store.client = client),
        tokens: () => store.tokens,
        saveTokens: (tokens) => void (store.tokens = tokens),
        redirectToAuthorization: (url) => void (store.authorizationUrl = url),
        saveCodeVerifier: (verifier) => void (store.verifier = verifier),
        codeVerifier: () => store.verifier,
        // Binds the callback to the authorization server the flow started with (SEP-2352).
        saveDiscoveryState: (state) => void (store.discovery = state),
        discoveryState: () => store.discovery,
    };
    return { provider, store };
}

const transportFor = (provider: OAuthClientProvider) =>
    new StreamableHTTPClientTransport(new URL(`${ORIGIN}/api/mcp`), { authProvider: provider, fetch: workerFetch });

/**
 * The whole "Connect": the client hits the 401 and registers, the person (signed in) agrees on
 * the consent page in `organizationId`, the client redeems the code. Returns the connected client.
 */
async function connectWithOAuth(
    userId: string,
    organizationId: string,
    grantedScopes = ['read'],
    clientMetadataUrl?: string,
) {
    const { provider, store } = memoryProvider(clientMetadataUrl);
    const first = transportFor(provider);
    await expect(new Client({ name: 'oauth-wiring-test', version: '1.0.0' }).connect(first)).rejects.toBeInstanceOf(
        UnauthorizedError,
    );
    const authorizationUrl = store.authorizationUrl as URL;
    expect(`${authorizationUrl.origin}${authorizationUrl.pathname}`).toBe(`${ORIGIN}/oauth/authorize`);

    signIn(userId, organizationId);
    const consent = await call(`/api/oauth/authorize/request${authorizationUrl.search}`);
    expect(consent.status).toBe(200);

    const csrf = await call('/api/auth/csrf');
    const cookie = String(csrf.headers.get('set-cookie')).split(';')[0];
    const decision = await call('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie },
        body: JSON.stringify({
            ...Object.fromEntries(authorizationUrl.searchParams),
            organizationId,
            approve: true,
            grantedScopes,
            csrf: csrf.body.csrfToken,
        }),
    });
    expect(decision.status).toBe(200);
    await first.finishAuth(new URL(decision.body.data.redirectTo).searchParams);

    const client = new Client({ name: 'oauth-wiring-test', version: '1.0.0' });
    await client.connect(transportFor(provider));
    return { client, consent: consent.body.data, store, accessToken: store.tokens.access_token as string };
}

const mcpWith = (token: string) =>
    call('/api/mcp', {
        method: 'POST',
        headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

beforeAll(async () => {
    const d1 = sqliteD1();
    env = {
        OBCF_KV: memoryKv(),
        OBCF_D1: d1,
        OBCF_RATE_LIMITER_API_KEYS: { limit: async () => ({ success: true }) },
        OBCF_RATE_LIMITER: { limit: async () => ({ success: true }) },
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

    for (const id of ['org-a', 'org-b']) {
        await Organization.create({
            id,
            name: `Org ${id}`,
            slug: id,
            ownerId: 'nobody',
            status: 'active',
            plan: 'free',
        } as never);
    }
    const member = (await Role.create({
        name: 'test_member',
        permissions: JSON.stringify(['posts:read']),
    } as never)) as Role;
    for (const [id, orgs] of [
        ['ana', ['org-a']],
        ['dan', ['org-a', 'org-b']],
        ['eve', ['org-a']],
    ] as const) {
        const user = (await User.create({ id, email: `${id}@acme.test`, name: id } as never)) as User;
        for (const org of orgs) {
            await OrganizationMember.create({
                userId: id,
                organizationId: org,
                role: 'member',
                status: 'active',
                joinedAt: Date.now(),
            } as never);
            await user.assignRole(String(member.get('id')), undefined, org);
        }
    }
}, 60_000);

afterEach(() => {
    delete (env as unknown as Record<string, unknown>).KILLSWITCH_READONLY_MODE;
});

describe('discovery', () => {
    it('is listed, and a 401 at /api/mcp names the protected resource metadata', async () => {
        expect(packages.has('oauth-server')).toBe(true);
        const response = await mcpWith('');
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toContain(
            `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
        );
    });

    it('serves the metadata documents for this origin', async () => {
        const resource = await call('/.well-known/oauth-protected-resource/api/mcp');
        expect(resource.body).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
        const server = await call('/.well-known/oauth-authorization-server');
        expect(server.body).toMatchObject({
            issuer: ORIGIN,
            authorization_endpoint: `${ORIGIN}/oauth/authorize`,
            token_endpoint: `${ORIGIN}/api/oauth/token`,
            code_challenge_methods_supported: ['S256'],
        });
    });

    it('lets browser clients preflight the open routes, and no other /api route', async () => {
        const preflight = (path: string) =>
            call(path, {
                method: 'OPTIONS',
                headers: { origin: 'https://inspector.example', 'access-control-request-method': 'POST' },
            });
        for (const path of ['/api/mcp', '/api/oauth/token', '/api/oauth/register', '/api/oauth/revoke']) {
            expect((await preflight(path)).headers.get('access-control-allow-origin')).toBe('*');
        }
        expect((await preflight('/api/oauth/authorize')).headers.get('access-control-allow-origin')).toBeNull();
        expect((await preflight('/api/keys')).headers.get('access-control-allow-origin')).toBeNull();
    });
});

describe('connect', () => {
    it('runs the official client flow to a working token that acts as the person in the chosen organization', async () => {
        const { client, consent, store } = await connectWithOAuth('dan', 'org-b');
        // The consent page offered both of dan's organizations, and the client registered itself.
        expect(consent.client.name).toBe('Wiring Test Agent');
        expect(consent.organizations.map((org: { id: string }) => org.id).sort()).toEqual(['org-a', 'org-b']);
        expect(store.tokens.access_token).toMatch(/^oat_/);
        expect(store.tokens.scope).toBe('read');
        const issued = (await AuditLog.where({ userId: 'dan', action: 'oauth:token.issued' })) as AuditLog[];
        expect(issued.map((row) => row.get('organizationId'))).toEqual(['org-b']);

        // A read grant: no write tool, whatever the app lists.
        const tools = MODELS.length ? (await client.listTools()).tools.map((tool) => tool.name) : [];
        expect(tools.filter((name) => /^(create|update|delete)_record$|^run_action$/.test(name))).toEqual([]);
        await client.close();
    });

    it.skipIf(!MODELS.length)("audits the token's calls with the client that made them", async () => {
        const { client, store } = await connectWithOAuth('dan', 'org-b');
        expect((await client.listTools()).tools.map((tool) => tool.name)).toContain('list_models');
        await client.callTool({ name: 'list_models', arguments: {} });
        await client.close();

        const rows = (await AuditLog.where({ userId: 'dan', action: 'agent:list_models' })) as AuditLog[];
        expect(rows).toHaveLength(1);
        expect(rows[0].get('organizationId')).toBe('org-b');
        expect(rows[0].get('metadata')).toMatchObject({ via: 'mcp', clientId: store.client.client_id });
    });

    it('works on the REST route like a key, and stops when the person disconnects the app', async () => {
        const { accessToken, store } = await connectWithOAuth('ana', 'org-a');
        // A live token reaches the policy path: organizations are not an agent model (403), not a 401.
        const rest = await call('/api/ottaorm/organizations', { headers: { authorization: `Bearer ${accessToken}` } });
        expect(rest.status).toBe(403);

        signIn('ana', 'org-a');
        const listed = await call('/api/oauth/connections');
        expect(listed.body.data.map((app: { clientName: string }) => app.clientName)).toContain('Wiring Test Agent');
        const clientId = encodeURIComponent(store.client.client_id);
        expect((await call(`/api/oauth/connections/${clientId}`, { method: 'DELETE' })).status).toBe(200);

        const refused = await mcpWith(accessToken);
        expect(refused.status).toBe(401);
        expect(refused.headers.get('www-authenticate')).toContain('error="invalid_token"');
        const revoked = (await AuditLog.where({ userId: 'ana', action: 'oauth:token.revoked' })) as AuditLog[];
        expect(revoked.map((row) => (row.get('metadata') as { via: string }).via)).toContain('connections');
        expect(
            (await call('/api/ottaorm/organizations', { headers: { authorization: `Bearer ${accessToken}` } })).status,
        ).toBe(401);
    });

    it('connects a client that names its metadata document (Claude, ChatGPT), and disconnects it by that URL', async () => {
        const CLIENT_ID = 'https://client.example/oauth/client.json';
        // The server fetches the document itself; the client never sends it.
        vi.stubGlobal('fetch', async (input: string | URL | Request) =>
            String(input instanceof Request ? input.url : input) === CLIENT_ID
                ? new Response(
                      JSON.stringify({
                          client_id: CLIENT_ID,
                          client_name: 'Document Agent',
                          redirect_uris: [REDIRECT],
                          token_endpoint_auth_method: 'none',
                      }),
                      { headers: { 'content-type': 'application/json' } },
                  )
                : new Response('not found', { status: 404 }),
        );
        try {
            const { accessToken, consent, store } = await connectWithOAuth('ana', 'org-a', ['read'], CLIENT_ID);
            expect(store.client.client_id).toBe(CLIENT_ID); // the URL itself, not a registered id
            expect(consent.client).toMatchObject({ id: CLIENT_ID, name: 'Document Agent', host: 'client.example' });
            expect((await mcpWith(accessToken)).status).toBe(200);

            signIn('ana', 'org-a');
            const disconnected = await call(`/api/oauth/connections/${encodeURIComponent(CLIENT_ID)}`, {
                method: 'DELETE',
            });
            expect(disconnected.status).toBe(200);
            expect((await mcpWith(accessToken)).status).toBe(401);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('sends the consent page with frame-refusing headers, whatever the path case', async () => {
        // The SPA router matches routes case-insensitively, so /OAuth/Authorize renders the page too.
        (env as unknown as Record<string, unknown>).OBCF_ASSETS = {
            fetch: async () =>
                new Response('<!doctype html><html><body></body></html>', {
                    status: 200,
                    headers: { 'content-type': 'text/html' },
                }),
        };
        try {
            for (const path of ['/oauth/authorize', '/OAuth/Authorize', '/oauth/authorize/']) {
                const page = await call(path, { headers: { accept: 'text/html' } });
                expect(page.status).toBe(200);
                expect(page.headers.get('content-security-policy'), path).toBe("frame-ancestors 'none'");
                expect(page.headers.get('x-frame-options'), path).toBe('DENY');
            }
            const other = await call('/profile', { headers: { accept: 'text/html' } });
            expect(other.headers.get('x-frame-options')).toBeNull();
        } finally {
            delete (env as unknown as Record<string, unknown>).OBCF_ASSETS;
        }
    });

    it("refuses a token once its owner is no longer a member of the token's organization", async () => {
        const { accessToken } = await connectWithOAuth('eve', 'org-a');
        expect((await mcpWith(accessToken)).status).toBe(200);
        const membership = (await OrganizationMember.first({
            userId: 'eve',
            organizationId: 'org-a',
        })) as OrganizationMember;
        await OrganizationMember.update(String(membership.get('id')), { status: 'suspended' } as never);
        await invalidateMembershipCache(env.OBCF_KV, 'eve');
        // A 403, not a 401: the token itself is valid, so an `invalid_token` challenge would only
        // send the client into a refresh loop that cannot help.
        const refused = await mcpWith(accessToken);
        expect(refused.status).toBe(403);
        expect(refused.headers.get('www-authenticate')).toBeNull();
    });

    it('in read-only mode issues no tokens, and a token already issued still reads', async () => {
        const { accessToken, store } = await connectWithOAuth('ana', 'org-a');
        (env as unknown as Record<string, unknown>).KILLSWITCH_READONLY_MODE = 'true';
        const refresh = await call('/api/oauth/token', {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: store.tokens.refresh_token,
                client_id: store.client.client_id,
            }).toString(),
        });
        expect(refresh.status).toBe(503);
        expect((await mcpWith(accessToken)).status).toBe(200);
    });
});
