import type { AnalyticsResponse } from '@/pages/analytics/AnalyticsReport';
import { readTrend, rowValue } from '@/pages/analytics/trend';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { formatCompact, formatNumber } from '@ottabase/charts';
import { Sparkline } from '@ottabase/charts/react';
import { Skeleton } from '@ottabase/ui';
import { useEffect, useMemo, useRef, useState } from 'react';

/** The API lists this many codes and no more. */
const LISTED = 100;
export const CLICK_DAYS = 30;

/**
 * Clicks per code over the last 30 days, in one request. `null` while it is not known (loading, not set up, failed):
 * a count that did not load is never a zero.
 */
export function useClickTotals() {
    const { data, isLoading, error } = useApiQuery<AnalyticsResponse>({
        entity: 'analytics',
        queryKey: ['shortlinks', '', String(CLICK_DAYS), 'shortCode'],
        endpoint: `/api/shortlinks/analytics?days=${CLICK_DAYS}&groupBy=shortCode`,
        queryOptions: { staleTime: 60_000, meta: { errorPresentation: 'local' } },
    });
    return useMemo(() => {
        const totals = data && !error ? new Map(data.data.map((row) => [row.dimension, rowValue(row)])) : null;
        return {
            isLoading,
            notSetUp: error?.code === 'ANALYTICS_NOT_CONFIGURED',
            /** `undefined` for a code past the end of a full list: it has clicks nobody counted here. */
            of: (code: string) => (totals ? (totals.get(code) ?? (totals.size < LISTED ? 0 : undefined)) : null),
        };
    }, [data, error, isLoading]);
}

/** A link's clicks as a number and a line. The line is asked for once the row is on screen, and only if it has any. */
export function LinkClicks({ code, total }: { code: string; total: number | undefined }) {
    const box = useRef<HTMLDivElement>(null);
    const [seen, setSeen] = useState(false);
    useEffect(() => {
        const element = box.current;
        if (!element || seen) return;
        const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setSeen(true), {
            rootMargin: '80px',
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [seen]);

    const { data, isLoading } = useApiQuery<AnalyticsResponse>({
        entity: 'analytics',
        queryKey: ['shortlinks', code, String(CLICK_DAYS), 'day'],
        endpoint: `/api/shortlinks/analytics?days=${CLICK_DAYS}&groupBy=day&shortCode=${encodeURIComponent(code)}`,
        queryOptions: { enabled: seen && total !== 0, staleTime: 60_000, meta: { errorPresentation: 'local' } },
    });
    const days = total === 0 ? [] : data && readTrend(data.data, CLICK_DAYS).days.map((day) => day.now);
    const count = total ?? (data ? data.data.reduce((sum, row) => sum + rowValue(row), 0) : null);

    return (
        <div ref={box} className="flex items-center justify-end gap-3">
            {days?.length ? (
                <Sparkline data={days} height={24} width={88} animate={false} color={1} />
            ) : isLoading ? (
                <Skeleton className="h-0.5 w-[88px]" />
            ) : (
                <span aria-hidden="true" className="h-px w-[88px] bg-border" />
            )}
            <span className="min-w-10 text-right text-sm font-medium tabular-nums">
                {count === null ? (
                    <Skeleton className="ml-auto h-3 w-7" />
                ) : (
                    <>
                        <span title={count >= 10_000 ? formatNumber(count) : undefined}>
                            {count >= 10_000 ? formatCompact(count) : formatNumber(count)}
                        </span>
                        <span className="sr-only"> clicks in the last {CLICK_DAYS} days</span>
                    </>
                )}
            </span>
        </div>
    );
}
