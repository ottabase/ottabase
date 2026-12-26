import { DirectoryGroup, DirectoryRow } from '@/components/Directory';
import { RelativeTime } from '@/components/RelativeTime';
import { useAuditLogs } from '@/hooks/useRBAC';
import type { PaginatedResponse } from '@/lib/api-types';
import { isOrgAdmin, isPlatformAdmin, useSession } from '@/lib/auth';
import { auditRuns, auditSentence, auditWho } from '@/lib/auditSentence';
import { getEnabledAdminNav } from '@/ottabase/config/admin-nav';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Button, cn, PageSection, PremiumMark, Skeleton, Stat, StatGroup } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';
import { readinessProblems, useReadiness } from './useReadiness';
import { some, someStart } from './words';

/** One thing that waits for a person, and where to deal with it. */
export interface NeedsYou {
    what: string;
    /** The names behind it, for someone who knows them. */
    detail?: string;
    action: string;
    to: string;
}

/** The page's headline is the answer, not the page's name. */
export function verdict(count: number): string {
    if (count === 0) return 'Nothing needs you';
    return `${someStart(count, 'thing')} ${count === 1 ? 'needs' : 'need'} you`;
}

interface Total {
    value?: number;
    looking: boolean;
    failed: boolean;
}

/** The number of rows behind a list endpoint, without its rows. */
function useTotal(key: string, endpoint: string, enabled: boolean): Total {
    const { data, isLoading, isError } = useApiQuery<PaginatedResponse<unknown>>({
        queryKey: ['admin', 'overview', key],
        endpoint,
        queryOptions: { enabled, staleTime: 60_000, meta: { errorPresentation: 'inline' } },
    });
    return { value: data?.pagination?.total, looking: isLoading, failed: isError };
}

/** A count, or that there is none to give: a number nobody could fetch is not zero. */
function TotalStat({ label, total }: { label: string; total: Total }) {
    if (total.failed) return <Stat label={label} value={<span aria-label="Unknown">?</span>} foot="Did not load" />;
    return <Stat label={label} value={total.value ?? <Skeleton className="h-7 w-14" />} />;
}

/**
 * The admin's front page: what waits for you, how big things are, what happened lately, then every page by area.
 * The directory is driven by `src/ottabase/config/admin-nav.ts`, like the rail and the command palette.
 */
