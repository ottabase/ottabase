import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { getErrorMessage } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    cn,
    ConfirmDialog,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    Input,
    PageHeader,
    PageSection,
    Pager,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    Status,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    Textarea,
    toast,
    Verdict,
} from '@ottabase/ui';
import { relativeTime } from '@ottabase/utils/timezone';
import { CalendarClock, Pause, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DayLine, type DayComb, type DayMark } from '../DayLine';
import { SheetError } from '../SheetError';
import { listed, some, someStart } from '../words';
import {
    byNextRun,
    clampCronPage,
    DAY,
    describeCron,
    formatCronPayload,
    isOverdue,
    hoursOf,
    nextRunOf,
    runsAllDay,
    runsInDay,
    utcTime,
} from './cron-page-utils';

interface ScheduledTask {
    id: string;
    name: string;
    description: string | null;
    schedule: string;
    taskType: string;
    task: string;
    payload: string | null;
    isActive: boolean;
    timezone: string | null;
    lastRunAt: string | null;
    nextRunAt: string | null;
    lastStatus: string | null;
    lastError: string | null;
    runCount: number;
    failCount: number;
    createdAt: string;
    updatedAt: string;
}

interface CronOverview {
    tasks: ScheduledTask[];
    pagination: {
        page: number;
        perPage: number;
        total: number;
        totalPages: number;
        hasNextPage: boolean;
        hasPrevPage: boolean;
    };
    registeredHandlers: Array<{ name: string; description: string }>;
    stats: {
        total: number;
        active: number;
        totalRuns: number;
        totalFails: number;
    };
}

const code = 'font-mono text-[0.875em]';

const CRON_PRESETS = [
    { label: 'Every minute', value: '* * * * *' },
    { label: 'Every 5 minutes', value: '*/5 * * * *' },
    { label: 'Every 15 minutes', value: '*/15 * * * *' },
    { label: 'Every 30 minutes', value: '*/30 * * * *' },
    { label: 'Hourly', value: '0 * * * *' },
    { label: 'Daily at midnight', value: '0 0 * * *' },
    { label: 'Daily at 9am', value: '0 9 * * *' },
    { label: 'Weekly (Sunday)', value: '0 0 * * 0' },
    { label: 'Monthly (1st)', value: '0 0 1 * *' },
    { label: 'Weekdays at 9am', value: '0 9 * * 1-5' },
];

/** When it runs next. A time that has passed is a task waiting for the next minute, or one that nothing came to run. */
function NextRun({ task, now }: { task: ScheduledTask; now: number }) {
    if (!task.isActive) return <>Paused</>;
    if (isOverdue(task, now)) {
        return (
            <span className="text-warning-text">
                Was due <RelativeTime value={task.nextRunAt} />
            </span>
        );
    }
    if (task.nextRunAt && new Date(task.nextRunAt).getTime() <= now) return <>Due now</>;
    if (task.nextRunAt && new Date(task.nextRunAt).getTime() - now < 60_000) return <>Within a minute</>;
    return <RelativeTime value={task.nextRunAt} fallback="Not set" />;
}

/** One word for a task: paused outranks how its last run went. */
function cronState(task: ScheduledTask) {
    if (!task.isActive) return 'paused';
    return task.lastStatus ?? 'never';
}

/** Whether the last run went wrong and the next one is still to come: the only thing on the page that needs somebody. */
const failing = (task: ScheduledTask) => task.isActive && task.lastStatus === 'failed';

/** How the last run went, in words, and in a colour only when it failed or is still going. */
function LastRun({ task }: { task: ScheduledTask }) {
    if (task.lastStatus === 'failed' || task.lastStatus === 'running') {
        return (
            <span className="flex flex-col items-start gap-1">
                <Status domain="cron" value={task.lastStatus} />
                <RelativeTime value={task.lastRunAt} fallback="" className="text-xs text-muted-foreground" />
            </span>
        );
    }
    if (!task.lastRunAt) return <span className="text-muted-foreground">Never run</span>;
    return (
        <span className="text-muted-foreground">
            Succeeded <RelativeTime value={task.lastRunAt} />
        </span>
    );
}

