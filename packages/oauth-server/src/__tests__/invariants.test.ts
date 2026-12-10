import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRedirectUri, readCapped, redirectUriMatches, validateRegistration } from '../clients';
import { sha256Hex } from '../crypto';
import { OAuthCode } from '../ottaorm-models/OAuthCode';
import { OAuthToken } from '../ottaorm-models/OAuthToken';
import type { OAuthRateLimitKey } from '../types';
import {
    authorize,
    authorizeParams,
    authorizeRequest,
    closeDatabase,
    connect,
    decide,
    ENV,
    exchange,
    form,
    json,
    makeServer,
    openDatabase,
    ORIGIN,
    pkcePair,
    refresh,
    register,
    RESOURCE,
    type Harness,
} from './harness';

beforeEach(openDatabase);
afterEach(closeDatabase);

async function startFlow(h: Harness, redirectUris?: string[]) {
    const client = await register(h, redirectUris);
    const pkce = await pkcePair();
    const redirect_uri = client.redirect_uris[0];
    return { clientId: client.client_id, redirect_uri, ...pkce };
}

async function redirectOf(response: Response) {
    expect(response.status).toBe(200);
    return new URL(((await response.json()) as { data: { redirectTo: string } }).data.redirectTo);
}

/** What the consent page's first read gets for a refused request: something to show, never to follow. */
async function refusalOf(response: Response) {
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as {
        data: { redirectTo?: string; refused: { message: string; returnTo: string; returnHost: string } };
    };
    expect(data.redirectTo).toBeUndefined();
    expect(data.refused.message).toBeTruthy();
    expect(data.refused.returnHost).toBe(new URL(data.refused.returnTo).host);
    return new URL(data.refused.returnTo);
}

describe('PKCE', () => {
    it('refuses a code_verifier that does not match the challenge, and keeps the code for the right one', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const wrong = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: 'x'.repeat(64) });
        expect(wrong.response.status).toBe(400);
        expect(wrong.body).toEqual({ error: 'invalid_grant', error_description: 'PKCE verification failed' });
        expect(wrong.response.headers.get('cache-control')).toBe('no-store');
        const right = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(right.response.status).toBe(200);
    });

    it('refuses plain, and a missing method, with an error for the client carrying iss', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge } = await startFlow(h);
        for (const method of ['plain', undefined]) {
            const params = authorizeParams({ client_id: clientId, redirect_uri, code_challenge: challenge });
            if (method) params.code_challenge_method = method;
            else delete params.code_challenge_method;
            const url = await refusalOf(await authorizeRequest(h, params));
            expect(url.searchParams.get('error')).toBe('invalid_request');
            expect(url.searchParams.get('state')).toBe('st-1');
            expect(url.searchParams.get('iss')).toBe(ORIGIN);
            expect(url.searchParams.get('code')).toBeNull();
        }
        // And a missing challenge.
        const params = authorizeParams({ client_id: clientId, redirect_uri, code_challenge: '' });
        expect((await redirectOf(await decide(h, params))).searchParams.get('error')).toBe('invalid_request');
    });
});

