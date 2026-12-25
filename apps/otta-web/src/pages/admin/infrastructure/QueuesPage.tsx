import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { api, getErrorMessage } from '@/lib/api';
import { useApiMutation } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    ConfirmDialog,
    CountBadge,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    Stat,
    StatGroup,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
    TickLine,
    toast,
    Verdict,
} from '@ottabase/ui';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import { useQuery } from '@tanstack/react-query';
import { Layers, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { some } from '../words';
import {
    duration,
    jobTypes,
    queueVerdict,
    SCHEDULED_RUN_TYPE,
    successRate,
    type DeadJob,
    type ProcessedJob,
    type QueueOverview,
} from './queue-jobs';

type View = 'types' | 'done' | 'failed' | 'dead';
type Asking = { what: 'retry-all' | 'delete-all' | 'reset' } | { what: 'delete'; job: DeadJob };

/** The page says what did not load, where it would be: no toast repeats it. */
const SAID_HERE = { meta: { errorPresentation: 'inline' } };

/**
 * /admin/infrastructure/queues: is background work getting done, and what gave up. Jobs that gave up come first, with
 * what to do about them; the numbers above the list are also the way into it.
 */
export function AdminQueuePage() {
    const [view, setView] = useState<View>('types');
    const [openJob, setOpenJob] = useState<DeadJob | ProcessedJob | null>(null);
    const [asking, setAsking] = useState<Asking | null>(null);

    const {
        data: overview,
        isLoading,
        isFetching,
        error,
        refetch,
    } = useQuery({
        queryKey: ['admin', 'queues', 'overview'],
        queryFn: () => api<QueueOverview>('/api/admin/queues'),
        refetchInterval: 10_000,
        ...SAID_HERE,
    });
    const done = useQuery({
        queryKey: ['admin', 'queues', 'processed'],
        queryFn: () => api<{ jobs: ProcessedJob[] }>('/api/admin/queues/processed'),
        enabled: view === 'done',
        ...SAID_HERE,
    });
    const failed = useQuery({
        queryKey: ['admin', 'queues', 'failed'],
        queryFn: () => api<{ jobs: ProcessedJob[] }>('/api/admin/queues/failed'),
        enabled: view === 'failed',
        ...SAID_HERE,
    });
    const dead = useQuery({
        queryKey: ['admin', 'queues', 'dlq'],
        queryFn: () => api<{ jobs: DeadJob[]; hasMore: boolean }>('/api/admin/queues/dlq?limit=100'),
        enabled: view === 'dead',
        ...SAID_HERE,
    });

    const invalidateKeys = [['admin', 'queues']];
    const settle = (text: string) => ({
        onSuccess: () => {
            toast.success(text);
            setAsking(null);
            setOpenJob(null);
        },
        onError: (err: unknown) => {
            toast.error('That did not work', { description: getErrorMessage(err) });
            setAsking(null);
        },
    });
    const retryOne = useApiMutation<unknown, string>({
        endpoint: (jobId) => `/api/admin/queues/dlq/${jobId}/retry`,
        method: 'POST',
        invalidateKeys,
        mutationOptions: settle('Sent again'),
    });
    const deleteOne = useApiMutation<unknown, string>({
        endpoint: (jobId) => `/api/admin/queues/dlq/${jobId}`,
        method: 'DELETE',
        invalidateKeys,
        mutationOptions: settle('Job deleted'),
    });
    const retryAll = useApiMutation<{ success: number; failed: number }>({
        endpoint: '/api/admin/queues/dlq/retry-all',
        method: 'POST',
        invalidateKeys,
        mutationOptions: {
            ...settle(''),
            onSuccess: (result) => {
                setAsking(null);
                const text = `${some(result.success, 'job')} sent again`;
                if (result.failed > 0) toast.warning(text, { description: `${result.failed} could not be sent.` });
                else toast.success(text);
            },
        },
    });
    const deleteAll = useApiMutation<{ deleted: number }>({
        endpoint: '/api/admin/queues/dlq',
        method: 'DELETE',
        invalidateKeys,
        mutationOptions: {
            ...settle(''),
            onSuccess: (result) => {
                setAsking(null);
                toast.success(`${some(result.deleted, 'job')} deleted`);
            },
        },
    });
    const resetStats = useApiMutation({
        endpoint: '/api/admin/queues/reset-stats',
        method: 'POST',
        invalidateKeys,
        mutationOptions: settle('Counting from zero'),
    });

    const stats = overview?.stats;
    const deadCount = stats?.totalDLQ ?? 0;
    const bound = overview?.queueBinding === 'configured';
    const rate = stats ? successRate({ processed: stats.totalProcessed, failed: stats.totalFailed }) : null;
    const busy = [retryAll, deleteAll, deleteOne, resetStats].some((mutation) => mutation.isPending);

    const confirm = () => {
        if (!asking) return;
        if (asking.what === 'retry-all') retryAll.mutate({});
        else if (asking.what === 'delete-all') deleteAll.mutate({});
        else if (asking.what === 'reset') resetStats.mutate({});
        else if ('job' in asking) deleteOne.mutate(asking.job.id);
    };

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Queues"
                description="Work the app does after it has answered: mail, webhooks, reports. A job that fails is tried again, then set aside here."
                actions={
                    <>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Refresh"
                            loading={isFetching && !isLoading}
                            onClick={() => void refetch()}
                        >
                            <RefreshCw className="draw-line" />
                        </Button>
                        <Button
                            variant="outline"
                            disabled={!stats || stats.totalDispatched + stats.totalProcessed + stats.totalFailed === 0}
                            onClick={() => setAsking({ what: 'reset' })}
                        >
                            <RotateCcw className="draw-line" />
                            Reset the counts
                        </Button>
                    </>
                }
            />

            {error ? (
                <ApiErrorDisplay what="The queue" error={error} onRetry={() => refetch()} />
            ) : isLoading || !overview || !stats ? (
                <SkeletonRows label="Loading the queue" rows={5} />
            ) : (
                <>
                    <Verdict
                        {...queueVerdict(bound, deadCount)}
                        description={
                            !bound ? (
                                <>
                                    Add the <code className="font-mono text-[0.875em]">OBCF_QUEUE</code> binding to{' '}
                                    <code className="font-mono text-[0.875em]">wrangler.jsonc</code> and deploy.
                                </>
                            ) : deadCount > 0 ? (
                                'Fix what stopped them, then send them again. They are kept for 7 days.'
                            ) : (
                                'What was asked for got done, or is still being tried.'
                            )
                        }
                        actions={
                            deadCount > 0 &&
                            view !== 'dead' && (
                                <Button variant="outline" onClick={() => setView('dead')}>
                                    Look at them
                                </Button>
                            )
                        }
                    />
                    <StatGroup>
                        <Stat label="Waiting" value={overview.pendingCount} foot="Not listed by Cloudflare until run" />
                        <Stat
                            label="Done"
                            value={stats.totalProcessed.toLocaleString()}
                            foot={rate ? `${rate} of those that ended` : 'Nothing has ended yet'}
                            pressed={view === 'done'}
                            onClick={() => setView('done')}
                        />
                        <Stat
                            label="Failed"
                            value={stats.totalFailed.toLocaleString()}
                            foot="After every try"
                            tone={stats.totalFailed > 0 ? 'red' : undefined}
                            pressed={view === 'failed'}
                            onClick={() => setView('failed')}
                        />
                        <Stat
                            label="Set aside"
                            value={deadCount}
                            foot="Yours to retry, for 7 days"
                            tone={deadCount > 0 ? 'red' : undefined}
                            pressed={view === 'dead'}
                            onClick={() => setView('dead')}
                        />
                    </StatGroup>

                    <Tabs value={view} onValueChange={(value) => setView(value as View)}>
                        <TabsList>
                            <TabsTrigger value="types">Kinds of job</TabsTrigger>
                            <TabsTrigger value="done">Done</TabsTrigger>
                            <TabsTrigger value="failed">
                                Failed {stats.totalFailed > 0 && <CountBadge>{stats.totalFailed}</CountBadge>}
                            </TabsTrigger>
                            <TabsTrigger value="dead">
                                Set aside {deadCount > 0 && <CountBadge brand>{deadCount}</CountBadge>}
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="types">
                            <TypesTable overview={overview} />
                        </TabsContent>

                        <TabsContent value="done">
                            <JobsTable
                                loading={done.isLoading}
                                error={done.error}
                                onRetry={() => void done.refetch()}
                                jobs={done.data?.jobs.filter((job) => job.status === 'completed') ?? []}
                                empty="Nothing finished in the last 24 hours"
                                hint="Jobs show up here for a day after they are done."
                                onOpen={setOpenJob}
                            />
                        </TabsContent>

                        <TabsContent value="failed">
                            <JobsTable
                                loading={failed.isLoading}
                                error={failed.error}
                                onRetry={() => void failed.refetch()}
                                jobs={failed.data?.jobs ?? []}
                                empty="No job has failed"
                                hint="A job counts as failed once every try is used up."
                                good
                                onOpen={setOpenJob}
                            />
                        </TabsContent>

                        <TabsContent value="dead" className="flex flex-col gap-3">
                            {(dead.data?.jobs.length ?? 0) > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p className="text-sm text-muted-foreground">
                                        Kept for 7 days, then gone.
                                        {dead.data?.hasMore && ' These are the newest 100.'}
                                    </p>
                                    <div className="flex gap-2">
                                        <Button
                                            variant="danger"
                                            onClick={() => setAsking({ what: 'delete-all' })}
                                            disabled={busy}
                                        >
                                            <Trash2 className="draw-line" />
                                            Delete all
                                        </Button>
                                        <Button onClick={() => setAsking({ what: 'retry-all' })} disabled={busy}>
                                            <RotateCcw className="draw-line" />
                                            Send all again
                                        </Button>
                                    </div>
                                </div>
                            )}
                            <JobsTable
                                loading={dead.isLoading}
                                error={dead.error}
                                onRetry={() => void dead.refetch()}
                                jobs={dead.data?.jobs ?? []}
                                empty="Nothing is set aside"
                                hint="Every job got done, or is still being tried."
                                good
                                onOpen={setOpenJob}
                                actions={(job) => (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Send ${job.type} again`}
                                        loading={retryOne.isPending && retryOne.variables === job.id}
                                        onClick={() => retryOne.mutate(job.id)}
                                    >
                                        <RotateCcw className="draw-line" />
                                    </Button>
                                )}
                            />
                        </TabsContent>
                    </Tabs>
                </>
            )}

            <Sheet open={openJob !== null} onOpenChange={(next) => !next && setOpenJob(null)}>
                <SheetContent>
                    {openJob && (
                        <JobDetails
                            job={openJob}
                            retrying={retryOne.isPending}
                            onRetry={() => retryOne.mutate(openJob.id)}
                            onDelete={() => 'payload' in openJob && setAsking({ what: 'delete', job: openJob })}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={asking !== null}
                onOpenChange={(next) => !next && setAsking(null)}
                {...(asking?.what === 'retry-all'
                    ? {
                          title: `Send ${some(deadCount, 'job')} again?`,
                          description:
                              'Each one runs from the start. If the cause is still there, they come back here.',
                          primaryActionText: 'Send all again',
                      }
                    : asking?.what === 'delete-all'
                      ? {
                            title: 'Delete every job set aside?',
                            description:
                                'Their work is never done, and what they carried is lost. This cannot be undone.',
                            primaryActionText: 'Delete all',
                            tone: 'destructive' as const,
                        }
                      : asking?.what === 'reset'
                        ? {
                              title: 'Reset the counts?',
                              description:
                                  'The numbers on this page start from zero. Jobs are not touched. This cannot be undone.',
                              primaryActionText: 'Reset',
                              tone: 'destructive' as const,
                          }
                        : {
                              title: 'Delete this job?',
                              description:
                                  'Its work is never done, and what it carried is lost. This cannot be undone.',
                              primaryActionText: 'Delete',
                              tone: 'destructive' as const,
                          })}
                secondaryActionText="Cancel"
                onConfirm={confirm}
                confirmProps={{ disabled: busy }}
                cancelProps={{ disabled: busy }}
            />
        </div>
    );
}

/** What the app can run, and how each kind has gone. */
function TypesTable({ overview }: { overview: QueueOverview }) {
    const rows = jobTypes(overview);
    if (rows.length === 0) {
        return (
            <Empty>
                <EmptyIcon>
                    <Layers />
                </EmptyIcon>
                <EmptyTitle>The app handles no jobs yet</EmptyTitle>
                <EmptyDescription>
                    A package registers its own, and yours go in the app's queue handlers.
                </EmptyDescription>
            </Empty>
        );
    }
    return (
        <div className="overflow-hidden rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Kind</TableHead>
                        <TableHead className="max-sm:hidden">How it goes</TableHead>
                        <TableHead className="text-right">Done</TableHead>
                        <TableHead className="text-right">Failed</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => {
                        // A scheduled run is counted on its task, failed or not, so a rate here would mislead
                        const scheduled = row.type === SCHEDULED_RUN_TYPE;
                        const ended = row.processed + row.failed;
                        const bad = ended ? Math.max(row.failed ? 1 : 0, Math.round((row.failed / ended) * 20)) : 0;
                        return (
                            <TableRow key={row.type}>
                                <TableCell className="whitespace-normal py-3">
                                    <code className="block font-mono text-[0.8125rem] font-medium">{row.type}</code>
                                    {row.description && (
                                        <span className="text-[0.8125rem] text-muted-foreground">
                                            {row.description}
                                        </span>
                                    )}
                                </TableCell>
                                <TableCell className="max-sm:hidden">
                                    {scheduled || ended === 0 ? (
                                        <span className="text-muted-foreground">
                                            {scheduled ? 'Counted elsewhere' : 'Not run yet'}
                                        </span>
                                    ) : (
                                        <span className="flex items-center gap-3">
                                            {/* Twenty ticks for all that ended, the failed ones red */}
                                            <TickLine
                                                label={`${successRate(row)} done`}
                                                ticks={Array.from({ length: 20 }, (_, index) => ({
                                                    id: String(index),
                                                    tone: index >= 20 - bad ? 'bad' : 'ink',
                                                }))}
                                            />
                                            <span className="tabular-nums text-muted-foreground">
                                                {successRate(row)}
                                            </span>
                                        </span>
                                    )}
                                </TableCell>
                                <TableCell className="text-right">
                                    {scheduled ? '' : row.processed.toLocaleString()}
                                </TableCell>
                                <TableCell
                                    className={row.failed > 0 ? 'text-right text-destructive-text' : 'text-right'}
                                >
                                    {row.failed.toLocaleString()}
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}

const endedAt = (job: DeadJob | ProcessedJob) => ('failedAt' in job ? job.failedAt : job.processedAt);

function JobsTable<J extends DeadJob | ProcessedJob>({
    loading,
    error,
    jobs,
    empty,
    hint,
    good,
    onOpen,
    onRetry,
    actions,
}: {
    loading: boolean;
    error: unknown;
    onRetry: () => void;
    jobs: J[];
    empty: string;
    hint: string;
    /** An empty list is good news. */
    good?: boolean;
    onOpen: (job: J) => void;
    actions?: (job: J) => React.ReactNode;
}) {
    if (error) return <ApiErrorDisplay what="The jobs" error={error} onRetry={onRetry} />;
    if (loading) return <SkeletonRows label="Loading jobs" rows={4} />;
    if (jobs.length === 0) {
        return (
            <Empty tone={good ? 'green' : undefined}>
                <EmptyIcon>
                    <Layers />
                </EmptyIcon>
                <EmptyTitle>{empty}</EmptyTitle>
                <EmptyDescription>{hint}</EmptyDescription>
            </Empty>
        );
    }
    return (
        <div className="overflow-hidden rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Job</TableHead>
                        <TableHead className="max-lg:hidden">What it said</TableHead>
                        <TableHead className="text-right max-sm:hidden">Tries</TableHead>
                        <TableHead>When</TableHead>
                        {actions && (
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        )}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {jobs.map((job) => (
                        <TableRow key={job.id} interactive onClick={() => onOpen(job)}>
                            <TableCell className="py-2.5">
                                <button
                                    type="button"
                                    className="block rounded-sm font-mono text-[0.8125rem] font-medium"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onOpen(job);
                                    }}
                                >
                                    {job.type}
                                </button>
                                <span className="font-mono text-xs text-muted-foreground">{job.id.slice(0, 12)}</span>
                            </TableCell>
                            <TableCell className="max-w-[24rem] max-lg:hidden">
                                {job.error ? (
                                    <span className="block truncate text-destructive-text">{job.error}</span>
                                ) : (
                                    <span className="text-muted-foreground">
                                        {'duration' in job && job.duration
                                            ? `Done in ${duration(job.duration)}`
                                            : 'Done'}
                                    </span>
                                )}
                            </TableCell>
                            <TableCell className="text-right max-sm:hidden">{job.attempts}</TableCell>
                            <TableCell className="text-muted-foreground">
                                <RelativeTime value={endedAt(job)} />
                            </TableCell>
                            {actions && (
                                <TableCell className="w-px" onClick={(event) => event.stopPropagation()}>
                                    {actions(job)}
                                </TableCell>
                            )}
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

function JobDetails({
    job,
    retrying,
    onRetry,
    onDelete,
}: {
    job: DeadJob | ProcessedJob;
    retrying: boolean;
    onRetry: () => void;
    onDelete: () => void;
}) {
    const isDead = 'payload' in job;
    return (
        <>
            <SheetHeader>
                <SheetTitle className="break-words font-mono">{job.type}</SheetTitle>
                <SheetDescription>
                    {job.error ? 'Gave up' : 'Done'} <RelativeTime value={endedAt(job)} />
                </SheetDescription>
            </SheetHeader>
            {job.error && (
                <Alert variant="destructive">
                    <AlertTitle>What it said</AlertTitle>
                    <AlertDescription>
                        <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs">
                            {job.error}
                        </pre>
                    </AlertDescription>
                </Alert>
            )}
            <DataList>
                <DataListItem>
                    <DataListLabel>Job ID</DataListLabel>
                    <DataListValue className="break-all font-mono text-[0.8125rem]">{job.id}</DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Tries</DataListLabel>
                    <DataListValue className="tabular-nums">{job.attempts}</DataListValue>
                </DataListItem>
                {'duration' in job && job.duration !== undefined && (
                    <DataListItem>
                        <DataListLabel>Took</DataListLabel>
                        <DataListValue>{duration(job.duration)}</DataListValue>
                    </DataListItem>
                )}
            </DataList>
            {isDead && (
                <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">What it carries</h3>
                    <JsonEditor readOnly value={(job.payload ?? null) as JsonValue} rootLabel="payload" />
                </div>
            )}
            {isDead && (
                <SheetFooter>
                    <Button variant="danger" className="sm:mr-auto" onClick={onDelete}>
                        <Trash2 className="draw-line" />
                        Delete
                    </Button>
                    <Button loading={retrying} onClick={onRetry}>
                        <RotateCcw className="draw-line" />
                        Send again
                    </Button>
                </SheetFooter>
            )}
        </>
    );
}
