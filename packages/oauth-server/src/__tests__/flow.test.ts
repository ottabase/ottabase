import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../crypto';
import { OAuthToken } from '../ottaorm-models/OAuthToken';
import {
    authorize,
    authorizeParams,
    authorizeRequest,
    closeDatabase,
    connect,
    ENV,
    exchange,
    form,
    makeServer,
    openDatabase,
    ORIGIN,
    pkcePair,
    refresh,
    register,
    RESOURCE,
} from './harness';

beforeEach(openDatabase);
afterEach(closeDatabase);

describe('discovery', () => {
    it('serves the well-known documents with no database connection', async () => {
        closeDatabase();
        const h = makeServer();
        for (const path of [
            '/.well-known/oauth-authorization-server',
            '/.well-known/oauth-protected-resource',
            '/.well-known/oauth-protected-resource/api/mcp',
        ]) {
            expect((await h.call(new Request(`${ORIGIN}${path}`))).status).toBe(200);
        }
    });

    it('serves RFC 8414 and RFC 9728 documents the MCP SDK and Claude accept', async () => {
        const h = makeServer({ resourceName: 'Acme' });
        const as = await h.call(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`));
        expect(as.headers.get('access-control-allow-origin')).toBe('*');
        expect(await as.json()).toEqual({
            issuer: ORIGIN,
            authorization_endpoint: `${ORIGIN}/oauth/authorize`,
            token_endpoint: `${ORIGIN}/api/oauth/token`,
            registration_endpoint: `${ORIGIN}/api/oauth/register`,
            revocation_endpoint: `${ORIGIN}/api/oauth/revoke`,
            scopes_supported: ['read', 'write'],
            response_types_supported: ['code'],
            response_modes_supported: ['query'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            token_endpoint_auth_methods_supported: ['none'],
            revocation_endpoint_auth_methods_supported: ['none'],
            code_challenge_methods_supported: ['S256'],
            client_id_metadata_document_supported: true,
            authorization_response_iss_parameter_supported: true,
        });
        for (const path of ['/.well-known/oauth-protected-resource/api/mcp', '/.well-known/oauth-protected-resource']) {
            const prm = await h.call(new Request(`${ORIGIN}${path}`));
            expect(await prm.json()).toEqual({
                resource: RESOURCE,
                authorization_servers: [ORIGIN],
                scopes_supported: ['read', 'write'],
                bearer_methods_supported: ['header'],
                resource_name: 'Acme',
            });
        }
        const preflight = await h.call(
            new Request(`${ORIGIN}/.well-known/oauth-authorization-server`, { method: 'OPTIONS' }),
        );
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-headers')).toContain('MCP-Protocol-Version');
    });

    it('builds the 401 challenge and recognises its own access tokens', () => {
        const { server } = makeServer();
        expect(server.challenge(ORIGIN)).toBe(
            `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp", scope="read write"`,
        );
        expect(server.challenge(ORIGIN, 'invalid_token')).toMatch(/^Bearer error="invalid_token", resource_metadata=/);
        expect(server.isToken(`oat_${'a'.repeat(43)}`)).toBe(true);
        expect(server.isToken(`ok_live_${'a'.repeat(40)}`)).toBe(false);
        expect(server.isToken(`ort_${'a'.repeat(43)}`)).toBe(false);
        expect(server.isToken(null)).toBe(false);
    });
});

