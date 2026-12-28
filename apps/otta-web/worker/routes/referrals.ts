import { queryEvents, validateAnalyticsConfig } from '@ottabase/analytics/query';
import { getRequestCountry, trackEvent } from '@ottabase/analytics/track';
import { getSession } from '@ottabase/auth/backend';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { registerConnection } from '@ottabase/ottaorm';
import { User } from '@ottabase/ottaorm/models';
import { generateReferralUsername, ReferralTracking, validateReferralUsername } from '@ottabase/referrals';
import { errorResponse } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { paginatedJsonResponse, parseBoundedInteger, parsePaginationParams } from '@ottabase/utils/pagination';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { analyticsDataset, analyticsErrorResponse, analyticsRowLimit } from '../lib/analytics-query';
import { requireAdminAccess } from '../lib/admin-guard';
import { getAuthOptions } from '../lib/auth-utils';
import { enforceRateLimit } from '../lib/rate-limiting';
import { getClientIpAddress, readJson } from '../lib/utils';
import type { ApiRouteContext } from './router';

export interface ReferralRouteContext {
    request: Request;
    env: CloudflareEnv;
    url: URL;
}

export async function handleReferralTrack(context: ReferralRouteContext): Promise<Response> {
    const { request, env } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    // Anyone can call this, and each call looks a name up and writes an event
    const limited = await enforceRateLimit(request, env, `referrals:track:${getClientIpAddress(request)}`);
    if (limited) return limited;

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{
        referralCode?: string;
        referer?: string;
        meta?: Record<string, any>;
    }>(request);

    if (!body.referralCode) {
        return errorResponse('referralCode is required', 400);
    }

    const referrer = await User.findByReferralUsername(body.referralCode);
    if (!referrer) {
        return errorResponse('Invalid referral code', 404, {
            code: 'INVALID_REFERRAL_CODE',
        });
    }

    // Analytics Engine: write click event (non-blocking, no D1 write per click)
    const meta = body.meta as Record<string, unknown> | undefined;
    const utm = meta?.utm as Record<string, string> | undefined;
    if (env.OBCF_ANALYTICS_REFERRALS) {
        trackEvent({
            dataset: env.OBCF_ANALYTICS_REFERRALS,
            index: body.referralCode,
            blobs: [
                getRequestCountry(request),
                (request.headers.get('user-agent') ?? '').slice(0, 200),
                (body.referer || request.headers.get('Referer') || '').slice(0, 500),
                referrer.get('id') ?? '',
                utm?.source ?? '',
                utm?.medium ?? '',
                utm?.campaign ?? '',
            ],
        });
    }

    return jsonResponse({
        success: true,
        tracking: { referralCode: body.referralCode, recorded: true },
    });
}

/**
 * GET /r/{username} — shareable referral link. A 302 to the home page carrying the code in the
 * configured param (`/?ref=username`), so the client's ReferralTracker records it as usual.
 * Unknown usernames resolve null and fall through to the SPA's 404.
 */
export async function handleReferralVanityRedirect(
    context: ReferralRouteContext,
    username: string,
): Promise<Response | null> {
    const { env, url } = context;
    const { enabled, referralParam } = getOttabaseConfig(env).features.referrals;
    if (!enabled || !env.OBCF_D1 || !validateReferralUsername(username).valid) return null;

    registerConnection('default', createD1Driver(env.OBCF_D1));
    const referrer = await User.findByReferralUsername(username);
    if (!referrer) return null;

    // Keep any UTM or other params the sharer added: /r/jane?utm_source=x → /?utm_source=x&ref=jane
    const params = new URLSearchParams(url.search);
    params.set(referralParam || 'ref', referrer.get('referralUsername'));
    // Without a host: the Worker can stand behind another address (the dev server on port 3003 does), and the visitor stays
    // on the one they opened
    return new Response(null, { status: 302, headers: { Location: `/?${params}` } });
}

export async function handleReferralStats(context: ReferralRouteContext): Promise<Response> {
    const { request, env } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    if (!userId) {
        return errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
    }

    const stats = await ReferralTracking.getStats(userId);
    return jsonResponse(stats);
}

export async function handleReferralUser(context: ReferralRouteContext): Promise<Response> {
    const { request, env } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    if (!userId) {
        return errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
    }

    const user = await User.find(userId);
    if (!user) {
        return errorResponse('User not found', 404);
    }

    // First visit to the dashboard: hand out a default username so the link is ready to share.
    // Assigned here rather than at signup because this one spot covers every way a user is created.
    if (!user.get('referralUsername')) {
        try {
            const referralUsername = await generateReferralUsername(
                { id: userId, name: user.get('name'), email: user.get('email') },
                async (candidate) => {
                    const holder = await User.findByReferralUsername(candidate);
                    return !!holder && holder.get('id') !== userId;
                },
            );
            // This field only: a whole row read before a password reset would put the old password back
            await User.update(userId, { referralUsername });
            user.set('referralUsername', referralUsername);
        } catch (error) {
            // Non-fatal: the dashboard still lets the user pick one by hand.
            console.warn('Could not assign a default referral username:', error);
            user.set('referralUsername', null);
        }
    }

    // Totals only: the sign-ups come from /api/referrals/tracking, which holds nothing about who they are
    const stats = await ReferralTracking.getStats(userId);

    return jsonResponse({
        user: {
            id: user.get('id'),
            name: user.get('name'),
            email: user.get('email'),
            referralUsername: user.get('referralUsername'),
            referredById: user.get('referredById'),
        },
        stats,
    });
}

