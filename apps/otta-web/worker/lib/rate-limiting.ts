import { createKVClient } from '@ottabase/cf/kv';
import { userKey, globalKey } from '@ottabase/cf/cache-keys';
import { createRateLimitingClient } from '@ottabase/cf/rate-limiting';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getClientIpAddress } from './utils';

/**
 * Build scoped rate limit key
 * @param key - The base key (e.g., userId, IP address, endpoint)
 * @param scope - Optional scope (user, global, or custom prefix)
 */
function buildRateLimitKey(key: string, scope?: { type: 'user' | 'global'; id?: string }): string {
    if (!scope || scope.type === 'global') {
        return globalKey('ratelimit', key);
    }

    if (scope.type === 'user' && scope.id) {
        return userKey('ratelimit', scope.id, key);
    }

    // Fallback to global scope
    return globalKey('ratelimit', key);
}

/**
 * The stand-in for a missing limiter binding: a count per key in KV. Each allowed request costs one
 * KV write, a refused one none. When KV cannot store the count, requests pass: a day's writes used
 * up must not lock every form.
 */
export async function simulateRateLimit(env: CloudflareEnv, key: string, limit = 10) {
    if (!env.OBCF_KV) {
        return null;
    }

    const kv = createKVClient({ namespace: env.OBCF_KV as any });
    const rateLimitKey = buildRateLimitKey(key);

    const LIMIT = limit;
    const PERIOD = 60; // seconds

    const result = await kv.getText(rateLimitKey);

    let count = 0;
    let firstRequestTime = Date.now();
    const now = Date.now();

    if (result.success && result.data) {
        try {
            const parsed = JSON.parse(result.data);
            count = parsed.count || 0;
            firstRequestTime = parsed.firstRequestTime || now;
        } catch {
            // ignore
        }
    }

    let elapsed = (now - firstRequestTime) / 1000;
    if (elapsed >= PERIOD) {
        count = 0;
        firstRequestTime = now;
        elapsed = 0;
    }

    count++;
    const isAllowed = count <= LIMIT;
    const remaining = Math.max(0, LIMIT - count);
    const resetAfter = Math.max(1, Math.ceil(PERIOD - elapsed));

    // Over the limit nothing is written: the stored count already refuses until its minute ends.
    if (isAllowed) {
        await kv.put(rateLimitKey, JSON.stringify({ count, firstRequestTime }), {
            expirationTtl: PERIOD + 10,
        });
    }

    return {
        success: isAllowed,
        limit: LIMIT,
        remaining,
        resetAfter,
    };
}

export async function getRateLimitData(
    env: CloudflareEnv,
    key: string,
    // The binding to count with and, without it, the per-minute limit the KV fallback applies.
    limiter: RateLimit | undefined = env.OBCF_RATE_LIMITER,
    fallbackLimit = 10,
) {
    let rateLimitData: {
        success: boolean;
        limit: number;
        remaining: number;
        resetAfter: number;
    } | null = null;

    if (limiter) {
        try {
            const client = createRateLimitingClient({
                rateLimiter: limiter,
            });
            const result = await client.limit({ key });
            // A Workers rate-limit binding answers only `{ success }`: its verdict decides. The
            // numbers it leaves out only shape the 429's informational headers.
            if (result.success && typeof result.data.success === 'boolean') {
                const { success, limit, remaining, resetAfter } = result.data;
                rateLimitData = {
                    success,
                    limit: limit ?? fallbackLimit,
                    remaining: remaining ?? (success ? 1 : 0),
                    resetAfter: resetAfter ?? 60,
                };
            }
        } catch {
            // ignore - fall back
        }
    }

    if (!rateLimitData) {
        rateLimitData = await simulateRateLimit(env, key, fallbackLimit);
    }

    return rateLimitData;
}

export async function enforceRateLimit(request: Request, env: CloudflareEnv, key: string): Promise<Response | null> {
    const rateLimitData = await getRateLimitData(env, key);
    if (!rateLimitData) {
        return errorResponse('Rate limiter not available', 500, {
            hint: 'Enable OBCF_RATE_LIMITER or OBCF_KV for rate limiting',
            code: 'CONFIG_ERROR',
        });
    }

    return buildRateLimitResponse(rateLimitData);
}

/** Uploads per user per minute, matching the OBCF_RATE_LIMITER_UPLOADS binding in wrangler.jsonc. */
export const UPLOAD_RATE_LIMIT_PER_MINUTE = 60;

/**
 * The limiter for file uploads (POST /api/files, the avatar route): its own binding,
 * OBCF_RATE_LIMITER_UPLOADS, at 60 per minute per user, so a bulk media-library upload is not
 * cut off at the shared limiter's 10. Fails closed: a production deploy without the binding
 * refuses uploads (500 CONFIG_ERROR) rather than letting them through uncounted; elsewhere the
 * KV counter stands in at the same rate, and without KV either this 500s like enforceRateLimit.
 */
export async function enforceUploadRateLimit(
    request: Request,
    env: CloudflareEnv,
    userId: string,
): Promise<Response | null> {
    return enforceOwnRateLimit(
        env,
        'OBCF_RATE_LIMITER_UPLOADS',
        `files:upload:${userId}`,
        UPLOAD_RATE_LIMIT_PER_MINUTE,
    );
}

/** Requests per API key per minute, matching the OBCF_RATE_LIMITER_API_KEYS binding in wrangler.jsonc. */
export const API_KEY_RATE_LIMIT_PER_MINUTE = 120;