type Judged = Pick<ScheduledTask, 'name' | 'isActive' | 'lastStatus' | 'schedule' | 'nextRunAt'>;

/** The page's answer: is anything wrong with what runs on its own. */
export function cronVerdict(tasks: Judged[], now: number): { title: string; tone: 'plain' | 'warn' | 'bad' } {
    const active = tasks.filter((task) => task.isActive);
    if (active.length === 0) return { title: 'Everything is paused', tone: 'warn' };
    const late = active.filter((task) => isOverdue(task, now));
    // Every one of them late is not bad luck: nothing is looking at the clock
    if (late.length === active.length) return { title: 'The clock is not running', tone: 'bad' };
    const wrong = active.filter((task) => task.lastStatus === 'failed');
    if (wrong.length === 1) return { title: `${wrong[0].name} failed on its last run`, tone: 'bad' };
    if (wrong.length > 1) return { title: `${someStart(wrong.length, 'task')} failed on their last run`, tone: 'bad' };
    if (late.length > 0) {
        return { title: `${someStart(late.length, 'task')} ${late.length === 1 ? 'is' : 'are'} overdue`, tone: 'warn' };
    }
    return { title: 'Nothing failed on its last run', tone: 'plain' };
}

const NEW_TASK = {
    name: '',
    description: '',
    schedule: '0 0 * * *',
    taskType: 'handler',
    task: '',
    payload: '',
    isActive: true,
};

