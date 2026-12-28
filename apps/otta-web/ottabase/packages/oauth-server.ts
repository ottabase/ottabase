// ============================================================
// OAuth for agents (@ottabase/oauth-server): "Connect" from Claude, ChatGPT or Cursor
// ============================================================
// The authorization server for `/api/mcp`. A client discovers it from the MCP route's 401,
// registers (or names its metadata document), sends the person to the consent page at
// `/oauth/authorize`, and gets tokens. A token resolves like a personal API key: one person in
// the organization they picked on the consent page, scopes `read` and `write`. The MCP route
// (ottabase/packages/mcp.ts) checks both kinds the same way.
//
// Read-only mode refuses every POST at the edge, so no consent, no new or refreshed tokens;
// tokens already issued work until they expire (an hour).
// ============================================================

import { createOAuthServer, createOAuthServerPackage } from '@ottabase/oauth-server';
import { AuditLog, Organization, OrganizationMember } from '@ottabase/ottaorm/models';
import { getOttabaseConfig } from '../config.loader';

// Auth and the limiter are imported on first use, as caller.ts does.

export const oauthServer = createOAuthServer<CloudflareEnv>({
    appId: (env) => getOttabaseConfig(env).appId,
    // The signed-in person and their ACTIVE memberships, read fresh: consent is rare, and a
    // removed member must not pick an organization from a cached list.
    resolveSession: async (request, env) => {
        const [{ getSession, sessionPredatesAccessEnd }, { getAuthOptions }] = await Promise.all([
            import('@ottabase/auth/backend'),
            import('../../worker/lib/auth-utils'),
        ]);
        const session = await getSession(request, env as never, getAuthOptions(env));
        const userId = session?.user?.id;
        if (!userId) return null;
        // A connected app outlives the session, so a session from before a new password may not connect one
        if (await sessionPredatesAccessEnd(request, env as never)) return null;
        const ids = await OrganizationMember.organizationIdsForUser(userId);
        const rows = ids.length ? await Organization.whereIn('id', ids) : [];
        return {
            userId,
            organizations: rows.map((org) => ({
                id: String(org.get('id')),
                name: String(org.get('name') ?? org.get('id')),
            })),
        };
    },
    // The decision post: the app's Origin check and double-submit CSRF token.
    verifyConsent: async (request, env, body) => {
        const { requireCsrf } = await import('@ottabase/auth/backend');
        return requireCsrf(request, env as never, body.csrf);
    },
    // Registration and consent, per address. Not token or revoke: codes and tokens are 256-bit
    // random (nothing to guess), and Claude's and ChatGPT's servers refresh from shared
    // addresses, which a per-address limit would throttle for every one of their users.
    rateLimit: async (env, key, request) => {
        if (key === 'token' || key === 'revoke') return null;
        const { enforceRateLimit } = await import('../../worker/lib/rate-limiting');
        const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
        return enforceRateLimit(request, env, `oauth:${key}:${ip}`);
    },
    // One audit row per grant event: connected, refreshed, revoked, and a reused code or refresh
    // token (someone holds a copy; the whole grant was revoked).
    onEvent: async (_env, event) => {
        const { type, appId, clientId, userId, ...detail } = event;
        await AuditLog.log({
            userId,
            organizationId: 'organizationId' in event ? event.organizationId : undefined,
            appId,
            action: `oauth:${type}`,
            resourceType: 'oauth_client',
            resourceId: clientId,
            metadata: detail,
            status: type.endsWith('reuse') ? 'failure' : 'success',
        });
    },
    resourceName: getOttabaseConfig().appName,
});

export const oauthServerPackage = createOAuthServerPackage<CloudflareEnv>({ server: oauthServer });