export async function handleReferralUsernameUpdate(context: ReferralRouteContext): Promise<Response> {
    const { request, env } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const body = await readJson<{
        referralUsername?: string;
    }>(request);

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    if (!userId || !body.referralUsername) {
        return errorResponse('referralUsername is required', 400);
    }

    const validation = validateReferralUsername(body.referralUsername);

    if (!validation.valid) {
        return errorResponse(validation.error || 'Invalid username', 400, {
            code: 'INVALID_USERNAME',
        });
    }

    const existing = await User.findByReferralUsername(body.referralUsername);
    if (existing && existing.get('id') !== userId) {
        return errorResponse('Username already taken', 400, {
            code: 'USERNAME_TAKEN',
        });
    }

    const user = await User.find(userId);
    if (!user) {
        return errorResponse('User not found', 404);
    }

    // This field only, as above
    const updated = await User.update(userId, { referralUsername: body.referralUsername });

    return jsonResponse({
        success: true,
        user: updated.toJson(),
    });
}

export async function handleReferralTrackingList(context: ReferralRouteContext): Promise<Response> {
    const { request, env, url } = context;
    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    if (!userId) {
        return errorResponse('Unauthorized', 401, { code: 'UNAUTHORIZED' });
    }

    const { page, perPage } = parsePaginationParams(url.searchParams);
    const status = url.searchParams.get('status') as 'pending' | 'completed' | 'invalid' | null;

    const offset = (page - 1) * perPage;
    const trackingRecords = await ReferralTracking.forUser(userId, {
        status: status || undefined,
        limit: perPage,
        offset,
    });

    // The row also holds the other person's id, IP address, browser and country. None of it is the referrer's to see.
    const data = trackingRecords.map((record) => {
        const { id, referralCode, status, createdAt, conversionAt } = record.toJson() as Record<string, unknown>;
        return { id, referralCode, status, createdAt, conversionAt };
    });

    return paginatedJsonResponse({
        data,
        total: await ReferralTracking.count({ userId, ...(status ? { status } : {}) }),
        page,
        perPage,
        path: url.pathname + url.search,
    });
}

/**
 * Handle GET /api/referrals/analytics - query WAE for referral click analytics
 * Requires a system-scope admin. Params: referralCode (optional), days (default 7), groupBy (country|referralCode|day)
 */
export async function handleReferralsAnalytics(context: ReferralRouteContext): Promise<Response> {
    const { env, url } = context;

    // Analytics Engine rows carry no organization, so these totals are platform-wide:
    // only a system-scope admin may read them.
    const auth = await requireAdminAccess(context as unknown as ApiRouteContext, { scope: 'system' });
    if (auth instanceof Response) return auth;

    const configErr = validateAnalyticsConfig({
        accountId: env.CLOUDFLARE_ACCOUNT_ID,
        apiToken: env.CLOUDFLARE_ANALYTICS_API_TOKEN,
    });
    if (configErr) {
        return errorResponse(configErr, 503, { code: 'ANALYTICS_NOT_CONFIGURED' });
    }

    const referralCode = url.searchParams.get('referralCode') ?? '';
    const days = parseBoundedInteger(url.searchParams.get('days'), 7, 1, 90);
    const groupBy = url.searchParams.get('groupBy') ?? 'country';

    // Map referral-specific groupBy to generic groupBy shortcuts
    const groupByMap: Record<string, string> = { country: 'country', referralCode: 'index', day: 'day' };
    const resolvedGroupBy = groupByMap[groupBy];
    if (!resolvedGroupBy) {
        return errorResponse('Invalid groupBy: use country, referralCode, or day', 400, { code: 'INVALID_GROUPBY' });
    }

    try {
        const result = await queryEvents(
            { accountId: env.CLOUDFLARE_ACCOUNT_ID!, apiToken: env.CLOUDFLARE_ANALYTICS_API_TOKEN! },
            {
                dataset: analyticsDataset(env, 'referral_clicks'),
                indexFilter: referralCode || undefined,
                days,
                groupBy: resolvedGroupBy,
                limit: analyticsRowLimit(groupBy),
            },
        );

        return jsonResponse({
            data: result.data,
            meta: { groupBy, days, referralCode: referralCode || null },
        });
    } catch (error) {
        return analyticsErrorResponse(error);
    }
}