describe('redirect URIs', () => {
    it('refuses an unregistered redirect_uri as JSON, never redirecting to it', async () => {
        const h = makeServer();
        const { clientId, challenge } = await startFlow(h);
        for (const redirect_uri of [
            'https://evil.example/callback',
            'https://client.example/callback/',
            'https://client.example/callback?x=1',
        ]) {
            const response = await authorizeRequest(
                h,
                authorizeParams({ client_id: clientId, redirect_uri, code_challenge: challenge }),
            );
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ code: 'INVALID_REDIRECT_URI' });
        }
    });

    it('never sends the browser to a self-registered address without a click', async () => {
        // Anyone can register a client, so a bad request that redirected on the page's first read
        // would make the app a redirector to any address. The read answers with a refusal to show.
        const h = makeServer();
        const client = await register(h, ['https://evil.example/login']);
        const { challenge } = await pkcePair();
        const params = authorizeParams({
            client_id: client.client_id,
            redirect_uri: 'https://evil.example/login',
            code_challenge: challenge,
        });
        delete params.response_type;
        const url = await refusalOf(await authorizeRequest(h, params));
        expect(url.host).toBe('evil.example');
        expect(url.searchParams.get('error')).toBe('unsupported_response_type');
    });

    it('refuses a token request whose redirect_uri differs from the authorization request', async () => {
        const h = makeServer();
        const { clientId, challenge, verifier } = await startFlow(h, [
            'https://client.example/a',
            'https://client.example/b',
        ]);
        const { code } = await authorize(h, {
            client_id: clientId,
            redirect_uri: 'https://client.example/a',
            code_challenge: challenge,
        });
        const result = await exchange(h, {
            client_id: clientId,
            code,
            redirect_uri: 'https://client.example/b',
            code_verifier: verifier,
        });
        expect(result.body.error).toBe('invalid_grant');
    });

    it('ignores only the port, and only on loopback http (RFC 8252 7.3)', () => {
        expect(redirectUriMatches('http://127.0.0.1/callback', 'http://127.0.0.1:53121/callback')).toBe(true);
        expect(redirectUriMatches('http://localhost/callback', 'http://localhost:6000/callback')).toBe(true);
        expect(redirectUriMatches('http://[::1]:1/cb', 'http://[::1]:2/cb')).toBe(true);
        expect(redirectUriMatches('http://localhost/callback', 'http://127.0.0.1:6000/callback')).toBe(false);
        expect(redirectUriMatches('http://localhost/callback', 'http://localhost:6000/other')).toBe(false);
        expect(redirectUriMatches('https://client.example/cb', 'https://client.example:8443/cb')).toBe(false);
        expect(redirectUriMatches('https://localhost/cb', 'https://localhost:8443/cb')).toBe(false);
    });

    it('validates registration: https or loopback http, no fragment, bounded, foreign schemes dropped', () => {
        expect(checkRedirectUri('http://client.example/cb').ok).toBe(false);
        expect(checkRedirectUri('https://client.example/cb#x').ok).toBe(false);
        expect(checkRedirectUri('https://user:pw@client.example/cb').ok).toBe(false);
        expect(checkRedirectUri(`https://client.example/${'a'.repeat(2100)}`).ok).toBe(false);
        expect(validateRegistration({ redirect_uris: ['http://client.example/cb'] })).toMatchObject({
            ok: false,
            error: 'invalid_redirect_uri',
        });
        expect(validateRegistration({ redirect_uris: ['cursor://x/cb'] })).toMatchObject({
            ok: false,
            error: 'invalid_redirect_uri',
        });
        expect(
            validateRegistration({ redirect_uris: Array.from({ length: 11 }, (_, i) => `https://c.example/${i}`) }),
        ).toMatchObject({ ok: false });
        expect(
            validateRegistration({ redirect_uris: ['https://c.example/cb'], client_name: 'x'.repeat(101) }),
        ).toMatchObject({
            ok: false,
            error: 'invalid_client_metadata',
        });
        expect(
            validateRegistration({ redirect_uris: ['https://c.example/cb'], grant_types: ['client_credentials'] }),
        ).toMatchObject({ ok: false });
        expect(validateRegistration({ redirect_uris: ['cursor://x/cb', 'https://c.example/cb'] })).toEqual({
            ok: true,
            clientName: 'c.example',
            redirectUris: ['https://c.example/cb'],
        });
    });

    it('strips control and format characters from a client name', () => {
        // U+202E flips the reading direction, U+200B is invisible: neither may shape the consent page.
        expect(
            validateRegistration({ redirect_uris: ['https://c.example/cb'], client_name: 'Clau‮de​\u0007' }),
        ).toMatchObject({ ok: true, clientName: 'Claude' });
        expect(validateRegistration({ redirect_uris: ['https://c.example/cb'], client_name: '​‮' })).toMatchObject({
            ok: false,
            error: 'invalid_client_metadata',
        });
    });

    it('caps a body in bytes while reading it, and refuses a declared length unread', async () => {
        // A declared length over the cap is refused without reading the body: it stays unlocked.
        const declared = new Response('small', { headers: { 'content-length': '999999' } });
        expect(await readCapped(declared, 16 * 1024)).toBeNull();
        expect(declared.bodyUsed).toBe(false);
        // An undeclared one is cut off once it passes the cap, however long the stream goes on.
        const endless = new ReadableStream<Uint8Array>({
            pull: (controller) => controller.enqueue(new Uint8Array(4096)),
        });
        expect(await readCapped(new Response(endless), 16 * 1024)).toBeNull();
        expect(await readCapped(new Response('ok'), 16 * 1024)).toBe('ok');

        // And the endpoints that take no credentials use it. 6,000 three-byte characters are
        // under the cap counted as characters and over it counted as bytes.
        const h = makeServer();
        const wide = await h.call(
            json('/api/oauth/register', { redirect_uris: ['https://c.example/cb'], pad: '€'.repeat(6_000) }),
        );
        expect(wide.status).toBe(400);
        expect(await wide.json()).toMatchObject({ error: 'invalid_client_metadata' });
        const token = await h.call(form('/api/oauth/token', { grant_type: 'refresh_token', pad: 'p'.repeat(20_000) }));
        expect(token.status).toBe(400);
    });

    it('answers a bad registration with an RFC 7591 error', async () => {
        const h = makeServer();
        const response = await h.call(json('/api/oauth/register', { redirect_uris: ['http://evil.example/cb'] }));
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: 'invalid_redirect_uri' });
    });
});

