// ============================================================
// @ottabase/oauth-server: the authorization server
// ============================================================
// OAuth 2.1 authorization code + PKCE for public clients, as the MCP authorization spec asks of
// an authorization server (2025-11-25 and 2026-07-28):
//   - discovery: RFC 8414 metadata and RFC 9728 protected resource metadata, no database;
//   - clients: Client ID Metadata Documents first, RFC 7591 registration as the fallback;
//   - consent: the app's own page calls `GET /authorize/request` and `POST /authorize`;
//   - tokens: opaque, hashed at rest, bound to one app, one resource, one person in one
//     organization; refresh rotates and a reused refresh token revokes its family.
//
// Wire endpoints (register, token, revoke, metadata) speak RFC 6749 JSON and are CORS-open,
// because browser-based MCP clients call them cross-origin and they never read a cookie. The
// consent and connections endpoints read the app's session, refuse any Authorization header,
// and are never CORS-open.
// ============================================================

import type { RouteContribution } from '@ottabase/kernel';
import { Router, withHeaders, type Ctx } from '@ottabase/ottarouter';
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import {
    checkRedirectUri,
    createMetadataDocumentFetcher,
    isLoopbackRedirect,
    isMetadataDocumentUrl,
    readCapped,
    redirectUriMatches,
    validateRegistration,
    type ResolvedClient,
} from './clients';
import { CODE_CHALLENGE_RE, CODE_VERIFIER_RE, pkceS256, randomBytes, randomToken, sha256Hex } from './crypto';
import { OAuthClient } from './ottaorm-models/OAuthClient';
import { OAuthCode } from './ottaorm-models/OAuthCode';
import { OAuthToken, type TokenGrant } from './ottaorm-models/OAuthToken';
import type {
    OAuthConnection,
    OAuthEvent,
    OAuthRateLimitKey,
    OAuthServerOptions,
    OAuthSession,
    VerifiedToken,
} from './types';

export const DEFAULT_SCOPES: Record<string, string> = {
    read: 'See the records you can see, in the organization you choose',
    write: 'Create, change and delete records for you, in the organization you choose',
};

/** Never a grant target: platform authority lives in the `system` organization. */
const SYSTEM_ORGANIZATION = 'system';
const TOKEN_LENGTH = 43;
const MAX_STATE_LENGTH = 1024;
const MAX_BODY_BYTES = 16 * 1024;
const AUTHORIZE_PARAMS = [
    'response_type',
    'client_id',
    'redirect_uri',
    'scope',
    'state',
    'code_challenge',
    'code_challenge_method',
    'resource',
] as const;

const PUBLIC_CORS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version',
    'Access-Control-Max-Age': '86400',
};
const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

/** The consent page's view of a validated authorization request. */
export interface ConsentRequest {
    client: {
        id: string;
        name: string;
        /** The host of a metadata document `client_id`: who vouches for the name. Null for a registered client. */
        host: string | null;
        kind: ResolvedClient['kind'];
    };
    redirectUri: string;
    /** Show it: the MCP spec requires the redirect host on the consent screen. */
    redirectHost: string;
    /** Warn: any local process can claim a loopback redirect. */
    loopbackRedirect: boolean;
    /** `required` scopes are granted whatever the person unticks; the page shows them locked. */
    scopes: Array<{ name: string; description: string; required: boolean }>;
    resource: string;
    organizations: Array<{ id: string; name: string }>;
}

export interface OAuthServer<Env> {
    /** The token's subject, or null when it is unknown, expired, revoked, another app's, or (with `origin`) bound to another resource. */
    verify(env: Env, token: string | null | undefined, origin?: string): Promise<VerifiedToken | null>;
    /** Whether a bearer value has this server's access token shape. Cheap; no lookup. */
    isToken(token: string | null | undefined): boolean;
    /** The `WWW-Authenticate` value for a 401 (or, with `insufficient_scope`, a 403) at the resource. */
    challenge(origin: string, error?: 'invalid_token' | 'insufficient_scope'): string;
    /** `${origin}${resourcePath}`: the resource every token is bound to. */
    resourceFor(origin: string): string;
    authorizationServerMetadata(origin: string): Record<string, unknown>;
    protectedResourceMetadata(origin: string): Record<string, unknown>;
    /** The two mounts: `/.well-known` (no database) and `basePath`. */
    routes(): RouteContribution<Env>[];
    /**
     * Disconnect everything one person connected: their access and refresh tokens stop working and their unused
     * codes no longer exchange. Call it when the password is reset or changed. Returns how many token pairs it revoked.
     */
    revokeAllForUser(env: Env, userId: string, via: 'password-reset' | 'password-change'): Promise<number>;
    /** Delete expired codes and token pairs whose refresh period ended more than a day ago. */
    prune(env: Env): Promise<{ codes: number; tokens: number }>;
}