describe('the whole flow', () => {
    it('registers, consents, exchanges, verifies, refreshes, catches refresh reuse, and revokes', async () => {
        const h = makeServer();

        // Cursor registers three redirect URIs; the custom scheme is dropped, the rest kept.
        const registered = await h.call(
            new Request(`${ORIGIN}/api/oauth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    client_name: 'Cursor',
                    redirect_uris: [
                        'cursor://anysphere.cursor-mcp/oauth/callback',
                        'https://www.cursor.com/agents/mcp/oauth/callback',
                        'http://localhost:8787/callback',
                    ],
                    token_endpoint_auth_method: 'client_secret_post',
                }),
            }),
        );
        expect(registered.status).toBe(201);
        expect(registered.headers.get('access-control-allow-origin')).toBe('*');
        const client = (await registered.json()) as Record<string, unknown>;
        expect(client).toMatchObject({
            client_name: 'Cursor',
            redirect_uris: ['https://www.cursor.com/agents/mcp/oauth/callback', 'http://localhost:8787/callback'],
            token_endpoint_auth_method: 'none',
            grant_types: ['authorization_code', 'refresh_token'],
        });
        expect(client).not.toHaveProperty('client_secret');
        const clientId = String(client.client_id);
        const redirect_uri = 'http://localhost:8787/callback';
        const { verifier, challenge } = await pkcePair();
        const params = authorizeParams({
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            scope: 'read write',
        });

        // The consent page asks what to show. `system` is never offered.
        const request = await authorizeRequest(h, params);
        expect(request.status).toBe(200);
        expect(((await request.json()) as { data: unknown }).data).toEqual({
            client: { id: clientId, name: 'Cursor', host: null, kind: 'registered' },
            redirectUri: redirect_uri,
            redirectHost: 'localhost:8787',
            loopbackRedirect: true,
            scopes: [
                { name: 'read', description: expect.any(String), required: true },
                { name: 'write', description: expect.any(String), required: false },
            ],
            resource: RESOURCE,
            organizations: [{ id: 'org-1', name: 'Acme' }],
        });

        // The person approves; the redirect carries code, state and iss (RFC 9207).
        const { url, code } = await authorize(h, {
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            scope: 'read write',
        });
        expect(url.origin + url.pathname).toBe(redirect_uri);
        expect(url.searchParams.get('state')).toBe('st-1');
        expect(url.searchParams.get('iss')).toBe(ORIGIN);
        expect(code).toMatch(/^[A-Za-z0-9]{43}$/);

        const issued = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(issued.response.status).toBe(200);
        expect(issued.response.headers.get('cache-control')).toBe('no-store');
        expect(issued.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'read write' });
        expect(issued.body.access_token).toMatch(/^oat_[A-Za-z0-9]{43}$/);
        expect(issued.body.refresh_token).toMatch(/^ort_[A-Za-z0-9]{43}$/);
        expect(h.events.map((event) => event.type)).toEqual(['token.issued']);

        // Only hashes are stored.
        const row = (await OAuthToken.findByAccessHash('app', await sha256Hex(issued.body.access_token)))!;
        expect(JSON.stringify(row.toView())).not.toContain(issued.body.access_token.slice(4));

        // verify: exactly what an API key resolves to, plus the client.
        expect(await h.server.verify(ENV, issued.body.access_token, ORIGIN)).toMatchObject({
            userId: 'u-1',
            organizationId: 'org-1',
            appId: 'app',
            scopes: ['read', 'write'],
            clientId,
            resource: RESOURCE,
            expiresAt: h.clock.now + 3600_000,
        });

        // Refresh rotates: a new pair, the old refresh token spent.
        h.clock.now += 60_000;
        const rotated = await refresh(h, { client_id: clientId, refresh_token: issued.body.refresh_token });
        expect(rotated.response.status).toBe(200);
        expect(rotated.response.headers.get('cache-control')).toBe('no-store');
        expect(rotated.body.refresh_token).not.toBe(issued.body.refresh_token);
        expect(await h.server.verify(ENV, rotated.body.access_token)).not.toBeNull();

        // The old refresh token comes back: the whole family is revoked.
        const reused = await refresh(h, { client_id: clientId, refresh_token: issued.body.refresh_token });
        expect(reused.response.status).toBe(400);
        expect(reused.body.error).toBe('invalid_grant');
        expect(await h.server.verify(ENV, issued.body.access_token)).toBeNull();
        expect(await h.server.verify(ENV, rotated.body.access_token)).toBeNull();
        const later = await refresh(h, { client_id: clientId, refresh_token: rotated.body.refresh_token });
        expect(later.body.error).toBe('invalid_grant');
        expect(h.events.map((event) => event.type)).toEqual(['token.issued', 'token.refreshed', 'token.refresh_reuse']);

        // RFC 7009 revocation by the client, on a fresh connection.
        const fresh = await connect(h);
        const revoke = await h.call(
            form('/api/oauth/revoke', { token: fresh.tokens.refresh_token, client_id: fresh.client.client_id }),
        );
        expect(revoke.status).toBe(200);
        expect(revoke.headers.get('access-control-allow-origin')).toBe('*');
        expect(await h.server.verify(ENV, fresh.tokens.access_token)).toBeNull();
        // An unknown token is not an error.
        expect((await h.call(form('/api/oauth/revoke', { token: 'nope', client_id: 'x' }))).status).toBe(200);
    });

    it('lists connected apps and disconnects one from the session', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const list = await h.call(new Request(`${ORIGIN}/api/oauth/connections`));
        expect(list.headers.get('access-control-allow-origin')).toBeNull();
        expect(((await list.json()) as { data: unknown[] }).data).toEqual([
            {
                clientId: client.client_id,
                clientName: 'Test Client',
                organizationIds: ['org-1'],
                scopes: ['read'],
                connectedAt: h.clock.now,
                lastIssuedAt: h.clock.now,
            },
        ]);
        const removed = await h.call(
            new Request(`${ORIGIN}/api/oauth/connections/${encodeURIComponent(client.client_id)}`, {
                method: 'DELETE',
            }),
        );
        expect(await removed.json()).toEqual({ data: { revoked: 1 } });
        expect(await h.server.verify(ENV, tokens.access_token)).toBeNull();
        expect(
            ((await (await h.call(new Request(`${ORIGIN}/api/oauth/connections`))).json()) as { data: unknown[] }).data,
        ).toEqual([]);
        const again = await h.call(
            new Request(`${ORIGIN}/api/oauth/connections/${encodeURIComponent(client.client_id)}`, {
                method: 'DELETE',
            }),
        );
        expect(again.status).toBe(404);
    });

    it('lets the person narrow the scopes, and a refresh narrow them further but never widen', async () => {
        const h = makeServer();
        const client = await register(h);
        const { verifier, challenge } = await pkcePair();
        const redirect_uri = client.redirect_uris[0];
        const { code } = await authorize(
            h,
            { client_id: client.client_id, redirect_uri, code_challenge: challenge, scope: 'read write' },
            { grantedScopes: ['read'] },
        );
        const issued = await exchange(h, { client_id: client.client_id, code, redirect_uri, code_verifier: verifier });
        expect(issued.body.scope).toBe('read');
        const widened = await refresh(h, {
            client_id: client.client_id,
            refresh_token: issued.body.refresh_token,
            scope: 'read write',
        });
        expect(widened.body.error).toBe('invalid_scope');
    });

    it('drops offline_access (refresh tokens are always issued) and defaults to read when no scope is asked', async () => {
        const h = makeServer();
        const client = await register(h);
        const { challenge } = await pkcePair();
        const response = await authorizeRequest(
            h,
            authorizeParams({
                client_id: client.client_id,
                redirect_uri: client.redirect_uris[0],
                code_challenge: challenge,
                scope: 'offline_access',
            }),
        );
        const { data } = (await response.json()) as { data: { scopes: Array<{ name: string }> } };
        expect(data.scopes.map((scope) => scope.name)).toEqual(['read']);
    });

    it('refuses a declined consent with access_denied back at the client', async () => {
        const h = makeServer();
        const client = await register(h);
        const { challenge } = await pkcePair();
        const response = await h.call(
            new Request(`${ORIGIN}/api/oauth/authorize`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...authorizeParams({
                        client_id: client.client_id,
                        redirect_uri: client.redirect_uris[0],
                        code_challenge: challenge,
                    }),
                    approve: false,
                }),
            }),
        );
        const url = new URL(((await response.json()) as { data: { redirectTo: string } }).data.redirectTo);
        expect(url.searchParams.get('error')).toBe('access_denied');
        expect(url.searchParams.get('state')).toBe('st-1');
        expect(url.searchParams.get('iss')).toBe(ORIGIN);
    });

    it('prunes expired codes and dead token pairs', async () => {
        const h = makeServer();
        await connect(h);
        expect(await h.server.prune(ENV)).toEqual({ codes: 0, tokens: 0 });
        h.clock.now += 31 * 24 * 3600 * 1000 + 1;
        expect(await h.server.prune(ENV)).toEqual({ codes: 1, tokens: 1 });
    });
});