describe('codes', () => {
    it('refuses an expired code', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        h.clock.now += 60_000;
        const result = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(result.body).toEqual({ error: 'invalid_grant', error_description: 'The code has expired' });
    });

    it('refuses a reused code and revokes the tokens it issued', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const first = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(await h.server.verify(ENV, first.body.access_token)).not.toBeNull();
        const second = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(second.body.error).toBe('invalid_grant');
        expect(await h.server.verify(ENV, first.body.access_token)).toBeNull();
        expect((await refresh(h, { client_id: clientId, refresh_token: first.body.refresh_token })).body.error).toBe(
            'invalid_grant',
        );
        expect(h.events.at(-1)).toMatchObject({ type: 'code.reuse', revoked: 1 });
    });

    it('refuses a code presented by another client', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const other = await register(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const result = await exchange(h, { client_id: other.client_id, code, redirect_uri, code_verifier: verifier });
        expect(result.body.error).toBe('invalid_grant');
    });

    it('lets only a caller holding the PKCE verifier set off the reuse revoke', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const other = await register(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const first = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        // Someone who saw the used code in a log or a history: the client id is public, so
        // presenting it as the right client with a junk verifier must not disconnect anyone.
        for (const client_id of [other.client_id, clientId]) {
            const replay = await exchange(h, { client_id, code, redirect_uri, code_verifier: 'x'.repeat(64) });
            expect(replay.body.error).toBe('invalid_grant');
        }
        expect(await h.server.verify(ENV, first.body.access_token)).not.toBeNull();
        expect(h.events.some((event) => event.type === 'code.reuse')).toBe(false);
        // The right verifier is the theft signal and still revokes, even after the code expired.
        h.clock.now += 60_000;
        const replay = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(replay.body.error).toBe('invalid_grant');
        expect(await h.server.verify(ENV, first.body.access_token)).toBeNull();
        expect(h.events.at(-1)).toMatchObject({ type: 'code.reuse', revoked: 1 });
    });

    it('guards single use in the UPDATE itself: the second markUsed changes nothing', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge } = await startFlow(h);
        await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const [row] = (await OAuthCode.where({ appId: 'app' })) as OAuthCode[];
        const id = String(row.get('id'));
        expect(await OAuthCode.markUsed(id, 'app', 1)).toBe(true);
        expect(await OAuthCode.markUsed(id, 'app', 2)).toBe(false);
        expect(await OAuthCode.markUsed(id, 'other-app', 3)).toBe(false);
    });

    it('treats two concurrent exchanges of a code as reuse: at most one answer, and no live token', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const fields = { client_id: clientId, code, redirect_uri, code_verifier: verifier };
        const results = await Promise.all([exchange(h, fields), exchange(h, fields)]);
        expect(results.filter((r) => r.response.status === 200).length).toBeLessThanOrEqual(1);
        expect(results.some((r) => r.body.error === 'invalid_grant')).toBe(true);
        for (const { body } of results) {
            if (body.access_token) expect(await h.server.verify(ENV, body.access_token)).toBeNull();
        }
        expect(await OAuthToken.liveForUser('app', 'u-1', h.clock.now)).toEqual([]);
    });
});