export function AdminIndexPage() {
    const { user } = useSession();
    const platform = isPlatformAdmin(user);
    const groups = useMemo(
        () => getEnabledAdminNav({ isPlatformAdmin: platform, isOrgAdmin: isOrgAdmin(user) }),
        [platform, user],
    );
    const has = (href: string) => groups.some((group) => group.items.some((item) => item.href === href));
    const moderates = has('/admin/content/comments');

    const readiness = useReadiness(platform);
    const people = useTotal('users', '/api/admin/users?page=1&perPage=1', platform);
    const organizations = useTotal('organizations', '/api/ottaorm/organizations?page=1&perPage=1', platform);
    const posts = useTotal('posts', '/api/ottaorm/posts?page=1&perPage=1', has('/admin/content/blog'));
    const waiting = useTotal(
        'comments',
        `/api/ottaorm/comments?${new URLSearchParams({ where: JSON.stringify({ status: 'pending' }), page: '1', perPage: '1' })}`,
        moderates,
    );

    const needs: NeedsYou[] = [];
    if (readiness.isError) {
        needs.push({
            what: 'The settings could not be checked',
            detail: 'The readiness report did not load.',
            action: 'Open the report',
            to: '/admin/infrastructure/readiness',
        });
    }
    if (readiness.data) {
        const { missing, failing } = readinessProblems(readiness.data);
        if (missing.length) {
            needs.push({
                what: `${some(missing.length, 'required setting')} ${missing.length === 1 ? 'is' : 'are'} missing`,
                detail: missing.join(', '),
                action: 'See what to set',
                to: '/admin/infrastructure/readiness',
            });
        }
        if (failing.length) {
            needs.push({
                what: `${some(failing.length, 'health check')} ${failing.length === 1 ? 'fails' : 'fail'}`,
                detail: failing.join(', '),
                action: 'See why',
                to: '/admin/infrastructure/readiness',
            });
        }
    }
    if (waiting.failed) {
        needs.push({
            what: 'The comments could not be counted',
            detail: 'Some may be waiting for a decision.',
            action: 'Open comments',
            to: '/admin/content/comments',
        });
    }
    if (waiting.value) {
        needs.push({
            what: `${some(waiting.value, 'comment')} ${waiting.value === 1 ? 'waits' : 'wait'} for a decision`,
            action: 'Review',
            to: '/admin/content/comments',
        });
    }
    // The headline is said once, when everything it counts is in
    const looking = (platform && readiness.isPending) || waiting.looking;

    return (
        <div className="flex flex-col gap-12 pb-20">
            <section aria-labelledby="overview-verdict" className="flex flex-col gap-7">
                {looking ? (
                    <Skeleton className="h-14 max-w-[26rem] rounded-lg" aria-busy="true" />
                ) : (
                    <h1
                        id="overview-verdict"
                        className="text-[clamp(2.25rem,4.6vw,3.5rem)] font-semibold leading-none tracking-[-0.05em]"
                    >
                        {verdict(needs.length)}
                    </h1>
                )}
                {!looking && needs.length === 0 && (
                    <p className="-mt-2 text-lg text-muted-foreground">
                        {platform
                            ? 'Every required setting is in place and every check passes.'
                            : 'You are up to date.'}
                    </p>
                )}
                {!looking && needs.length > 0 && (
                    <ul className="flex flex-col divide-y border-y">
                        {needs.map((need) => (
                            <li key={need.what} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
                                <div className="min-w-0 flex-1 basis-64">
                                    <p className="font-medium">{need.what}</p>
                                    {need.detail && (
                                        <p className="mt-0.5 break-words font-mono text-[0.8125rem] text-muted-foreground">
                                            {need.detail}
                                        </p>
                                    )}
                                </div>
                                <Button asChild variant="outline" size="sm">
                                    <Link to={need.to}>{need.action}</Link>
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {platform && (
                <StatGroup>
                    <TotalStat label="People" total={people} />
                    <TotalStat label="Organizations" total={organizations} />
                    {has('/admin/content/blog') && <TotalStat label="Posts" total={posts} />}
                    <Stat
                        label="Packages installed"
                        value={
                            readiness.data?.app.packages.length ??
                            (readiness.isError ? '?' : <Skeleton className="h-7 w-14" />)
                        }
                        foot={readiness.data?.app.environment}
                    />
                </StatGroup>
            )}

            {has('/admin/security/audit') && <Lately />}

            <div className="flex flex-col">
                {groups.map((group) => (
                    <DirectoryGroup key={group.id} id={group.id} label={group.label}>
                        {group.items.map((item) => (
                            <DirectoryRow
                                key={item.href}
                                to={item.href}
                                icon={item.icon}
                                label={item.title}
                                description={item.description}
                                external={item.external}
                                mark={item.premium ? <PremiumMark iconOnly /> : null}
                            />
                        ))}
                    </DirectoryGroup>
                ))}
            </div>
        </div>
    );
}

/** The last few entries of the audit log. Nothing yet means nothing here: an empty box would only say so twice. */
function Lately() {
    // More than are shown, because entries that repeat fold into one
    const { data } = useAuditLogs({ page: '1', perPage: '40' });
    const runs = auditRuns(data?.data ?? []).slice(0, 6);
    if (runs.length === 0) return null;
    return (
        <PageSection
            title="Lately"
            actions={
                <Button asChild variant="ghost" size="sm">
                    <Link to="/admin/security/audit">Open the audit log</Link>
                </Button>
            }
        >
            <ol
                className={cn(
                    'grid grid-cols-1 gap-x-12',
                    // Down the first column, then the second; the few of a quiet day get the whole width
                    runs.length > 3 && 'lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-3',
                )}
            >
                {runs.map(({ entry, times }) => (
                    <li key={entry.id} className="flex items-baseline gap-4 border-b py-3 text-sm">
                        <span
                            className={cn(
                                'flex min-w-0 flex-1',
                                entry.status === 'success' ? 'text-muted-foreground' : 'text-destructive-text',
                            )}
                        >
                            <span className="truncate">
                                <span className="font-medium text-foreground">{auditWho(entry)}</span>{' '}
                                {auditSentence(entry)}
                            </span>
                            {times > 1 && <span className="shrink-0 whitespace-pre">, {times} times</span>}
                        </span>
                        <RelativeTime value={entry.created_at} className="shrink-0 text-muted-foreground" />
                    </li>
                ))}
            </ol>
        </PageSection>
    );
}
