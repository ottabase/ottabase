import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isMetadataDocumentUrl, parseMetadataDocument } from '../clients';
import {
    authorizeParams,
    authorizeRequest,
    closeDatabase,
    exchange,
    makeServer,
    openDatabase,
    pkcePair,
    authorize,
} from './harness';

beforeEach(openDatabase);
afterEach(closeDatabase);

const CLAUDE_CODE = 'https://claude.ai/oauth/claude-code-client-metadata';
const CHATGPT = 'https://chatgpt.com/oauth/client.json';

// As fetched from the two URLs above (trimmed to the fields that matter).
const DOCUMENTS: Record<string, unknown> = {
    [CLAUDE_CODE]: {
        client_id: CLAUDE_CODE,
        client_name: 'Claude Code',
        redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
    },
    [CHATGPT]: {
        client_id: CHATGPT,
        client_name: 'ChatGPT',
        redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
        grant_types: ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer'],
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
        jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
    },
};

function fakeFetch(overrides: Record<string, () => Response> = {}) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (overrides[url]) return overrides[url]();
        const doc = DOCUMENTS[url];
        return doc
            ? Response.json(doc, { headers: { 'Cache-Control': 'max-age=600' } })
            : new Response('not found', { status: 404 });
    }) as typeof fetch;
    return { impl, calls };
}

describe('Client ID Metadata Documents', () => {
    it('connects Claude Code on an ephemeral loopback port', async () => {
        const { impl, calls } = fakeFetch();
        const h = makeServer({ fetch: impl });
        const { verifier, challenge } = await pkcePair();
        const redirect_uri = 'http://localhost:54123/callback';
        const request = await authorizeRequest(
            h,
            authorizeParams({ client_id: CLAUDE_CODE, redirect_uri, code_challenge: challenge }),
        );
        expect(request.status).toBe(200);
        expect(((await request.json()) as { data: { client: unknown } }).data.client).toEqual({
            id: CLAUDE_CODE,
            name: 'Claude Code',
            host: 'claude.ai',
            kind: 'metadata-document',
        });
        expect(calls[0].init).toMatchObject({ redirect: 'manual' });
        expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
        const { code } = await authorize(h, { client_id: CLAUDE_CODE, redirect_uri, code_challenge: challenge });
        const issued = await exchange(h, { client_id: CLAUDE_CODE, code, redirect_uri, code_verifier: verifier });
        expect(issued.response.status).toBe(200);
        // Cached for its max-age: one fetch for the whole flow.
        expect(calls).toHaveLength(1);
        // A URL client id can be disconnected from the connected apps page.
        const removed = await h.call(
            new Request(`https://app.test/api/oauth/connections/${encodeURIComponent(CLAUDE_CODE)}`, {
                method: 'DELETE',
            }),
        );
        expect(await removed.json()).toEqual({ data: { revoked: 1 } });
        expect(await h.server.verify({ appId: 'app' }, issued.body.access_token)).toBeNull();
    });

    it("accepts ChatGPT's document, which declares private_key_jwt, as a public client", () => {
        expect(parseMetadataDocument(CHATGPT, DOCUMENTS[CHATGPT])).toMatchObject({
            clientName: 'ChatGPT',
            redirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
        });
    });

    it('refuses a document whose client_id differs, that declares a secret, or that lists no usable redirect', () => {
        const base = DOCUMENTS[CLAUDE_CODE] as Record<string, unknown>;
        expect(parseMetadataDocument(CLAUDE_CODE, { ...base, client_id: 'https://claude.ai/other' })).toBeNull();
        expect(
            parseMetadataDocument(CLAUDE_CODE, { ...base, token_endpoint_auth_method: 'client_secret_basic' }),
        ).toBeNull();
        expect(parseMetadataDocument(CLAUDE_CODE, { ...base, client_secret: 'x' })).toBeNull();
        expect(parseMetadataDocument(CLAUDE_CODE, { ...base, redirect_uris: ['http://evil.example/cb'] })).toBeNull();
        expect(parseMetadataDocument(CLAUDE_CODE, { ...base, client_name: undefined })).toBeNull();
    });

    it('only treats canonical public https URLs with a path as client ids', () => {
        expect(isMetadataDocumentUrl(CLAUDE_CODE)).toBe(true);
        expect(isMetadataDocumentUrl('https://claude.ai')).toBe(false);
        expect(isMetadataDocumentUrl('https://claude.ai/')).toBe(false);
        expect(isMetadataDocumentUrl('http://claude.ai/client')).toBe(false);
        expect(isMetadataDocumentUrl('https://claude.ai/a/../client')).toBe(false);
        expect(isMetadataDocumentUrl('https://claude.ai/client#x')).toBe(false);
        expect(isMetadataDocumentUrl('https://u:p@claude.ai/client')).toBe(false);
        expect(isMetadataDocumentUrl('https://127.0.0.1/client')).toBe(false);
        expect(isMetadataDocumentUrl('https://localhost/client')).toBe(false);
        expect(isMetadataDocumentUrl('https://10.0.0.1/client')).toBe(false);
    });

    it('fails closed on a redirect, an oversized body, a non-200, or bad JSON, and never caches a failure', async () => {
        const id = 'https://client.example/meta';
        const good = () =>
            Response.json({ client_id: id, client_name: 'C', redirect_uris: ['https://client.example/cb'] });
        let mode = 'redirect';
        const { impl, calls } = fakeFetch({
            [id]: () =>
                mode === 'redirect'
                    ? new Response(null, { status: 302, headers: { Location: 'https://169.254.169.254/' } })
                    : mode === 'big'
                      ? new Response(JSON.stringify({ client_id: id, pad: 'x'.repeat(6000) }))
                      : mode === 'error'
                        ? new Response('{}', { status: 500 })
                        : mode === 'garbage'
                          ? new Response('not json')
                          : good(),
        });
        const h = makeServer({ fetch: impl });
        const { challenge } = await pkcePair();
        const params = authorizeParams({
            client_id: id,
            redirect_uri: 'https://client.example/cb',
            code_challenge: challenge,
        });
        for (mode of ['redirect', 'big', 'error', 'garbage']) {
            const response = await authorizeRequest(h, params);
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ code: 'INVALID_CLIENT' });
        }
        mode = 'good';
        expect((await authorizeRequest(h, params)).status).toBe(200);
        expect(calls).toHaveLength(5);
    });

    it('can be switched off', async () => {
        const { impl, calls } = fakeFetch();
        const h = makeServer({ fetch: impl, clientMetadataDocuments: false });
        const { challenge } = await pkcePair();
        const response = await authorizeRequest(
            h,
            authorizeParams({
                client_id: CLAUDE_CODE,
                redirect_uri: 'http://localhost:1/callback',
                code_challenge: challenge,
            }),
        );
        expect(response.status).toBe(400);
        expect(calls).toHaveLength(0);
        const metadata = h.server.authorizationServerMetadata('https://app.test');
        expect(metadata.client_id_metadata_document_supported).toBe(false);
    });
});