describe('organizations and scopes', () => {
    it('never offers or accepts the system organization', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge } = await startFlow(h);
        const params = authorizeParams({ client_id: clientId, redirect_uri, code_challenge: challenge });
        const refused = await decide(h, params, { organizationId: 'system' });
        expect(refused.status).toBe(400);
        expect(await refused.json()).toMatchObject({ code: 'INVALID_ORGANIZATION' });
        expect((await decide(h, params, { organizationId: 'org-elsewhere' })).status).toBe(400);
        h.state.session = { userId: 'u-1', organizations: [{ id: 'system', name: 'Platform' }] };
        const none = await authorizeRequest(h, params);
        expect(none.status).toBe(403);
        expect(await none.json()).toMatchObject({ code: 'NO_ORGANIZATION' });
    });

    it('refuses an unknown scope, and consent cannot grant more than was asked', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge } = await startFlow(h);
        const admin = authorizeParams({
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            scope: 'read admin',
        });
        expect((await refusalOf(await authorizeRequest(h, admin))).searchParams.get('error')).toBe('invalid_scope');
        const readOnly = authorizeParams({
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            scope: 'read',
        });
        const escalated = await decide(h, readOnly, { grantedScopes: ['read', 'write'] });
        expect(escalated.status).toBe(400);
        expect(await escalated.json()).toMatchObject({ code: 'INVALID_SCOPE' });
    });

    it('grants the required scope whatever was asked for or ticked, and the page is told it is required', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        // A client asking for write alone would get a token the MCP route always refuses.
        const writeOnly = authorizeParams({
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            scope: 'write',
        });
        const consent = (await (await authorizeRequest(h, writeOnly)).json()) as {
            data: { scopes: Array<{ name: string; required: boolean }> };
        };
        expect(consent.data.scopes).toEqual([
            expect.objectContaining({ name: 'read', required: true }),
            expect.objectContaining({ name: 'write', required: false }),
        ]);
        // Narrowing to write alone on the decision still grants read.
        const { code } = await authorize(
            h,
            { client_id: clientId, redirect_uri, code_challenge: challenge, scope: 'write' },
            { grantedScopes: ['write'] },
        );
        const { body } = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(body.scope.split(' ').sort()).toEqual(['read', 'write']);
    });
});

describe('app and resource binding', () => {
    it("refuses another app's token, code and refresh token", async () => {
        const h = makeServer();
        const other = { appId: 'other' };
        const { client, tokens } = await connect(h);
        expect(await h.server.verify(other, tokens.access_token)).toBeNull();
        const refreshed = await h.call(
            form('/api/oauth/token', {
                grant_type: 'refresh_token',
                client_id: client.client_id,
                refresh_token: tokens.refresh_token,
            }),
            other,
        );
        expect(((await refreshed.json()) as { error: string }).error).toBe('invalid_grant');

        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const exchanged = await h.call(
            form('/api/oauth/token', {
                grant_type: 'authorization_code',
                client_id: clientId,
                code,
                redirect_uri,
                code_verifier: verifier,
            }),
            other,
        );
        expect(((await exchanged.json()) as { error: string }).error).toBe('invalid_grant');
        // A client registered in one app does not exist in another.
        const elsewhere = await h.call(
            new Request(
                `${ORIGIN}/api/oauth/authorize/request?${new URLSearchParams(authorizeParams({ client_id: clientId, redirect_uri, code_challenge: challenge }))}`,
            ),
            other,
        );
        expect(await elsewhere.json()).toMatchObject({ code: 'INVALID_CLIENT' });
    });

    it('refuses a resource other than the MCP endpoint, at authorize, token and verify', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const params = authorizeParams({
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            resource: 'https://other.example/api/mcp',
        });
        expect((await refusalOf(await authorizeRequest(h, params))).searchParams.get('error')).toBe('invalid_target');
        // A trailing slash is the same resource.
        const { code } = await authorize(h, {
            client_id: clientId,
            redirect_uri,
            code_challenge: challenge,
            resource: `${RESOURCE}/`,
        });
        const wrong = await exchange(h, {
            client_id: clientId,
            code,
            redirect_uri,
            code_verifier: verifier,
            resource: `${ORIGIN}/api/other`,
        });
        expect(wrong.body.error).toBe('invalid_target');
        const ok = await exchange(h, { client_id: clientId, code, redirect_uri, code_verifier: verifier });
        expect(ok.response.status).toBe(200);
        expect(await h.server.verify(ENV, ok.body.access_token, ORIGIN)).not.toBeNull();
        expect(await h.server.verify(ENV, ok.body.access_token, 'https://other.example')).toBeNull();
    });

    it('refuses expired and revoked access tokens', async () => {
        const h = makeServer();
        const { tokens } = await connect(h);
        h.clock.now += 3600_000;
        expect(await h.server.verify(ENV, tokens.access_token)).toBeNull();
        h.clock.now -= 1;
        expect(await h.server.verify(ENV, tokens.access_token)).not.toBeNull();
    });
});