/**
 * A request the server refuses but could report to the client (the client and its redirect URI
 * are real). The consent page shows it and lets the person choose to go back: nothing leaves
 * this origin before a click.
 */
export interface ConsentRefusal {
    message: string;
    returnTo: string;
    returnHost: string;
}

type Checked<T> = { ok: true; value: T } | { ok: false; response: Response; refusal?: ConsentRefusal };

interface AuthorizeRequest {
    client: ResolvedClient;
    redirectUri: string;
    state: string | null;
    scopes: string[];
    resource: string;
    codeChallenge: string;
}

function unique<T>(items: T[]): T[] {
    return [...new Set(items)];
}

function originOf(value: string): string {
    return new URL(value).origin;
}

/**
 * RFC 8707 resource comparison. Scheme and host compare case-insensitively (the URL parser
 * lowercases them), one trailing slash is ignored, a fragment is never valid.
 */
function normalizeResource(raw: string): string | null {
    try {
        const url = new URL(raw);
        if (url.hash || raw.includes('#')) return null;
        const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : '';
        return `${url.protocol}//${url.host}${path}${url.search}`;
    } catch {
        return null;
    }
}

function sameResource(a: string, b: string): boolean {
    const left = normalizeResource(a);
    return left !== null && left === normalizeResource(b);
}

/**
 * Read a body as text, refusing anything over the cap. The cap is in bytes and is applied while
 * reading: these endpoints take no credentials, so an oversized body is never buffered whole.
 */
