// ============================================================
// @ottabase/oauth-server: OAuth 2.1 for an app's own MCP endpoint
// ============================================================
// An MCP client (Claude, ChatGPT, Cursor) discovers this server from the app's `/api/mcp`,
// identifies itself (a Client ID Metadata Document, or RFC 7591 registration), sends the person
// through the app's consent page, and gets an access token that resolves to exactly what a
// personal API key resolves to: one user, one organization, one app, scopes.
// ============================================================

export {
    checkRedirectUri,
    isMetadataDocumentUrl,
    parseMetadataDocument,
    redirectUriMatches,
    validateRegistration,
    type ResolvedClient,
} from './clients';
export { pkceS256, sha256Hex } from './crypto';
export {
    createOAuthServerPackage,
    OAUTH_SERVER_PACKAGE_KEY,
    OAUTH_SERVER_PRUNE_HANDLER,
    type OAuthServerPackageOptions,
} from './manifest';
export { OAuthClient } from './ottaorm-models/OAuthClient';
export { OAuthCode } from './ottaorm-models/OAuthCode';
export { OAuthToken } from './ottaorm-models/OAuthToken';
export { oauthClientsTable, oauthCodesTable, oauthTokensTable } from './schema';
export {
    createOAuthServer,
    DEFAULT_SCOPES,
    type ConsentRefusal,
    type ConsentRequest,
    type OAuthServer,
} from './server';
export type {
    Awaitable,
    OAuthConnection,
    OAuthEvent,
    OAuthRateLimitKey,
    OAuthServerOptions,
    OAuthSession,
    VerifiedToken,
} from './types';