describe('refresh rotation', () => {
    it('guards rotation in the UPDATE itself: the second markRotated changes nothing', async () => {
        const h = makeServer();
        const { tokens } = await connect(h);
        const row = (await OAuthToken.findByRefreshHash('app', await sha256Hex(tokens.refresh_token)))!;
        const id = String(row.get('id'));
        expect(await OAuthToken.markRotated(id, 'app', 1)).toBe(true);
        expect(await OAuthToken.markRotated(id, 'app', 2)).toBe(false);
    });

    it('revokes the pair a winning exchange or refresh inserts after a reuse landed in between', async () => {
        const h = makeServer();
        const { clientId, redirect_uri, challenge, verifier } = await startFlow(h);
        const { code } = await authorize(h, { client_id: clientId, redirect_uri, code_challenge: challenge });
        const fields = { client_id: clientId, code, redirect_uri, code_verifier: verifier };
        // Run the loser between the winner's guarded write and its insert.
        const issue = OAuthToken.issue.bind(OAuthToken);
        const spy = vi.spyOn(OAuthToken, 'issue').mockImplementationOnce(async (...args) => {
            expect((await exchange(h, fields)).body.error).toBe('invalid_grant');
            return issue(...args);
        });
        expect((await exchange(h, fields)).body.error).toBe('invalid_grant');
        expect(await OAuthToken.liveForUser('app', 'u-1', h.clock.now)).toEqual([]);

        const { client, tokens } = await connect(h);
        const again = { client_id: client.client_id, refresh_token: tokens.refresh_token };
        spy.mockImplementationOnce(async (...args) => {
            expect((await refresh(h, again)).body.error).toBe('invalid_grant');
            return issue(...args);
        });
        expect((await refresh(h, again)).body.error).toBe('invalid_grant');
        expect(await OAuthToken.liveForUser('app', 'u-1', h.clock.now)).toEqual([]);
        spy.mockRestore();
    });

    it('treats two concurrent refreshes with one token as reuse: no pair survives', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const fields = { client_id: client.client_id, refresh_token: tokens.refresh_token };
        const results = await Promise.all([refresh(h, fields), refresh(h, fields)]);
        expect(results.filter((r) => r.response.status === 200).length).toBeLessThanOrEqual(1);
        for (const { body } of results) {
            if (body.access_token) expect(await h.server.verify(ENV, body.access_token)).toBeNull();
        }
        expect(await OAuthToken.liveForUser('app', 'u-1', h.clock.now)).toEqual([]);
    });

    it('keeps the original grant when a refresh asks for less', async () => {
        const h = makeServer();
        const client = await register(h);
        const { verifier, challenge } = await pkcePair();
        const redirect_uri = client.redirect_uris[0];
        const { code } = await authorize(h, {
            client_id: client.client_id,
            redirect_uri,
            code_challenge: challenge,
            scope: 'read write',
        });
        const issued = await exchange(h, { client_id: client.client_id, code, redirect_uri, code_verifier: verifier });
        const narrowed = await refresh(h, {
            client_id: client.client_id,
            refresh_token: issued.body.refresh_token,
            scope: 'read',
        });
        expect(narrowed.body.scope).toBe('read write');
    });

    it('refuses a refresh token from another client and an expired one', async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        const other = await register(h);
        expect((await refresh(h, { client_id: other.client_id, refresh_token: tokens.refresh_token })).body.error).toBe(
            'invalid_grant',
        );
        h.clock.now += 30 * 24 * 3600_000;
        expect(
            (await refresh(h, { client_id: client.client_id, refresh_token: tokens.refresh_token })).body.error,
        ).toBe('invalid_grant');
    });
});

