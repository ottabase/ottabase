// ============================================================
// Who is asking: registered clients, Client ID Metadata Documents, redirect URIs
// ============================================================
// Two ways a client gets a `client_id`, both public clients (no secret, PKCE instead):
//   - a Client ID Metadata Document: the `client_id` is an https URL serving the client's
//     metadata, fetched here when the client asks (Claude, ChatGPT, Claude Code);
//   - RFC 7591 registration: the client posts its metadata and gets an id (Cursor, the MCP SDK
//     without a metadata URL).
// ============================================================

import { assertPublicHttpsUrl, OutboundUrlError } from '@ottabase/utils/outbound-url';

/** A client as the consent and token logic sees it, however it was identified. */
export interface ResolvedClient {
    clientId: string;
    clientName: string;
    redirectUris: string[];
    kind: 'metadata-document' | 'registered';
}

export const MAX_REDIRECT_URIS = 10;
export const MAX_REDIRECT_URI_LENGTH = 2000;
export const MAX_CLIENT_NAME_LENGTH = 100;
/** draft-ietf-oauth-client-id-metadata-document 6.6 recommends 5 kilobytes. */
export const MAX_METADATA_DOCUMENT_BYTES = 5 * 1024;
const METADATA_FETCH_TIMEOUT_MS = 5_000;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

type RedirectCheck = { ok: true; uri: string } | { ok: false; reason: string; foreignScheme?: boolean };

/**
 * Is this a redirect URI we will ever send a person to? https anywhere, or http on a loopback
 * host (RFC 8252 7.3; the MCP spec: "either localhost or use HTTPS"). No fragment (RFC 6749
 * 3.1.2), no credentials, bounded length. `foreignScheme` marks a non-http scheme
 * (`cursor://...`), which registration drops instead of refusing the whole client.
 */
export function checkRedirectUri(raw: unknown): RedirectCheck {
    if (typeof raw !== 'string' || !raw) return { ok: false, reason: 'a redirect URI must be a non-empty string' };
    if (raw.length > MAX_REDIRECT_URI_LENGTH) return { ok: false, reason: 'a redirect URI is too long' };
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return { ok: false, reason: 'a redirect URI must be an absolute URL' };
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return {
            ok: false,
            reason: 'a redirect URI must use https, or http on a loopback address',
            foreignScheme: true,
        };
    }
    if (raw.includes('#')) return { ok: false, reason: 'a redirect URI must not contain a fragment' };
    if (url.username || url.password) return { ok: false, reason: 'a redirect URI must not contain credentials' };
    if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) {
        return { ok: false, reason: 'http redirect URIs are allowed only on a loopback address' };
    }
    return { ok: true, uri: raw };
}

export function isLoopbackRedirect(uri: string): boolean {
    try {
        const url = new URL(uri);
        return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
    } catch {
        return false;
    }
}

/**
 * Does the requested redirect URI match a registered one? Exact string comparison, with one
 * exception: for http on a loopback host the port is ignored, because a native client binds an
 * ephemeral port at run time (RFC 8252 7.3 for the IP literals; Claude Code also declares
 * `http://localhost/callback`, so the same rule covers `localhost`). Scheme, host, path and
 * query must still be identical.
 */
export function redirectUriMatches(registered: string, requested: string): boolean {
    if (registered === requested) return true;
    if (!isLoopbackRedirect(registered) || !isLoopbackRedirect(requested)) return false;
    const a = new URL(registered);
    const b = new URL(requested);
    return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export type RegistrationResult =
    | { ok: true; clientName: string; redirectUris: string[] }
    | { ok: false; error: 'invalid_redirect_uri' | 'invalid_client_metadata'; description: string };

function cleanName(raw: unknown): string | null | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') return null;
    // Control and format characters go (direction overrides, zero-width marks): the name is
    // shown on the consent page, and must read the way it is stored.
    const name = raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
    if (!name || name.length > MAX_CLIENT_NAME_LENGTH) return null;
    return name;
}

/**
 * Validate an RFC 7591 registration body. Every http(s) redirect URI must pass
 * `checkRedirectUri` or the registration is refused; a URI with another scheme is dropped
 * (RFC 7591 3.2.1 lets the server replace requested metadata, and the response lists what was
 * kept). At least one must remain.
 */
export function validateRegistration(body: Record<string, unknown>): RegistrationResult {
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0) {
        return { ok: false, error: 'invalid_redirect_uri', description: 'redirect_uris is required' };
    }
    if (uris.length > MAX_REDIRECT_URIS) {
        return {
            ok: false,
            error: 'invalid_redirect_uri',
            description: `at most ${MAX_REDIRECT_URIS} redirect URIs`,
        };
    }
    const kept: string[] = [];
    for (const uri of uris) {
        const checked = checkRedirectUri(uri);
        if (checked.ok) {
            if (!kept.includes(checked.uri)) kept.push(checked.uri);
        } else if (!checked.foreignScheme) {
            return { ok: false, error: 'invalid_redirect_uri', description: checked.reason };
        }
    }
    if (!kept.length) {
        return {
            ok: false,
            error: 'invalid_redirect_uri',
            description: 'at least one redirect URI must use https, or http on a loopback address',
        };
    }
    const grantTypes = body.grant_types;
    if (grantTypes !== undefined && (!Array.isArray(grantTypes) || !grantTypes.includes('authorization_code'))) {
        return {
            ok: false,
            error: 'invalid_client_metadata',
            description: 'grant_types must include authorization_code',
        };
    }
    const responseTypes = body.response_types;
    if (responseTypes !== undefined && (!Array.isArray(responseTypes) || !responseTypes.includes('code'))) {
        return { ok: false, error: 'invalid_client_metadata', description: 'response_types must include code' };
    }
    const name = cleanName(body.client_name);
    if (name === null) {
        return {
            ok: false,
            error: 'invalid_client_metadata',
            description: `client_name must be 1 to ${MAX_CLIENT_NAME_LENGTH} characters`,
        };
    }
    return { ok: true, clientName: name ?? new URL(kept[0]).host, redirectUris: kept };
}