export function AdminCronPage() {
    const [page, setPage] = useState(1);
    const [isCreating, setIsCreating] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);
    const [newTask, setNewTask] = useState(NEW_TASK);
    /** The task under the pointer, on the line or in the table: it lights up in both. */
    const [aimed, setAimed] = useState<string | null>(null);
    /** The stroke itself, when it is the line that is pointed at. */
    const [mark, setMark] = useState<DayMark | null>(null);
    // The line starts now, and now moves on while the page is open
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);
    const [payloadError, setPayloadError] = useState<string | null>(null);
    const [deleteDialog, setDeleteDialog] = useState<{ taskId: string; taskName: string } | null>(null);

    // Validate payload is valid JSON (or empty)
    const validatePayload = (payload: string): boolean => {
        if (!payload.trim()) {
            setPayloadError(null);
            return true;
        }
        try {
            JSON.parse(payload);
            setPayloadError(null);
            return true;
        } catch {
            setPayloadError('This is not valid JSON. Fix it or leave it empty.');
            return false;
        }
    };

    // Fetch cron overview
    const {
        data: overview,
        isLoading,
        isFetching,
        error,
        refetch,
    } = useApiQuery<CronOverview>({
        entity: 'scheduled_tasks',
        queryKey: ['admin', 'cron', 'overview', page],
        endpoint: `/api/admin/cron?page=${page}&per_page=50`,
        queryOptions: { refetchInterval: 30000, meta: { errorPresentation: 'inline' } },
    });

    useEffect(() => {
        if (!overview?.pagination) return;
        const clamped = clampCronPage(page, overview.pagination.totalPages);
        if (clamped !== page) setPage(clamped);
    }, [overview?.pagination, page]);

    const createMutation = useApiMutation<ScheduledTask, typeof newTask>({
        endpoint: '/api/admin/cron',
        method: 'POST',
        invalidateEntities: ['scheduled_tasks'],
        mutationOptions: {
            onSuccess: (_task, sent) => {
                toast.success(`${sent.name} is on the clock`);
                setIsCreating(false);
                setPage(1);
                setPayloadError(null);
                setNewTask(NEW_TASK);
            },
            // Said in the sheet, which stays open with what was typed
            meta: { errorPresentation: 'inline' },
        },
    });

    const toggleMutation = useApiMutation<unknown, string>({
        endpoint: (taskId) => `/api/admin/cron/${taskId}/toggle`,
        method: 'POST',
        invalidateEntities: ['scheduled_tasks'],
        mutationOptions: {
            onError: (err) => toast.error('It is as it was', { description: getErrorMessage(err) }),
        },
    });

    const deleteMutation = useApiMutation<unknown, string>({
        endpoint: (taskId) => `/api/admin/cron/${taskId}`,
        method: 'DELETE',
        invalidateEntities: ['scheduled_tasks'],
        mutationOptions: {
            onSuccess: () => {
                setDeleteDialog(null);
                setOpenId(null);
            },
            onError: (err) => toast.error('The task was not deleted', { description: getErrorMessage(err) }),
        },
    });

    const runNowMutation = useApiMutation<unknown, string>({
        endpoint: (taskId) => `/api/admin/cron/${taskId}/run`,
        method: 'POST',
        invalidateEntities: ['scheduled_tasks'],
        mutationOptions: {
            onSuccess: (_answer, taskId) => toast.success(`${nameOf(taskId)} ran and finished`),
            // The task keeps what went wrong, so the list has to be read again to show it
            onError: (err, taskId) => {
                toast.error(`${nameOf(taskId)} did not finish`, { description: getErrorMessage(err) });
                void refetch();
            },
        },
    });

    const handleCreateTask = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newTask.task) {
            return; // Handler is required
        }
        if (!validatePayload(newTask.payload)) {
            return;
        }
        createMutation.mutate(newTask);
    };

    const handleConfirmDelete = () => {
        if (deleteDialog) {
            deleteMutation.mutate(deleteDialog.taskId);
        }
    };

    const stats = overview?.stats;
    const stored = overview?.tasks;
    const tasks = useMemo(() => byNextRun(stored ?? [], now), [stored, now]);
    const nameOf = (taskId: string) => stored?.find((task) => task.id === taskId)?.name ?? 'The task';
    const none = overview !== undefined && tasks.length === 0;
    const day = useMemo(() => {
        const marks: DayMark[] = [];
        const combs: DayComb[] = [];
        for (const task of tasks) {
            if (!task.isActive) continue;
            const runs = runsInDay(task.schedule, now) ?? [];
            const bad = failing(task);
            if (runsAllDay(runs)) combs.push({ id: task.id, at: runs, bad });
            else {
                // One that is overdue stands at the start of the line, before the runs its schedule still brings
                const due = nextRunOf(task, now) === now ? [now] : [];
                marks.push(...[...due, ...runs].map((at) => ({ id: task.id, at, bad })));
            }
        }
        return { marks: marks.sort((a, b) => a.at - b.at), combs };
    }, [tasks, now]);
    const aimedTask = tasks.find((task) => task.id === aimed);
    const verdict = cronVerdict(tasks, now);
    const wrong = tasks.filter(failing);
    const active = tasks.filter((task) => task.isActive);
    const stopped = active.length > 0 && active.every((task) => isOverdue(task, now));
    const oldest = stopped ? tasks[0].nextRunAt : null;
    const point = (next: DayMark | null) => {
        setMark(next);
        setAimed(next?.id ?? null);
    };
    const open = tasks.find((task) => task.id === openId) ?? null;
    const runningId = runNowMutation.isPending ? runNowMutation.variables : null;

    const newButton = (
        <Button
            onClick={() => {
                createMutation.reset();
                setIsCreating(true);
            }}
        >
            <Plus className="draw-line" />
            New task
        </Button>
    );
    const newRuns = runsInDay(newTask.schedule, now);

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Scheduled tasks"
                description="Everything the app does on a clock. The Worker looks once a minute and runs what is due. Times are in UTC."
                actions={
                    <>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Refresh"
                            loading={isFetching && !isLoading}
                            onClick={() => refetch()}
                        >
                            <RefreshCw className="draw-line" />
                        </Button>
                        {!none && newButton}
                    </>
                }
            />

            {error && !overview ? (
                <ApiErrorDisplay what="The scheduled tasks" error={error} onRetry={() => refetch()} />
            ) : isLoading ? (
                <>
                    <Verdict loading title="" description="Reading the clock">
                        <div className="h-16" />
                    </Verdict>
                    <SkeletonRows label="Loading scheduled tasks" rows={6} />
                </>
            ) : none ? (
                <Empty>
                    <EmptyIcon>
                        <CalendarClock />
                    </EmptyIcon>
                    <EmptyTitle>Nothing is scheduled</EmptyTitle>
                    <EmptyDescription>
                        Put one of the app's handlers on a clock, and it runs from then on.
                    </EmptyDescription>
                    <EmptyContent>{newButton}</EmptyContent>
                </Empty>
            ) : (
                <>
                    <Verdict
                        {...verdict}
                        description={
                            <div className="flex flex-col gap-1">
                                {stopped ? (
                                    <p>
                                        Everything that was due is waiting
                                        {oldest && (
                                            <>
                                                , the first of it was due <RelativeTime value={oldest} />
                                            </>
                                        )}
                                        . A deployed Worker needs its cron trigger,{' '}
                                        <code className={code}>* * * * *</code> in{' '}
                                        <code className={code}>wrangler.jsonc</code>. On your own machine nothing looks
                                        at the clock, and Run now is the way.
                                    </p>
                                ) : (
                                    wrong.length === 1 && wrong[0].lastError && <p>{wrong[0].lastError}</p>
                                )}
                                {(stopped ? wrong.length > 0 : wrong.length > 1) && (
                                    <p>
                                        {listed(wrong.map((task) => task.name))} failed on{' '}
                                        {wrong.length === 1 ? 'its' : 'their'} last run.
                                    </p>
                                )}
                                <p className="text-sm">
                                    {some(stats?.total ?? 0, 'task')}
                                    {stats &&
                                        stats.active < stats.total &&
                                        `, ${stats.total - stats.active} paused`}. {some(stats?.totalRuns ?? 0, 'run')}{' '}
                                    so far, {(stats?.totalFails ?? 0).toLocaleString()} failed.
                                </p>
                            </div>
                        }
                        actions={
                            !stopped &&
                            wrong.length === 1 && (
                                <Button variant="outline" onClick={() => setOpenId(wrong[0].id)}>
                                    Open the task
                                </Button>
                            )
                        }
                    >
                        <div className="flex flex-col gap-2">
                            <DayLine
                                from={now}
                                to={now + DAY}
                                marks={day.marks}
                                combs={day.combs}
                                hours={hoursOf(now)}
                                aimed={aimed}
                                onAim={point}
                                onPick={({ id }) => setOpenId(id)}
                            />
                            <p aria-hidden="true" className="h-5 truncate text-sm text-muted-foreground">
                                {aimedTask ? (
                                    <>
                                        <span className="font-mono text-[0.8125rem] font-medium text-foreground">
                                            {aimedTask.name}
                                        </span>
                                        {', '}
                                        {mark
                                            ? mark.at <= now
                                                ? 'due now'
                                                : `${utcTime(mark.at)}, ${relativeTime(new Date(mark.at))}`
                                            : (describeCron(aimedTask.schedule) ?? aimedTask.schedule).toLowerCase()}
                                        {failing(aimedTask) && (
                                            <span className="text-destructive-text">, failed last time</span>
                                        )}
                                    </>
                                ) : (
                                    <span className="max-sm:hidden">
                                        The next 24 hours, a stroke for each run.
                                        {day.combs.length > 0 && ' What runs all day is the line itself.'}
                                    </span>
                                )}
                            </p>
                        </div>
                    </Verdict>

                    <div className="flex flex-col gap-3">
                        <div className="overflow-hidden rounded-xl border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Task</TableHead>
                                        <TableHead className="max-lg:hidden">Schedule</TableHead>
                                        <TableHead>Last run</TableHead>
                                        <TableHead className="max-lg:hidden">Next run</TableHead>
                                        <TableHead>
                                            <span className="sr-only">Actions</span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {tasks.map((task) => (
                                        <TableRow
                                            key={task.id}
                                            interactive
                                            className={cn(aimed === task.id && 'bg-muted')}
                                            onClick={() => setOpenId(task.id)}
                                            onPointerEnter={() => setAimed(task.id)}
                                            onPointerLeave={() => setAimed(null)}
                                            onFocus={() => setAimed(task.id)}
                                            onBlur={() => setAimed(null)}
                                        >
                                            <TableCell className="max-w-[26rem] whitespace-normal py-3 max-lg:max-w-[11.5rem]">
                                                {/* The name is the row's button, for the keyboard */}
                                                <button
                                                    type="button"
                                                    className="block max-w-full truncate rounded-sm text-left font-mono text-[0.8125rem] font-medium"
                                                    onClick={(event) => {
                                                        event.stopPropagation();
                                                        setOpenId(task.id);
                                                    }}
                                                >
                                                    {task.name}
                                                </button>
                                                {failing(task) && task.lastError ? (
                                                    <span className="line-clamp-2 text-[0.8125rem] text-destructive-text lg:line-clamp-1">
                                                        {task.lastError}
                                                    </span>
                                                ) : (
                                                    task.description && (
                                                        <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground max-lg:hidden">
                                                            {task.description}
                                                        </span>
                                                    )
                                                )}
                                                <span className="block text-[0.8125rem] text-muted-foreground lg:hidden">
                                                    {describeCron(task.schedule) ?? task.schedule}
                                                </span>
                                            </TableCell>
                                            <TableCell className="max-lg:hidden">
                                                <span className="block">{describeCron(task.schedule) ?? 'Custom'}</span>
                                                <code className="font-mono text-xs text-muted-foreground">
                                                    {task.schedule}
                                                </code>
                                            </TableCell>
                                            <TableCell className="max-lg:whitespace-normal max-lg:px-2">
                                                <LastRun task={task} />
                                            </TableCell>
                                            <TableCell className="text-muted-foreground max-lg:hidden">
                                                <NextRun task={task} now={now} />
                                            </TableCell>
                                            <TableCell className="w-px max-lg:pl-1 max-lg:pr-3">
                                                <div
                                                    className="flex justify-end max-lg:flex-col max-lg:items-center max-lg:gap-1"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        aria-label={`Run ${task.name} now`}
                                                        loading={runningId === task.id}
                                                        onClick={() => runNowMutation.mutate(task.id)}
                                                    >
                                                        <Play className="draw-line" />
                                                    </Button>
                                                    <Switch
                                                        className="self-center lg:ml-2"
                                                        checked={task.isActive}
                                                        disabled={toggleMutation.isPending}
                                                        aria-label={
                                                            task.isActive ? `Pause ${task.name}` : `Resume ${task.name}`
                                                        }
                                                        onCheckedChange={() => toggleMutation.mutate(task.id)}
                                                    />
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {overview && (
                            <Pager
                                page={overview.pagination.page}
                                totalPages={overview.pagination.totalPages}
                                total={overview.pagination.total}
                                noun="tasks"
                                onPage={setPage}
                            />
                        )}
                    </div>
                </>
            )}

            {(overview?.registeredHandlers?.length ?? 0) > 0 && (
                <PageSection
                    split
                    title="Handlers"
                    description="What a task can run. A package registers its own; yours go in the app's cron handlers."
                >
                    <ul className="flex flex-col divide-y">
                        {overview?.registeredHandlers.map((handler) => (
                            <li key={handler.name} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                                <code className="font-mono text-[0.8125rem] font-medium">{handler.name}</code>
                                {handler.description && (
                                    <span className="text-sm leading-relaxed text-muted-foreground">
                                        {handler.description}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </PageSection>
            )}

            {/* One task: what it is, how it went, and what can be done to it */}
            <Sheet open={open !== null} onOpenChange={(next) => !next && setOpenId(null)}>
                <SheetContent>
                    {open && (
                        <>
                            <SheetHeader>
                                <SheetTitle className="break-all font-mono text-base">{open.name}</SheetTitle>
                                <SheetDescription>{open.description ?? 'No description.'}</SheetDescription>
                            </SheetHeader>
                            <DataList>
                                <DataListItem>
                                    <DataListLabel>State</DataListLabel>
                                    <DataListValue>
                                        <Status domain="cron" value={cronState(open)} />
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Schedule</DataListLabel>
                                    <DataListValue className="flex flex-wrap items-center gap-2">
                                        {describeCron(open.schedule)}
                                        <Tag mono>{open.schedule}</Tag>
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Handler</DataListLabel>
                                    <DataListValue className="break-all font-mono text-[0.8125rem]">
                                        {open.task}
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Runs</DataListLabel>
                                    <DataListValue className="tabular-nums">
                                        {open.runCount.toLocaleString()}
                                        {open.failCount > 0 && (
                                            <span className="text-destructive-text">
                                                , {open.failCount.toLocaleString()} failed
                                            </span>
                                        )}
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Last run</DataListLabel>
                                    <DataListValue>
                                        <RelativeTime value={open.lastRunAt} />
                                    </DataListValue>
                                </DataListItem>
                                <DataListItem>
                                    <DataListLabel>Next run</DataListLabel>
                                    <DataListValue>
                                        <NextRun task={open} now={now} />
                                    </DataListValue>
                                </DataListItem>
                            </DataList>
                            {open.lastError && open.lastStatus === 'failed' && (
                                <Alert variant="destructive">
                                    <AlertTitle>The last run failed</AlertTitle>
                                    <AlertDescription>
                                        <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs">
                                            {open.lastError}
                                        </pre>
                                    </AlertDescription>
                                </Alert>
                            )}
                            {open.payload && (
                                <div className="flex flex-col gap-2">
                                    <h3 className="text-sm font-semibold">Payload</h3>
                                    <pre
                                        data-brand-scope="terminal"
                                        className="overflow-x-auto rounded-lg border bg-background p-4 font-mono text-xs leading-relaxed text-foreground"
                                    >
                                        {formatCronPayload(open.payload)}
                                    </pre>
                                </div>
                            )}
                            <SheetFooter>
                                <Button
                                    variant="danger"
                                    className="sm:mr-auto"
                                    onClick={() => setDeleteDialog({ taskId: open.id, taskName: open.name })}
                                >
                                    <Trash2 className="draw-line" />
                                    Delete
                                </Button>
                                <Button
                                    variant="outline"
                                    loading={toggleMutation.isPending}
                                    onClick={() => toggleMutation.mutate(open.id)}
                                >
                                    {open.isActive ? <Pause className="draw-line" /> : <Play className="draw-line" />}
                                    {open.isActive ? 'Pause' : 'Resume'}
                                </Button>
                                <Button loading={runningId === open.id} onClick={() => runNowMutation.mutate(open.id)}>
                                    <Play className="draw-line" />
                                    Run now
                                </Button>
                            </SheetFooter>
                        </>
                    )}
                </SheetContent>
            </Sheet>

            <Sheet
                open={isCreating}
                onOpenChange={(next) => {
                    setIsCreating(next);
                    if (!next) setPayloadError(null);
                }}
            >
                <SheetContent>
                    <SheetHeader>
                        <SheetTitle>New task</SheetTitle>
                        <SheetDescription>Run one of the app's handlers on a clock.</SheetDescription>
                    </SheetHeader>
                    <form onSubmit={handleCreateTask} className="flex flex-1 flex-col gap-6">
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor="name">Name</FieldLabel>
                                <Input
                                    id="name"
                                    className="font-mono"
                                    autoFocus
                                    placeholder="daily-cleanup"
                                    value={newTask.name}
                                    onChange={(e) => setNewTask({ ...newTask, name: e.target.value })}
                                    required
                                />
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="task">Handler</FieldLabel>
                                <Select
                                    value={newTask.task}
                                    onValueChange={(value) => setNewTask({ ...newTask, task: value })}
                                    required
                                >
                                    <SelectTrigger id="task">
                                        <SelectValue placeholder="Choose what it runs" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {overview?.registeredHandlers?.map((handler) => (
                                            <SelectItem key={handler.name} value={handler.name}>
                                                {handler.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </Field>
                            <Field data-invalid={newRuns ? undefined : true}>
                                <FieldLabel htmlFor="schedule">Schedule</FieldLabel>
                                <Select
                                    value={
                                        CRON_PRESETS.some((p) => p.value === newTask.schedule) ? newTask.schedule : ''
                                    }
                                    onValueChange={(value) => setNewTask({ ...newTask, schedule: value })}
                                >
                                    <SelectTrigger aria-label="Common schedules">
                                        <SelectValue placeholder="Custom" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {CRON_PRESETS.map((preset) => (
                                            <SelectItem key={preset.value} value={preset.value}>
                                                {preset.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Input
                                    id="schedule"
                                    className="font-mono"
                                    spellCheck={false}
                                    aria-invalid={newRuns ? undefined : true}
                                    value={newTask.schedule}
                                    onChange={(e) => setNewTask({ ...newTask, schedule: e.target.value })}
                                />
                                {newRuns ? (
                                    <>
                                        <FieldDescription>
                                            {describeCron(newTask.schedule) ?? 'A schedule of its own'}, in UTC.{' '}
                                            {newRuns.length === 0
                                                ? 'Not once in the next 24 hours.'
                                                : `${some(newRuns.length, 'run')} in the next 24 hours.`}
                                        </FieldDescription>
                                        {/* What was typed, drawn: a schedule read wrong shows here first */}
                                        <DayLine
                                            from={now}
                                            to={now + DAY}
                                            hours={hoursOf(now).filter((hour) => !hour.minor)}
                                            marks={runsAllDay(newRuns) ? [] : newRuns.map((at) => ({ id: 'new', at }))}
                                            combs={runsAllDay(newRuns) ? [{ id: 'new', at: newRuns }] : []}
                                            aimed="new"
                                        />
                                    </>
                                ) : (
                                    <FieldError>
                                        Five fields with a space between them: minute, hour, day, month, weekday.
                                    </FieldError>
                                )}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="description">Description</FieldLabel>
                                <Input
                                    id="description"
                                    placeholder="What this task does"
                                    value={newTask.description}
                                    onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                                />
                            </Field>
                            <Field data-invalid={payloadError ? true : undefined}>
                                <FieldLabel htmlFor="payload">Payload</FieldLabel>
                                <Textarea
                                    id="payload"
                                    placeholder='{"key": "value"}'
                                    className="font-mono"
                                    aria-invalid={payloadError ? true : undefined}
                                    value={newTask.payload}
                                    onChange={(e) => {
                                        const value = e.target.value;
                                        setNewTask({ ...newTask, payload: value });
                                        validatePayload(value);
                                    }}
                                />
                                {payloadError ? (
                                    <FieldError>{payloadError}</FieldError>
                                ) : (
                                    <FieldDescription>JSON the handler receives. Optional.</FieldDescription>
                                )}
                            </Field>
                            <Field orientation="horizontal">
                                <Switch
                                    id="isActive"
                                    checked={newTask.isActive}
                                    onCheckedChange={(checked) => setNewTask({ ...newTask, isActive: checked })}
                                />
                                <FieldLabel htmlFor="isActive">Start it right away</FieldLabel>
                            </Field>
                        </FieldGroup>

                        {createMutation.isError && (
                            <SheetError
                                title="The task was not created"
                                reason={getErrorMessage(createMutation.error)}
                            />
                        )}
                        <SheetFooter>
                            <Button type="button" variant="ghost" onClick={() => setIsCreating(false)}>
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                loading={createMutation.isPending}
                                disabled={!newTask.task || !newTask.name.trim() || !newRuns}
                            >
                                Create task
                            </Button>
                        </SheetFooter>
                    </form>
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleteDialog !== null}
                onOpenChange={(open) => !open && setDeleteDialog(null)}
                title="Delete this task?"
                description={
                    <>
                        <span className="font-mono text-foreground">{deleteDialog?.taskName}</span> stops running, and
                        what is known about its runs goes with it.
                    </>
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={handleConfirmDelete}
                confirmProps={{ disabled: deleteMutation.isPending }}
                cancelProps={{ disabled: deleteMutation.isPending }}
            />
        </div>
    );
}