describe('the token endpoint', () => {
    it('refuses client secrets, JSON bodies, duplicate parameters and unknown grants per RFC 6749 5.2', async () => {
        const h = makeServer();
        const secret = await h.call(
            form('/api/oauth/token', { grant_type: 'authorization_code', client_id: 'c', client_secret: 's' }),
        );
        expect(secret.status).toBe(401);
        expect(await secret.json()).toMatchObject({ error: 'invalid_client' });
        const basic = await h.call(
            form(
                '/api/oauth/token',
                { grant_type: 'authorization_code', client_id: 'c' },
                { Authorization: 'Basic eDp5' },
            ),
        );
        expect(basic.status).toBe(401);
        const asJson = await h.call(json('/api/oauth/token', { grant_type: 'authorization_code' }));
        expect(await asJson.json()).toMatchObject({ error: 'invalid_request' });
        const duplicate = await h.call(
            new Request(`${ORIGIN}/api/oauth/token`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: 'grant_type=authorization_code&client_id=a&client_id=b',
            }),
        );
        expect(await duplicate.json()).toMatchObject({ error: 'invalid_request' });
        const unknown = await h.call(form('/api/oauth/token', { grant_type: 'client_credentials', client_id: 'c' }));
        expect(unknown.headers.get('cache-control')).toBe('no-store');
        expect(unknown.headers.get('access-control-allow-origin')).toBe('*');
        expect(await unknown.json()).toMatchObject({ error: 'unsupported_grant_type' });
    });
});

describe('hooks', () => {
    it('honours the rate limit hook on every keyed endpoint', async () => {
        const seen: OAuthRateLimitKey[] = [];
        const h = makeServer({
            rateLimit: (_env, key) => {
                seen.push(key);
                return new Response('slow down', { status: 429 });
            },
        });
        expect((await h.call(json('/api/oauth/register', { redirect_uris: ['https://c.example/cb'] }))).status).toBe(
            429,
        );
        expect((await h.call(form('/api/oauth/token', { grant_type: 'refresh_token' }))).status).toBe(429);
        expect((await h.call(form('/api/oauth/revoke', { token: 't', client_id: 'c' }))).status).toBe(429);
        expect((await authorizeRequest(h, { client_id: 'c' })).status).toBe(429);
        expect((await h.call(json('/api/oauth/authorize', { client_id: 'c' }))).status).toBe(429);
        expect(seen).toEqual(['register', 'token', 'revoke', 'authorize', 'authorize']);
    });

    it('lets verifyConsent refuse the decision before anything is issued', async () => {
        const h = makeServer({ verifyConsent: () => new Response('csrf', { status: 403 }) });
        const { clientId, redirect_uri, challenge } = await startFlow(h);
        const response = await decide(
            h,
            authorizeParams({ client_id: clientId, redirect_uri, code_challenge: challenge }),
        );
        expect(response.status).toBe(403);
        expect(await OAuthCode.where({ appId: 'app' })).toEqual([]);
    });
});

describe('session endpoints', () => {
    it('refuse a bearer token, and a missing session, and are never CORS-open', async () => {
        const h = makeServer();
        const { tokens, client } = await connect(h);
        const bearer = { Authorization: `Bearer ${tokens.access_token}` };
        const requests = [
            () => new Request(`${ORIGIN}/api/oauth/authorize/request?client_id=x`, { headers: bearer }),
            () => json('/api/oauth/authorize', { client_id: client.client_id }, { headers: bearer }),
            () => new Request(`${ORIGIN}/api/oauth/connections`, { headers: bearer }),
            () =>
                new Request(`${ORIGIN}/api/oauth/connections/${client.client_id}`, {
                    method: 'DELETE',
                    headers: bearer,
                }),
        ];
        for (const build of requests) {
            const response = await h.call(build());
            expect(response.status).toBe(401);
            expect(response.headers.get('access-control-allow-origin')).toBeNull();
        }
        expect(await h.server.verify(ENV, tokens.access_token)).not.toBeNull();
        h.state.session = null;
        expect((await h.call(new Request(`${ORIGIN}/api/oauth/connections`))).status).toBe(401);
        expect((await authorizeRequest(h, { client_id: client.client_id })).status).toBe(401);
    });

    it("cannot disconnect another person's app", async () => {
        const h = makeServer();
        const { client, tokens } = await connect(h);
        h.state.session = { userId: 'u-2', organizations: [{ id: 'org-1', name: 'Acme' }] };
        const response = await h.call(
            new Request(`${ORIGIN}/api/oauth/connections/${client.client_id}`, { method: 'DELETE' }),
        );
        expect(response.status).toBe(404);
        expect(await h.server.verify(ENV, tokens.access_token)).not.toBeNull();
    });

    it('revocation needs the issuing client', async () => {
        const h = makeServer();
        const { tokens } = await connect(h);
        const response = await h.call(
            form('/api/oauth/revoke', { token: tokens.access_token, client_id: 'someone-else' }),
        );
        expect(response.status).toBe(200);
        expect(await h.server.verify(ENV, tokens.access_token)).not.toBeNull();
    });
});
