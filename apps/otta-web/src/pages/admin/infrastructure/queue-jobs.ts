import { someStart } from '../words';

/** What GET /api/admin/queues and its lists answer, and how the page puts their numbers. */

export interface JobTypeStats {
    dispatched: number;
    processed: number;
    failed: number;
}

export interface QueueOverview {
    stats: {
        totalDispatched: number;
        totalProcessed: number;
        totalFailed: number;
        totalDLQ: number;
        byJobType: Record<string, JobTypeStats>;
        lastUpdated: number;
    };
    pendingCount: number;
    registeredHandlers: Array<{ type: string; description: string }>;
    queueBinding: string;
}

export interface ProcessedJob {
    id: string;
    type: string;
    status: 'completed' | 'failed';
    processedAt: number;
    duration?: number;
    error?: string;
    attempts: number;
}

export interface DeadJob {
    id: string;
    type: string;
    payload: unknown;
    error: string;
    failedAt: number;
    attempts: number;
}

/** The queue job a scheduled task runs as (`CRON_JOB_TYPE` in `@ottabase/cron`, a Worker-side package). */
export const SCHEDULED_RUN_TYPE = 'cron:run';

/** Jobs that finished out of jobs that ended, as a percentage with at most one decimal. Null while none has ended. */
export function successRate({ processed, failed }: { processed: number; failed: number }): string | null {
    const ended = processed + failed;
    if (ended === 0) return null;
    const rate = (processed / ended) * 100;
    // 99.96% is not "100%" while something failed
    return `${failed > 0 ? Math.min(rate, 99.9).toFixed(1).replace(/\.0$/, '') : 100}%`;
}

export interface JobTypeRow extends JobTypeStats {
    type: string;
    description: string;
    /** Listed by the app now. A type with counts and no handler was removed, or its package was. */
    registered: boolean;
}

/** Every type the app handles or has counted, in one list. */
export function jobTypes(overview: Pick<QueueOverview, 'registeredHandlers' | 'stats'>): JobTypeRow[] {
    const none = { dispatched: 0, processed: 0, failed: 0 };
    const counted = overview.stats.byJobType;
    const registered = overview.registeredHandlers.map((handler) => ({
        ...none,
        ...counted[handler.type],
        ...handler,
        registered: true,
    }));
    const known = new Set(registered.map((row) => row.type));
    const rest = Object.entries(counted)
        .filter(([type]) => !known.has(type))
        .map(([type, stats]) => ({
            ...stats,
            type,
            description: 'Nothing handles this kind any more',
            registered: false,
        }));
    return [...registered, ...rest].sort((a, b) => b.failed - a.failed || a.type.localeCompare(b.type));
}

/** "340 ms", "2.4 s", "3 min". */
export function duration(ms: number): string {
    if (ms < 1000) return `${Math.round(ms)} ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace(/\.0$/, '')} s`;
    return `${Math.round(ms / 60_000)} min`;
}

/** The page's answer: does the work get done, and did any of it give up. */
export function queueVerdict(bound: boolean, setAside: number): { title: string; tone: 'plain' | 'warn' | 'bad' } {
    if (!bound) return { title: 'No queue is bound, so no job runs', tone: 'bad' };
    if (setAside > 0)
        return {
            title: `${someStart(setAside, 'job')} gave up and ${setAside === 1 ? 'needs' : 'need'} you`,
            tone: 'bad',
        };
    return { title: 'No job needs you', tone: 'plain' };
}