/**
 * The limiter for API key requests (`/api/mcp`, a key on `/api/ottaorm/*`), per key: its own
 * binding, OBCF_RATE_LIMITER_API_KEYS, at 120 per minute. An agent sends one request per tool
 * call, so the shared limiter's 10 would end a session after a handful. Fails closed the same
 * way as uploads.
 */
export async function enforceApiKeyRateLimit(env: CloudflareEnv, keyId: string): Promise<Response | null> {
    return enforceOwnRateLimit(env, 'OBCF_RATE_LIMITER_API_KEYS', `apikey:${keyId}`, API_KEY_RATE_LIMIT_PER_MINUTE);
}

/** Events one address may send per minute: a page view for every page, and room for an office behind one address. */
export const EVENT_RATE_LIMIT_PER_MINUTE = 120;

/**
 * The limiter for `POST /api/analytics/track`, which anyone may call. It counts with OBCF_RATE_LIMITER_API_KEYS (the
 * same rate, under keys of its own) and lets events through without it: a KV write for each page view would cost more
 * than the event it guards.
 */
export async function limitEvents(request: Request, env: CloudflareEnv): Promise<Response | null> {
    if (!env.OBCF_RATE_LIMITER_API_KEYS) return null;
    const key = `events:${getClientIpAddress(request)}`;
    const verdict = await getRateLimitData(env, key, env.OBCF_RATE_LIMITER_API_KEYS, EVENT_RATE_LIMIT_PER_MINUTE);
    return verdict && buildRateLimitResponse(verdict);
}

/** Questions per user per minute on the assistant, matching OBCF_RATE_LIMITER_ASSISTANT in wrangler.jsonc. */
export const ASSISTANT_RATE_LIMIT_PER_MINUTE = 3;

/**
 * The limiter for assistant questions (`POST /api/ai/assistant`, the mcp package), per person:
 * its own binding, OBCF_RATE_LIMITER_ASSISTANT, at 3 per minute. Each question is up to 6 model
 * calls on what may be the platform's key, so this one is NOT the KV read-then-write throttle
 * (which a parallel burst walks past and which fails open without KV): the binding counts per
 * Cloudflare location, close enough, and production fails closed without it.
 */
export async function enforceAssistantRateLimit(env: CloudflareEnv, userId: string): Promise<Response | null> {
    return enforceOwnRateLimit(
        env,
        'OBCF_RATE_LIMITER_ASSISTANT',
        `assistant:${userId}`,
        ASSISTANT_RATE_LIMIT_PER_MINUTE,
    );
}

/** A limiter with a binding of its own: production refuses without it, elsewhere KV counts at the same rate. */
async function enforceOwnRateLimit(
    env: CloudflareEnv,
    binding: 'OBCF_RATE_LIMITER_UPLOADS' | 'OBCF_RATE_LIMITER_API_KEYS' | 'OBCF_RATE_LIMITER_ASSISTANT',
    key: string,
    perMinute: number,
): Promise<Response | null> {
    const limiter = env[binding] as RateLimit | undefined;
    if (!limiter && env.ENVIRONMENT === 'production') {
        return errorResponse('Rate limiter not configured', 500, {
            hint: `Bind ${binding} in wrangler.jsonc`,
            code: 'CONFIG_ERROR',
        });
    }
    const rateLimitData = await getRateLimitData(env, key, limiter, perMinute);
    if (!rateLimitData) {
        return errorResponse('Rate limiter not available', 500, {
            hint: `Enable ${binding} or OBCF_KV for rate limiting`,
            code: 'CONFIG_ERROR',
        });
    }
    return buildRateLimitResponse(rateLimitData);
}

function buildRateLimitResponse(rateLimitData: {
    success: boolean;
    limit: number;
    remaining: number;
    resetAfter: number;
}): Response | null {
    const { success, limit, remaining, resetAfter } = rateLimitData;
    const headers = new Headers({
        'RateLimit-Limit': String(limit),
        'RateLimit-Remaining': String(remaining),
        'RateLimit-Reset': String(resetAfter),
    });

    if (!success) {
        return errorResponse('Too many requests. Please try again later.', 429, {
            code: 'RATE_LIMITED',
            metadata: { limit, remaining, resetAfter },
            headers,
        });
    }

    return null;
}

/**
 * Brute-force throttle for SECRET-GATED endpoints (the bootstrap secret check, platform-owner
 * promote, the migration secret). The secret compare is the authoritative gate; this limit keeps
 * that secret from being guessed.
 *
 * Returns a 429 when the caller is over the limit, null when under it. When the limiter itself is
 * missing (no OBCF_RATE_LIMITER and no OBCF_KV), it follows the one rule every limiter here follows:
 * closed in production (the 500 CONFIG_ERROR, which Admin, System readiness also flags), open
 * elsewhere with a logged warning, so a local first-run bootstrap is never bricked by a missing
 * binding.
 */
export async function enforceBruteForceThrottle(
    request: Request,
    env: CloudflareEnv,
    key: string,
    label: string,
): Promise<Response | null> {
    const limited = await enforceRateLimit(request, env, key);
    if (!limited) return null; // under the limit: proceed
    if (limited.status === 429) return limited; // over the limit: block

    // 500: no limiter.
    if (env.ENVIRONMENT === 'production') return limited;
    console.warn(
        `[rate-limit] limiter unavailable for "${label}", proceeding without the brute-force throttle ` +
            `(${env.ENVIRONMENT ?? 'unset'} environment). Configure OBCF_RATE_LIMITER or OBCF_KV.`,
    );
    return null;
}
