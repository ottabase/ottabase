import { AnalyticsQueryError } from '@ottabase/analytics/query';
import { errorResponse } from '@ottabase/utils/http-errors';

/** The datasets this app writes to, by their name in production. */
export type AnalyticsDataset = 'core_events' | 'shortlink_clicks' | 'referral_clicks';

/**
 * The dataset an environment writes to, as `wrangler.jsonc` names it: production and development share the plain name,
 * every other environment adds its own (`core_events_staging`). A binding does not tell its name, so it is said twice;
 * `analytics-query.test.ts` holds the two together.
 */
export const analyticsDataset = (env: Pick<CloudflareEnv, 'ENVIRONMENT'>, name: AnalyticsDataset): string =>
    !env.ENVIRONMENT || env.ENVIRONMENT === 'production' || env.ENVIRONMENT === 'development'
        ? name
        : `${name}_${env.ENVIRONMENT}`;

/** Rows to ask for: 90 days back from now touch 91 dates, and the last one is today. */
export const analyticsRowLimit = (groupBy: string) => (groupBy === 'day' ? 92 : 100);

/** The answer to a query that failed: 400 when the caller's filter cannot be used, 502 when Cloudflare refused. */
export function analyticsErrorResponse(error: unknown): Response {
    if (!(error instanceof AnalyticsQueryError)) throw error;
    if (error.status === 400) return errorResponse(error.message, 400, { code: 'INVALID_FILTER' });
    return errorResponse('Analytics query failed', 502, { code: 'ANALYTICS_ERROR', details: error.detail });
}
