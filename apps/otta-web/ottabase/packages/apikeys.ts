// ============================================================
// API keys (@ottabase/apikeys): the keys this app's customers create to call its API
// ============================================================
// Protect a route with `apiKeys.authenticate(request, env, { scopes })`; the subject it
// returns is who the key belongs to, and the only thing tenancy is stamped from.
// ============================================================

import { createApiKeys, createApiKeysPackage } from '@ottabase/apikeys';
import { resolvePackageCaller, type PackageCaller } from './caller';

/** Every key of this app starts with it; a route tells a key from another bearer token by it. */
export const API_KEY_PREFIX = 'ok_live_';

export const apiKeys = createApiKeys<CloudflareEnv>({
    prefix: API_KEY_PREFIX,
    // A limiter of its own, per key (OBCF_RATE_LIMITER_API_KEYS): a leaked or looping key
    // cannot take the Worker down, and an agent session is not cut off after ten tool calls.
    afterVerify: (env, key) =>
        import('../../worker/lib/rate-limiting').then(({ enforceApiKeyRateLimit }) =>
            enforceApiKeyRateLimit(env, key.id),
        ),
});

/** A key outlives the session that makes it, so a session from before a new password may not (@ottabase/auth). */
async function resolveKeyOwner(request: Request, env: CloudflareEnv): Promise<PackageCaller | null> {
    const caller = await resolvePackageCaller(request, env);
    if (!caller) return null;
    const { sessionPredatesAccessEnd } = await import('@ottabase/auth/backend');
    return (await sessionPredatesAccessEnd(request, env as never)) ? null : caller;
}

export const apiKeysPackage = createApiKeysPackage<CloudflareEnv>({
    keys: apiKeys,
    resolveCaller: resolveKeyOwner,
    allowedScopes: [
        'read',
        'write',
        'events:ingest',
        'agent:read', // what the Agent access card mints; only agent:* keys may act for an agent // otta:only mcp
        'agent:write', // otta:only mcp
    ],
});
