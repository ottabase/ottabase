// ============================================================
// API keys (@ottabase/apikeys): the keys this app's customers create to call its API
// ============================================================
// Protect a route with `apiKeys.authenticate(request, env, { scopes })`; the subject it
// returns is who the key belongs to, and the only thing tenancy is stamped from.
// ============================================================

import { createApiKeys, createApiKeysPackage } from '@ottabase/apikeys';
import { resolvePackageCaller } from './caller';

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

export const apiKeysPackage = createApiKeysPackage<CloudflareEnv>({
    keys: apiKeys,
    resolveCaller: resolvePackageCaller,
    allowedScopes: [
        'read',
        'write',
        'events:ingest',
        'agent:read', // what the Agent access card mints; only agent:* keys may act for an agent // otta:only mcp
        'agent:write', // otta:only mcp
    ],
});
