// ============================================================
// @ottabase/oauth-server: the shapes an app supplies and gets back
// ============================================================

export type Awaitable<T> = T | Promise<T>;

/** The signed-in person, as the app's session says. Organizations are ACTIVE memberships only. */
export interface OAuthSession {
    userId: string;
    organizations: Array<{ id: string; name: string }>;
}

/** What the rate limit hook is asked about. */
export type OAuthRateLimitKey = 'register' | 'authorize' | 'token' | 'revoke';

/** Audit events. Never carry a token, a code or a hash. */
export type OAuthEvent =
    | {
          type: 'token.issued';
          appId: string;
          clientId: string;
          userId: string;
          organizationId: string;
          familyId: string;
          scopes: string[];
      }
    | {
          type: 'token.refreshed';
          appId: string;
          clientId: string;
          userId: string;
          organizationId: string;
          familyId: string;
      }
    | {
          type: 'token.refresh_reuse';
          appId: string;
          clientId: string;
          userId: string;
          organizationId: string;
          familyId: string;
          revoked: number;
      }
    | {
          type: 'code.reuse';
          appId: string;
          clientId: string;
          userId: string;
          organizationId: string;
          familyId: string;
          revoked: number;
      }
    | {
          type: 'token.revoked';
          appId: string;
          clientId: string;
          userId: string;
          via: 'client' | 'connections' | 'password-reset' | 'password-change';
          revoked: number;
      };

export interface OAuthServerOptions<Env> {
    /** This deployment's app id, from server configuration. Every row is stamped with it. */
    appId: (env: Env) => string;
    /** The app's session for this request, or null. Never reads a bearer token. */
    resolveSession: (request: Request, env: Env) => Awaitable<OAuthSession | null>;
    /**
     * The app's CSRF and Origin check for the consent decision. Gets the parsed body. Return a
     * Response to refuse.
     */
    verifyConsent: (request: Request, env: Env, body: Record<string, unknown>) => Awaitable<Response | null>;
    /** Return a Response (a 429) to refuse. Called for registration, both consent calls, token and revoke. */
    rateLimit?: (env: Env, key: OAuthRateLimitKey, request: Request) => Awaitable<Response | null>;
    /** Supported scopes and the sentence the consent page shows for each. Default `read` and `write`. */
    scopes?: Record<string, string>;
    /** Granted when a client asks for no scope. Default `['read']`. */
    defaultScopes?: string[];
    /**
     * Scopes every grant carries whatever the client asked for or the person narrowed to, so a
     * token is never issued that the resource refuses outright (the MCP route needs `read`).
     * Added to the authorization request, shown on the consent page as not optional, and added
     * to the granted set. Default: `defaultScopes`.
     */
    requiredScopes?: string[];
    /** The protected resource (the MCP endpoint). Default `/api/mcp`. */
    resourcePath?: string;
    /** Human name in the protected resource metadata (`resource_name`). */
    resourceName?: string;
    /** The app's consent page, the metadata's `authorization_endpoint`. Default `/oauth/authorize`. */
    consentPath?: string;
    /** Where the JSON endpoints mount. Default `/api/oauth`. Keep it under `/api/`. */
    basePath?: string;
    /** Seconds. Default 3600. */
    accessTokenTtl?: number;
    /** Seconds. Default 30 days. Each refresh starts a new period. */
    refreshTokenTtl?: number;
    /** Seconds. Default 60. */
    codeTtl?: number;
    /** Default `oat_`. A route tells an access token from an API key by it. */
    accessTokenPrefix?: string;
    /** Default `ort_`. */
    refreshTokenPrefix?: string;
    /** Accept Client ID Metadata Documents (a `client_id` that is an https URL). Default true. */
    clientMetadataDocuments?: boolean;
    /** Accept RFC 7591 registration at `POST {basePath}/register`. Default true. */
    dynamicRegistration?: boolean;
    /** For fetching Client ID Metadata Documents. Default the global `fetch`. */
    fetch?: typeof fetch;
    now?: () => number;
    /** For tests: deterministic token material. */
    random?: (bytes: number) => Uint8Array;
    onEvent?: (env: Env, event: OAuthEvent) => Awaitable<void>;
}

/** What a valid access token stands for: exactly what an API key resolves to, plus the client. */
export interface VerifiedToken {
    userId: string;
    organizationId: string;
    appId: string;
    scopes: string[];
    clientId: string;
    tokenId: string;
    /** The resource the token is bound to (RFC 8707). */
    resource: string;
    /** Epoch ms. */
    expiresAt: number;
}

/** One app a person connected, for their connected apps page. */
export interface OAuthConnection {
    clientId: string;
    clientName: string;
    organizationIds: string[];
    scopes: string[];
    connectedAt: number;
    lastIssuedAt: number;
}