async function readBody(request: Request): Promise<string | null> {
    return readCapped(request, MAX_BODY_BYTES).catch(() => null);
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
    const text = await readBody(request);
    if (text === null) return null;
    try {
        const parsed = JSON.parse(text) as unknown;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

/** A form body (RFC 6749 3.2), with no parameter given twice. */
async function readForm(request: Request): Promise<URLSearchParams | 'duplicate' | null> {
    const type = request.headers.get('content-type') ?? '';
    if (!type.toLowerCase().startsWith('application/x-www-form-urlencoded')) return null;
    const text = await readBody(request);
    if (text === null) return null;
    const form = new URLSearchParams(text);
    for (const key of new Set(form.keys())) if (form.getAll(key).length > 1) return 'duplicate';
    return form;
}

/** RFC 6749 5.2 error, CORS-open and never cached. */
function oauthError(error: string, description: string, status = 400): Response {
    const headers: Record<string, string> = { ...PUBLIC_CORS, ...NO_STORE };
    if (status === 401) headers['WWW-Authenticate'] = 'Basic realm="oauth"';
    return jsonResponse({ error, error_description: description }, status, { headers });
}

function publicJson(body: unknown, status = 200, extra: Record<string, string> = NO_STORE): Response {
    return jsonResponse(body, status, { headers: { ...PUBLIC_CORS, ...extra } });
}

/** Build the OAuth server for an app. One per app, in its package composition. */
export function createOAuthServer<Env = unknown>(options: OAuthServerOptions<Env>): OAuthServer<Env> {
    const scopes = options.scopes ?? DEFAULT_SCOPES;
    const supported = Object.keys(scopes);
    const defaultScopes = options.defaultScopes ?? ['read'];
    const requiredScopes = unique(options.requiredScopes ?? defaultScopes);
    const resourcePath = options.resourcePath ?? '/api/mcp';
    const consentPath = options.consentPath ?? '/oauth/authorize';
    const basePath = options.basePath ?? '/api/oauth';
    const accessTtl = options.accessTokenTtl ?? 3600;
    const refreshTtl = options.refreshTokenTtl ?? 30 * 24 * 3600;
    const codeTtl = options.codeTtl ?? 60;
    const accessPrefix = options.accessTokenPrefix ?? 'oat_';
    const refreshPrefix = options.refreshTokenPrefix ?? 'ort_';
    const useMetadataDocuments = options.clientMetadataDocuments !== false;
    const useRegistration = options.dynamicRegistration !== false;
    const now = options.now ?? Date.now;
    const random = options.random ?? randomBytes;
    const fetchDocument = createMetadataDocumentFetcher(options.fetch ?? ((input, init) => fetch(input, init)), now);
    const accessShape = new RegExp(
        `^${accessPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[A-Za-z0-9]{${TOKEN_LENGTH}}$`,
    );

    if (defaultScopes.some((scope) => !supported.includes(scope))) {
        throw new Error('[oauth-server] defaultScopes must be a subset of scopes');
    }
    if (requiredScopes.some((scope) => !supported.includes(scope))) {
        throw new Error('[oauth-server] requiredScopes must be a subset of scopes');
    }
    if (!resourcePath.startsWith('/') || !consentPath.startsWith('/') || !basePath.startsWith('/')) {
        throw new Error('[oauth-server] resourcePath, consentPath and basePath must start with "/"');
    }

    const resourceFor = (origin: string) => `${originOf(origin)}${resourcePath}`;
    const metadataUrlFor = (origin: string) =>
        `${originOf(origin)}/.well-known/oauth-protected-resource${resourcePath}`;

    async function emit(env: Env, event: OAuthEvent): Promise<void> {
        try {
            await options.onEvent?.(env, event);
        } catch (error) {
            console.error(
                JSON.stringify({ event: 'oauth_event_hook_failed', type: event.type, error: redactErrorForLog(error) }),
            );
        }
    }

    async function limited(env: Env, key: OAuthRateLimitKey, request: Request): Promise<Response | null> {
        return (await options.rateLimit?.(env, key, request)) ?? null;
    }

    /** Requested scopes, `offline_access` dropped (refresh tokens are always issued), or null when one is unsupported. */
    function parseScopes(raw: string | null, fallback: string[]): string[] | null {
        const requested = (raw ?? '').split(/\s+/).filter((scope) => scope && scope !== 'offline_access');
        if (!requested.length) return fallback.slice();
        return requested.every((scope) => supported.includes(scope)) ? unique(requested) : null;
    }

    async function resolveClient(appId: string, clientId: string): Promise<ResolvedClient | null> {
        if (clientId.startsWith('https://')) {
            return useMetadataDocuments && isMetadataDocumentUrl(clientId) ? fetchDocument(clientId) : null;
        }
        if (!useRegistration || clientId.length > 64) return null;
        const row = await OAuthClient.findForApp(appId, clientId);
        return row
            ? { clientId, clientName: row.clientName, redirectUris: row.redirectUris, kind: 'registered' }
            : null;
    }

    /** A registered client whose row was deleted. A metadata document has no row, so nothing here can remove it. */
    async function clientIsGone(appId: string, clientId: string): Promise<boolean> {
        return !clientId.startsWith('https://') && !(await OAuthClient.findForApp(appId, clientId));
    }

    /** The redirect back to the client (RFC 6749 4.1.2), with `iss` (RFC 9207) on success and error alike. */
    function redirectUrl(
        redirectUri: string,
        origin: string,
        params: Record<string, string | null | undefined>,
    ): string {
        const url = new URL(redirectUri);
        for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
        url.searchParams.set('iss', originOf(origin));
        return url.toString();
    }

    function redirectTo(
        redirectUri: string,
        origin: string,
        params: Record<string, string | null | undefined>,
    ): Response {
        return jsonResponse({ data: { redirectTo: redirectUrl(redirectUri, origin, params) } }, 200, {
            headers: NO_STORE,
        });
    }

    /**
     * Validate an authorization request. Until the client and its redirect URI check out, every
     * failure is JSON for the consent page and nothing is redirected; after that, a failure
     * carries the error redirect back to the client (RFC 6749 4.1.2.1). The decision post sends
     * the browser there, because the person has just clicked. The page's first read does not:
     * anyone can register a client, so a redirect with no click would make this origin an open
     * redirector (RFC 9700 4.11.2). That read gets the `refusal` to show instead.
     */
    async function checkAuthorize(
        appId: string,
        params: URLSearchParams,
        origin: string,
    ): Promise<Checked<AuthorizeRequest>> {
        const refuse = (message: string, code: string) =>
            ({ ok: false, response: errorResponse(message, 400, { code }) }) as const;
        for (const key of AUTHORIZE_PARAMS) {
            if (params.getAll(key).length > 1) return refuse(`${key} is given more than once`, 'INVALID_REQUEST');
        }
        const clientId = params.get('client_id');
        if (!clientId) return refuse('client_id is required', 'INVALID_CLIENT');
        const client = await resolveClient(appId, clientId);
        if (!client)
            return refuse('This app is not registered here, or its metadata could not be read', 'INVALID_CLIENT');
        const redirectUri = params.get('redirect_uri');
        if (
            !redirectUri ||
            !checkRedirectUri(redirectUri).ok ||
            !client.redirectUris.some((registered) => redirectUriMatches(registered, redirectUri))
        ) {
            return refuse('The redirect_uri is not registered for this app', 'INVALID_REDIRECT_URI');
        }

        const rawState = params.get('state');
        const state = rawState && rawState.length <= MAX_STATE_LENGTH ? rawState : null;
        const fail = (error: string, description: string) => {
            const returnTo = redirectUrl(redirectUri, origin, { error, error_description: description, state });
            return {
                ok: false,
                response: jsonResponse({ data: { redirectTo: returnTo } }, 200, { headers: NO_STORE }),
                refusal: { message: description, returnTo, returnHost: new URL(redirectUri).host },
            } as const;
        };
        if (rawState && !state) return fail('invalid_request', 'state is too long');
        if (params.get('response_type') !== 'code')
            return fail('unsupported_response_type', 'Only response_type=code is supported');
        const codeChallenge = params.get('code_challenge');
        if (!codeChallenge) return fail('invalid_request', 'code_challenge is required (PKCE)');
        if (params.get('code_challenge_method') !== 'S256')
            return fail('invalid_request', 'code_challenge_method must be S256');
        if (!CODE_CHALLENGE_RE.test(codeChallenge)) return fail('invalid_request', 'code_challenge is malformed');
        const requested = parseScopes(params.get('scope'), defaultScopes);
        if (!requested) return fail('invalid_scope', `Supported scopes: ${supported.join(' ')}`);
        const resource = params.get('resource');
        const expected = resourceFor(origin);
        if (resource !== null && !sameResource(resource, expected)) {
            return fail('invalid_target', `The only resource here is ${expected}`);
        }
        return {
            ok: true,
            // The required scopes ride along whatever was asked for: a grant without them would
            // produce a token the resource refuses outright, a reconnect loop for the client.
            value: {
                client,
                redirectUri,
                state,
                scopes: unique([...requiredScopes, ...requested]),
                resource: expected,
                codeChallenge,
            },
        };
    }

    function organizationsOf(session: OAuthSession) {
        return session.organizations.filter((org) => org && org.id && org.id !== SYSTEM_ORGANIZATION);
    }

    /**
     * Session endpoints: the app's session or a 401. A request carrying an Authorization header
     * is refused outright, so no bearer token (an API key, an access token) ever acts here.
     */
    async function sessionFor(c: Ctx<Env>): Promise<OAuthSession | Response> {
        const unauthorized = errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
        if (c.req.headers.has('authorization')) return unauthorized;
        return (await options.resolveSession(c.req, c.env)) ?? unauthorized;
    }

    async function issuePair(grant: TokenGrant): Promise<Response> {
        const access = `${accessPrefix}${randomToken(TOKEN_LENGTH, random)}`;
        const refresh = `${refreshPrefix}${randomToken(TOKEN_LENGTH, random)}`;
        const at = now();
        await OAuthToken.issue(
            grant,
            { accessHash: await sha256Hex(access), refreshHash: await sha256Hex(refresh) },
            { createdAt: at, accessExpiresAt: at + accessTtl * 1000, refreshExpiresAt: at + refreshTtl * 1000 },
        );
        return publicJson({
            access_token: access,
            token_type: 'Bearer',
            expires_in: accessTtl,
            refresh_token: refresh,
            scope: grant.scopes.join(' '),
        });
    }

    async function exchangeCode(env: Env, appId: string, form: URLSearchParams, clientId: string): Promise<Response> {
        const code = form.get('code');
        const redirectUri = form.get('redirect_uri');
        const verifier = form.get('code_verifier');
        if (!code || !redirectUri || !verifier) {
            return oauthError('invalid_request', 'code, redirect_uri and code_verifier are required');
        }
        const row = await OAuthCode.findByHash(appId, await sha256Hex(code));
        if (!row) return oauthError('invalid_grant', 'The code is not valid');
        const grant = row.toView();
        const reuse = async () => {
            // RFC 6749 4.1.2: a code used twice revokes what it already issued. The stamp comes
            // first, so an exchange that won the race but has not inserted yet sees it afterwards.
            await OAuthCode.markReused(grant.id, appId, now());
            const revoked = await OAuthToken.revokeFamily(appId, grant.id, now());
            await emit(env, {
                type: 'code.reuse',
                appId,
                clientId: grant.clientId,
                userId: grant.userId,
                organizationId: grant.organizationId,
                familyId: grant.id,
                revoked,
            });
            return oauthError('invalid_grant', 'The code was already used');
        };
        // Before the reuse check: the caller must prove the exchange is the client's own, with
        // the client id, the redirect and ABOVE ALL the PKCE verifier. The client id is public
        // and a used code may sit in a browser history or an access log, so without this order
        // anyone could post a spent code and junk, and revoke a person's connection. A replay
        // that carries the right verifier is the real theft signal and still revokes, even late.
        if (grant.clientId !== clientId) return oauthError('invalid_grant', 'The code was issued to another client');
        if (grant.redirectUri !== redirectUri)
            return oauthError('invalid_grant', 'redirect_uri does not match the authorization request');
        if (!CODE_VERIFIER_RE.test(verifier) || (await pkceS256(verifier)) !== grant.codeChallenge) {
            return oauthError('invalid_grant', 'PKCE verification failed');
        }
        if (await clientIsGone(appId, clientId)) return oauthError('invalid_client', 'The client is not registered');
        if (grant.usedAt !== null) return reuse();
        if (grant.expiresAt <= now()) return oauthError('invalid_grant', 'The code has expired');
        const resource = form.get('resource');
        if (resource !== null && !sameResource(resource, grant.resource)) {
            return oauthError('invalid_target', 'resource does not match the authorization request');
        }
        // The guarded write: only one exchange of this code changes the row.
        const withdrawn = () => oauthError('invalid_grant', 'The code was withdrawn');
        if (!(await OAuthCode.markUsed(grant.id, appId, now()))) {
            return (await OAuthCode.fateOf(grant.id, appId)) === 'withdrawn' ? withdrawn() : reuse();
        }
        const response = await issuePair({
            appId,
            familyId: grant.id,
            clientId: grant.clientId,
            clientName: grant.clientName,
            userId: grant.userId,
            organizationId: grant.organizationId,
            scopes: grant.scopes,
            resource: grant.resource,
        });
        // A reuse, a disconnect or a password reset that landed between our guarded write and the insert could not
        // revoke this pair.
        const fate = await OAuthCode.fateOf(grant.id, appId);
        if (fate) {
            await OAuthToken.revokeFamily(appId, grant.id, now());
            return fate === 'withdrawn' ? withdrawn() : oauthError('invalid_grant', 'The code was already used');
        }
        await emit(env, {
            type: 'token.issued',
            appId,
            clientId: grant.clientId,
            userId: grant.userId,
            organizationId: grant.organizationId,
            familyId: grant.id,
            scopes: grant.scopes,
        });
        return response;
    }

    async function refresh(env: Env, appId: string, form: URLSearchParams, clientId: string): Promise<Response> {
        const presented = form.get('refresh_token');
        if (!presented) return oauthError('invalid_request', 'refresh_token is required');
        const row = presented.startsWith(refreshPrefix)
            ? await OAuthToken.findByRefreshHash(appId, await sha256Hex(presented))
            : null;
        if (!row) return oauthError('invalid_grant', 'The refresh token is not valid');
        const token = row.toView();
        if (token.clientId !== clientId)
            return oauthError('invalid_grant', 'The refresh token was issued to another client');
        if (await clientIsGone(appId, clientId)) return oauthError('invalid_client', 'The client is not registered');
        const reuse = async () => {
            // A rotated refresh token came back: someone holds a copy. Revoke the whole family.
            const revoked = await OAuthToken.revokeFamily(appId, token.familyId, now());
            await emit(env, {
                type: 'token.refresh_reuse',
                appId,
                clientId: token.clientId,
                userId: token.userId,
                organizationId: token.organizationId,
                familyId: token.familyId,
                revoked,
            });
            return oauthError('invalid_grant', 'The refresh token was already used');
        };
        if (token.revokedAt !== null) return oauthError('invalid_grant', 'The refresh token has been revoked');
        if (token.rotatedAt !== null) return reuse();
        if (token.refreshExpiresAt <= now()) return oauthError('invalid_grant', 'The refresh token has expired');
        // RFC 6749 6: a refresh may ask for less, never more. The new pair keeps the original
        // grant (the refresh token's scope must not change), and `scope` in the response says so.
        const requested = parseScopes(form.get('scope'), token.scopes);
        if (!requested || requested.some((scope) => !token.scopes.includes(scope))) {
            return oauthError('invalid_scope', 'A refresh cannot add scopes');
        }
        const resource = form.get('resource');
        if (resource !== null && !sameResource(resource, token.resource)) {
            return oauthError('invalid_target', 'resource does not match the original grant');
        }
        // The guarded write: of two refreshes with this token only one rotates it.
        if (!(await OAuthToken.markRotated(token.id, appId, now()))) return reuse();
        const response = await issuePair({
            appId,
            familyId: token.familyId,
            clientId: token.clientId,
            clientName: token.clientName,
            userId: token.userId,
            organizationId: token.organizationId,
            scopes: token.scopes,
            resource: token.resource,
        });
        // A reuse that landed between our guarded write and the insert revoked the parent but
        // could not reach this new pair.
        if (await OAuthToken.isRevoked(token.id, appId)) {
            await OAuthToken.revokeFamily(appId, token.familyId, now());
            return oauthError('invalid_grant', 'The refresh token was already used');
        }
        await emit(env, {
            type: 'token.refreshed',
            appId,
            clientId: token.clientId,
            userId: token.userId,
            organizationId: token.organizationId,
            familyId: token.familyId,
        });
        return response;
    }

    /** Public clients only: a client secret, an assertion or Basic auth means a client we did not register. */
    function refuseClientCredentials(request: Request, form: URLSearchParams): Response | null {
        if (request.headers.has('authorization') || form.has('client_secret') || form.has('client_assertion')) {
            return oauthError('invalid_client', 'Clients here are public: use PKCE, no client secret', 401);
        }
        return null;
    }

    function wellKnownRouter(): Router<Env> {
        const router = new Router<Env>();
        const serve = (build: (origin: string) => Record<string, unknown>) => (c: Ctx<Env>) =>
            publicJson(build(c.url.origin), 200, { 'Cache-Control': 'public, max-age=300' });
        const preflight = () => new Response(null, { status: 204, headers: PUBLIC_CORS });
        const paths = ['/oauth-protected-resource', `/oauth-protected-resource${resourcePath}`];
        router.get('/oauth-authorization-server', serve(server.authorizationServerMetadata));
        router.options('/oauth-authorization-server', preflight);
        for (const path of unique(paths)) {
            router.get(path, serve(server.protectedResourceMetadata));
            router.options(path, preflight);
        }
        return router;
    }

    function apiRouter(): Router<Env> {
        const router = new Router<Env>();
        const preflight = () => new Response(null, { status: 204, headers: PUBLIC_CORS });

        if (useRegistration) {
            router.options('/register', preflight);
            router.post('/register', async (c) => {
                const refused = await limited(c.env, 'register', c.req);
                if (refused) return withHeaders(refused, PUBLIC_CORS);
                const body = await readJsonObject(c.req);
                if (!body) return oauthError('invalid_client_metadata', 'The body must be a JSON object');
                const checked = validateRegistration(body);
                if (!checked.ok) return oauthError(checked.error, checked.description);
                const clientId = `oc_${randomToken(32, random)}`;
                const row = await OAuthClient.register(
                    options.appId(c.env),
                    clientId,
                    checked.clientName,
                    checked.redirectUris,
                );
                return publicJson(
                    {
                        client_id: clientId,
                        client_id_issued_at: Math.floor(Number(row.get('createdAt') ?? now()) / 1000),
                        client_name: checked.clientName,
                        redirect_uris: checked.redirectUris,
                        grant_types: ['authorization_code', 'refresh_token'],
                        response_types: ['code'],
                        token_endpoint_auth_method: 'none',
                    },
                    201,
                );
            });
        }

        router.options('/token', preflight);
        router.post('/token', async (c) => {
            const refused = await limited(c.env, 'token', c.req);
            if (refused) return withHeaders(refused, PUBLIC_CORS);
            const form = await readForm(c.req);
            if (form === 'duplicate') return oauthError('invalid_request', 'A parameter is given more than once');
            if (!form) return oauthError('invalid_request', 'The body must be application/x-www-form-urlencoded');
            const credentials = refuseClientCredentials(c.req, form);
            if (credentials) return credentials;
            const clientId = form.get('client_id');
            if (!clientId) return oauthError('invalid_request', 'client_id is required');
            const resource = form.get('resource');
            if (resource !== null && !sameResource(resource, resourceFor(c.url.origin))) {
                return oauthError('invalid_target', `The only resource here is ${resourceFor(c.url.origin)}`);
            }
            const appId = options.appId(c.env);
            const grantType = form.get('grant_type');
            if (grantType === 'authorization_code') return exchangeCode(c.env, appId, form, clientId);
            if (grantType === 'refresh_token') return refresh(c.env, appId, form, clientId);
            return oauthError('unsupported_grant_type', 'Supported: authorization_code, refresh_token');
        });

        router.options('/revoke', preflight);
        router.post('/revoke', async (c) => {
            const refused = await limited(c.env, 'revoke', c.req);
            if (refused) return withHeaders(refused, PUBLIC_CORS);
            const form = await readForm(c.req);
            if (form === 'duplicate') return oauthError('invalid_request', 'A parameter is given more than once');
            if (!form) return oauthError('invalid_request', 'The body must be application/x-www-form-urlencoded');
            const credentials = refuseClientCredentials(c.req, form);
            if (credentials) return credentials;
            const presented = form.get('token');
            const clientId = form.get('client_id');
            if (!presented || !clientId) return oauthError('invalid_request', 'token and client_id are required');
            const appId = options.appId(c.env);
            const hash = await sha256Hex(presented);
            const row = presented.startsWith(refreshPrefix)
                ? await OAuthToken.findByRefreshHash(appId, hash)
                : server.isToken(presented)
                  ? await OAuthToken.findByAccessHash(appId, hash)
                  : null;
            const token = row?.toView();
            // RFC 7009 2.2: an unknown token is not an error. Only the client it was issued to may revoke it.
            if (token && token.clientId === clientId) {
                const revoked = await OAuthToken.revokeFamily(appId, token.familyId, now());
                if (revoked) {
                    await emit(c.env, {
                        type: 'token.revoked',
                        appId,
                        clientId,
                        userId: token.userId,
                        via: 'client',
                        revoked,
                    });
                }
            }
            return new Response(null, { status: 200, headers: { ...PUBLIC_CORS, ...NO_STORE } });
        });

        // ── Session endpoints: the app's consent page and connected apps page ──

        router.get('/authorize/request', async (c) => {
            const session = await sessionFor(c);
            if (session instanceof Response) return session;
            const refused = await limited(c.env, 'authorize', c.req);
            if (refused) return refused;
            const checked = await checkAuthorize(options.appId(c.env), c.url.searchParams, c.url.origin);
            if (!checked.ok) {
                // Shown, never followed: the page offers the way back and the person clicks it.
                return checked.refusal
                    ? jsonResponse({ data: { refused: checked.refusal } }, 200, { headers: NO_STORE })
                    : checked.response;
            }
            const organizations = organizationsOf(session);
            if (!organizations.length) {
                return errorResponse('You need to belong to an organization to connect an app', 403, {
                    code: 'NO_ORGANIZATION',
                });
            }
            const { client, redirectUri, scopes: requested, resource } = checked.value;
            const consent: ConsentRequest = {
                client: {
                    id: client.clientId,
                    name: client.clientName,
                    host: client.kind === 'metadata-document' ? new URL(client.clientId).host : null,
                    kind: client.kind,
                },
                redirectUri,
                redirectHost: new URL(redirectUri).host,
                loopbackRedirect: isLoopbackRedirect(redirectUri),
                scopes: requested.map((name) => ({
                    name,
                    description: scopes[name],
                    required: requiredScopes.includes(name),
                })),
                resource,
                organizations: organizations.map(({ id, name }) => ({ id, name })),
            };
            return jsonResponse({ data: consent }, 200, { headers: NO_STORE });
        });

        router.post('/authorize', async (c) => {
            const session = await sessionFor(c);
            if (session instanceof Response) return session;
            const body = await readJsonObject(c.req);
            if (!body) return errorResponse('The body must be a JSON object', 400, { code: 'VALIDATION_ERROR' });
            const csrf = await options.verifyConsent(c.req, c.env, body);
            if (csrf) return csrf;
            const refused = await limited(c.env, 'authorize', c.req);
            if (refused) return refused;
            // Everything the page echoes back is validated again; nothing it says is trusted.
            const params = new URLSearchParams();
            for (const key of AUTHORIZE_PARAMS) if (typeof body[key] === 'string') params.set(key, body[key] as string);
            const appId = options.appId(c.env);
            const checked = await checkAuthorize(appId, params, c.url.origin);
            if (!checked.ok) return checked.response;
            const request = checked.value;
            if (body.approve !== true) {
                return redirectTo(request.redirectUri, c.url.origin, {
                    error: 'access_denied',
                    error_description: 'The request was declined',
                    state: request.state,
                });
            }
            const organizationId = typeof body.organizationId === 'string' ? body.organizationId : '';
            if (!organizationsOf(session).some((org) => org.id === organizationId)) {
                return errorResponse('Choose one of your organizations', 400, { code: 'INVALID_ORGANIZATION' });
            }
            let granted = request.scopes;
            if (body.grantedScopes !== undefined) {
                const narrowed = Array.isArray(body.grantedScopes) ? body.grantedScopes : [];
                if (
                    !narrowed.length ||
                    narrowed.some((scope) => typeof scope !== 'string' || !request.scopes.includes(scope))
                ) {
                    return errorResponse('grantedScopes must be a non-empty subset of the requested scopes', 400, {
                        code: 'INVALID_SCOPE',
                    });
                }
                // The person narrows, the required scopes stay: the page shows them as not optional.
                granted = unique([...requiredScopes, ...(narrowed as string[])]);
            }
            const code = randomToken(TOKEN_LENGTH, random);
            const issued = await OAuthCode.issue(
                {
                    appId,
                    clientId: request.client.clientId,
                    clientName: request.client.clientName,
                    redirectUri: request.redirectUri,
                    codeChallenge: request.codeChallenge,
                    scopes: granted,
                    resource: request.resource,
                    userId: session.userId,
                    organizationId,
                },
                await sha256Hex(code),
                now() + codeTtl * 1000,
            );
            // Reading the body and the client's metadata document take as long as somebody else likes. Whoever was
            // signed out or left the organization meanwhile gives no consent: a revocation of everything they granted
            // has either seen this row or happened before the question is asked again.
            const still = await sessionFor(c);
            if (
                still instanceof Response ||
                still.userId !== session.userId ||
                !organizationsOf(still).some((org) => org.id === organizationId)
            ) {
                await OAuthCode.delete(String(issued.get('id')));
                return errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
            }
            return redirectTo(request.redirectUri, c.url.origin, { code, state: request.state });
        });

        router.get('/connections', async (c) => {
            const session = await sessionFor(c);
            if (session instanceof Response) return session;
            const tokens = await OAuthToken.liveForUser(options.appId(c.env), session.userId, now());
            const byClient = new Map<string, OAuthConnection>();
            for (const token of tokens) {
                const entry = byClient.get(token.clientId) ?? {
                    clientId: token.clientId,
                    clientName: token.clientName,
                    organizationIds: [],
                    scopes: [],
                    connectedAt: token.createdAt,
                    lastIssuedAt: token.createdAt,
                };
                entry.organizationIds = unique([...entry.organizationIds, token.organizationId]);
                entry.scopes = unique([...entry.scopes, ...token.scopes]);
                entry.connectedAt = Math.min(entry.connectedAt, token.createdAt);
                entry.lastIssuedAt = Math.max(entry.lastIssuedAt, token.createdAt);
                byClient.set(token.clientId, entry);
            }
            return jsonResponse({ data: [...byClient.values()] }, 200, { headers: NO_STORE });
        });

        router.delete('/connections/:clientId', async (c) => {
            const session = await sessionFor(c);
            if (session instanceof Response) return session;
            const appId = options.appId(c.env);
            // Codes first: an exchange that inserts its tokens after the revocation then finds its code gone.
            const codes = await OAuthCode.withdraw(appId, session.userId, c.params.clientId);
            const revoked = await OAuthToken.revokeForClient(appId, session.userId, c.params.clientId, now());
            if (!codes && !revoked) return errorResponse('Not found', 404, { code: 'NOT_FOUND' });
            await emit(c.env, {
                type: 'token.revoked',
                appId,
                clientId: c.params.clientId,
                userId: session.userId,
                via: 'connections',
                revoked,
            });
            return jsonResponse({ data: { revoked } }, 200, { headers: NO_STORE });
        });

        return router;
    }

    const server: OAuthServer<Env> = {
        async verify(env, token, origin) {
            if (!server.isToken(token)) return null;
            const appId = options.appId(env);
            const row = await OAuthToken.findByAccessHash(appId, await sha256Hex(token as string));
            if (!row) return null;
            const view = row.toView();
            if (view.appId !== appId || view.revokedAt !== null || view.accessExpiresAt <= now()) return null;
            if (origin !== undefined && !sameResource(view.resource, resourceFor(origin))) return null;
            return {
                userId: view.userId,
                organizationId: view.organizationId,
                appId: view.appId,
                scopes: view.scopes,
                clientId: view.clientId,
                tokenId: view.id,
                resource: view.resource,
                expiresAt: view.accessExpiresAt,
            };
        },

        isToken(token) {
            return typeof token === 'string' && accessShape.test(token);
        },

        challenge(origin, error) {
            const parts = [`resource_metadata="${metadataUrlFor(origin)}"`, `scope="${supported.join(' ')}"`];
            if (error) parts.unshift(`error="${error}"`);
            return `Bearer ${parts.join(', ')}`;
        },

        resourceFor,

        authorizationServerMetadata(origin) {
            const issuer = originOf(origin);
            return {
                issuer,
                authorization_endpoint: `${issuer}${consentPath}`,
                token_endpoint: `${issuer}${basePath}/token`,
                ...(useRegistration ? { registration_endpoint: `${issuer}${basePath}/register` } : {}),
                revocation_endpoint: `${issuer}${basePath}/revoke`,
                scopes_supported: supported,
                response_types_supported: ['code'],
                response_modes_supported: ['query'],
                grant_types_supported: ['authorization_code', 'refresh_token'],
                token_endpoint_auth_methods_supported: ['none'],
                revocation_endpoint_auth_methods_supported: ['none'],
                code_challenge_methods_supported: ['S256'],
                client_id_metadata_document_supported: useMetadataDocuments,
                authorization_response_iss_parameter_supported: true,
            };
        },

        protectedResourceMetadata(origin) {
            return {
                resource: resourceFor(origin),
                authorization_servers: [originOf(origin)],
                scopes_supported: supported,
                bearer_methods_supported: ['header'],
                ...(options.resourceName ? { resource_name: options.resourceName } : {}),
            };
        },

        routes() {
            return [
                { basePath: '/.well-known', build: wellKnownRouter },
                { basePath, build: apiRouter },
            ];
        },

        async revokeAllForUser(env, userId, via) {
            if (!userId) return 0;
            const appId = options.appId(env);
            // Codes first, as when one app is disconnected.
            await OAuthCode.withdraw(appId, userId);
            const byClient = await OAuthToken.revokeForUser(appId, userId, now());
            let total = 0;
            for (const [clientId, revoked] of byClient) {
                total += revoked;
                await emit(env, { type: 'token.revoked', appId, clientId, userId, via, revoked });
            }
            return total;
        },

        async prune(env) {
            const appId = options.appId(env);
            const before = now() - 24 * 3600 * 1000;
            return {
                codes: await OAuthCode.pruneExpired(appId, before),
                tokens: await OAuthToken.pruneExpired(appId, before),
            };
        },
    };
    return server;
}