// ── Client ID Metadata Documents ─────────────────────────────

/** Shared-secret methods a metadata document must not declare (draft section 4.1). */
const SHARED_SECRET_METHODS = new Set(['client_secret_post', 'client_secret_basic', 'client_secret_jwt']);

/**
 * A `client_id` that names a metadata document: https, a path other than `/`, already in
 * canonical form (so no dot segments, no default port, lowercase host), no fragment, no
 * credentials, and a public host.
 */
export function isMetadataDocumentUrl(clientId: string): boolean {
    if (!clientId.startsWith('https://') || clientId.length > MAX_REDIRECT_URI_LENGTH) return false;
    try {
        const url = new URL(clientId);
        if (url.href !== clientId || url.pathname === '/' || url.hash || url.username || url.password) return false;
        assertPublicHttpsUrl(clientId, 'Client IDs');
        return true;
    } catch (error) {
        if (error instanceof OutboundUrlError || error instanceof TypeError) return false;
        throw error;
    }
}

/**
 * A request or response body as text, or null when it is over `maxBytes`. A declared length
 * over the cap is refused unread; an undeclared one is cut off as soon as it passes the cap.
 */
export async function readCapped(source: Request | Response, maxBytes: number): Promise<string | null> {
    const declared = Number(source.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > maxBytes) return null;
    if (!source.body) return '';
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            return null;
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
}

/** Seconds to keep a document, from its Cache-Control. Errors are never cached (draft 4.4). */
function cacheSeconds(response: Response): number {
    const header = response.headers.get('cache-control') ?? '';
    if (/no-store|no-cache|private/i.test(header)) return 0;
    const maxAge = /max-age=(\d+)/i.exec(header);
    return Math.min(maxAge ? Number(maxAge[1]) : 300, 3600);
}

/** Validate a fetched document against its URL. Null when it is not a usable client. */
export function parseMetadataDocument(clientId: string, document: unknown): ResolvedClient | null {
    if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
    const doc = document as Record<string, unknown>;
    if (doc.client_id !== clientId) return null;
    if ('client_secret' in doc || 'client_secret_expires_at' in doc) return null;
    if (
        typeof doc.token_endpoint_auth_method === 'string' &&
        SHARED_SECRET_METHODS.has(doc.token_endpoint_auth_method)
    ) {
        return null;
    }
    const name = cleanName(doc.client_name);
    if (!name) return null;
    const uris = doc.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS * 2) return null;
    const redirectUris = uris.filter((uri): uri is string => checkRedirectUri(uri).ok);
    if (!redirectUris.length) return null;
    return { clientId, clientName: name, redirectUris, kind: 'metadata-document' };
}

export interface MetadataDocumentFetcher {
    (clientId: string): Promise<ResolvedClient | null>;
}

/**
 * Fetch and validate Client ID Metadata Documents. Never follows a redirect (a 3xx is a
 * failure), gives up after five seconds, reads at most 5 KB, and caches a good document per
 * isolate for its max-age (capped at an hour, five minutes when unstated).
 */
export function createMetadataDocumentFetcher(fetchImpl: typeof fetch, now: () => number): MetadataDocumentFetcher {
    // ponytail: per-isolate Map with oldest-first eviction; move to KV if isolates churn enough that refetching shows up
    const cache = new Map<string, { client: ResolvedClient; until: number }>();
    return async (clientId) => {
        const hit = cache.get(clientId);
        if (hit && hit.until > now()) return hit.client;
        cache.delete(clientId);
        if (!isMetadataDocumentUrl(clientId)) return null;
        let response: Response;
        try {
            response = await fetchImpl(clientId, {
                method: 'GET',
                redirect: 'manual',
                headers: { Accept: 'application/json' },
                signal: AbortSignal.timeout(METADATA_FETCH_TIMEOUT_MS),
            });
        } catch {
            return null;
        }
        if (response.status !== 200) {
            await response.body?.cancel().catch(() => undefined);
            return null;
        }
        const text = await readCapped(response, MAX_METADATA_DOCUMENT_BYTES).catch(() => null);
        if (text === null) return null;
        let document: unknown;
        try {
            document = JSON.parse(text);
        } catch {
            return null;
        }
        const client = parseMetadataDocument(clientId, document);
        const seconds = client ? cacheSeconds(response) : 0;
        if (client && seconds > 0) {
            if (cache.size >= 200) cache.delete(cache.keys().next().value as string);
            cache.set(clientId, { client, until: now() + seconds * 1000 });
        }
        return client;
    };
}
