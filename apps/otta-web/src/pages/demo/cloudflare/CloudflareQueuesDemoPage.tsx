import { api, isApiError } from '@/lib/api';
import {
    Button,
    cn,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    NativeSelect,
    NativeSelectOption,
    NumberInput,
    Textarea,
    TickLine,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';
import { literal, ModeTag, useOwnerMode } from './service';

/** The kinds the app's queue knows how to run, each with a payload its handler understands. */
const JOBS = {
    'batch-task': {
        label: 'A small task',
        does: 'Does nothing but arrive. Good for watching.',
        payload: { taskNumber: 1, data: { key: 'value' } },
    },
    'process-order': {
        label: 'Process an order',
        does: 'Notes that an order changed its status.',
        payload: { orderId: 'FH-1042', userId: 'user-123' },
    },
    'sync-data': {
        label: 'Copy between systems',
        does: 'Stands in for a copy from one system to another.',
        payload: { source: 'crm', target: 'analytics', entityType: 'orders' },
    },
    'generate-report': {
        label: 'Write a report',
        does: 'Writes a report into the app’s private bucket, where it stays.',
        payload: { reportType: 'monthly-sales', params: { month: 1, year: 2027 } },
    },
    'send-email': {
        label: 'Send an email',
        does: 'Sends a real email when the app has a mail provider.',
        payload: {
            to: 'user@example.com',
            subject: 'Your proof is ready',
            template: 'default',
            body: '<p>Have a look before Friday.</p>',
        },
    },
} as const;
type JobType = keyof typeof JOBS;
const BATCH: JobType = 'batch-task';

const LONGEST = 43_200;
const LOOK_EVERY = 800;
/** After this long without news a job is left to the queue's own page. */
const PATIENCE = 90_000;
const KEPT = 6;

interface Job {
    id: number;
    type: JobType;
    count: number;
    delay: number;
    sentAt: number;
    /** How many have run, and how many of those went wrong. */
    ran: number;
    failed: number;
    landedAt: number | null;
    state: 'leaving' | 'waiting' | 'landed' | 'lost' | 'refused';
    error?: string;
    sample: boolean;
}

interface QueueStats {
    stats?: { byJobType?: Record<string, { processed: number; failed: number }> };
}
type Counts = Record<string, { ran: number; failed: number }>;

async function readCounts(): Promise<Counts> {
    const { stats } = await api<QueueStats>('/api/admin/queues');
    return Object.fromEntries(
        Object.entries(stats?.byJobType ?? {}).map(([type, one]) => [
            type,
            { ran: one.processed + one.failed, failed: one.failed },
        ]),
    );
}

function parse(text: string): { value: unknown; error?: string } {
    try {
        return { value: JSON.parse(text) };
    } catch {
        return { value: undefined, error: 'This is not valid JSON yet.' };
    }
}

export function CloudflareQueuesDemoPage() {
    const mode = useOwnerMode();
    const [type, setType] = useState<JobType>(BATCH);
    const [payload, setPayload] = useState(JSON.stringify(JOBS[BATCH].payload, null, 2));
    const [delay, setDelay] = useState(0);
    const [many, setMany] = useState(12);
    const [jobs, setJobs] = useState<Job[]>([]);
    const [now, setNow] = useState(Date.now());
    const next = useRef(1);
    /** The queue's own counters as they stood when the last count was taken. */
    const counts = useRef<Counts | null>(null);

    const { value, error } = parse(payload);
    const open = jobs.some((job) => job.state === 'waiting');
    const sending = jobs.some((job) => job.state === 'leaving');

    const change = (id: number, to: Partial<Job>) =>
        setJobs((all) => all.map((job) => (job.id === id ? { ...job, ...to } : job)));

    // While something waits, look at the counters and hand each arrival to the oldest job of its kind
    useEffect(() => {
        if (!open) return;
        const clock = setInterval(() => setNow(Date.now()), 250);
        let looking = false;
        const look = setInterval(async () => {
            if (looking) return;
            looking = true;
            try {
                const fresh = mode === 'live' ? await readCounts() : null;
                const before = counts.current;
                if (fresh) counts.current = fresh;
                setJobs((all) => {
                    const at = Date.now();
                    const arrived: Counts = {};
                    if (fresh && before)
                        for (const [kind, one] of Object.entries(fresh))
                            arrived[kind] = {
                                ran: Math.max(0, one.ran - (before[kind]?.ran ?? 0)),
                                failed: Math.max(0, one.failed - (before[kind]?.failed ?? 0)),
                            };
                    // Oldest first: a queue hands out what came first
                    return [...all]
                        .reverse()
                        .map((job): Job => {
                            if (job.state !== 'waiting') return job;
                            const late = at - job.sentAt - job.delay * 1000;
                            if (job.sample) {
                                const ran = Math.min(job.count, Math.max(0, Math.floor((late - 600) / 220) + 1));
                                return { ...job, ran, ...(ran === job.count && { state: 'landed', landedAt: at }) };
                            }
                            const left = arrived[job.type];
                            const took = Math.min(job.count - job.ran, left?.ran ?? 0);
                            if (left) left.ran -= took;
                            const wrong = Math.min(took, left?.failed ?? 0);
                            if (left) left.failed -= wrong;
                            const ran = job.ran + took;
                            if (ran === job.count)
                                return { ...job, ran, failed: job.failed + wrong, state: 'landed', landedAt: at };
                            return {
                                ...job,
                                ran,
                                failed: job.failed + wrong,
                                ...(late > PATIENCE && { state: 'lost' }),
                            };
                        })
                        .reverse();
                });
            } catch {
                // One missed look: the next one catches up
            } finally {
                looking = false;
            }
        }, LOOK_EVERY);
        return () => {
            clearInterval(clock);
            clearInterval(look);
        };
    }, [open, mode]);

    const send = async (kind: JobType, count: number, wait: number, body: unknown) => {
        if (mode === 'checking') return;
        const id = next.current++;
        const job: Job = {
            id,
            type: kind,
            count,
            delay: wait,
            sentAt: Date.now(),
            ran: 0,
            failed: 0,
            landedAt: null,
            state: 'leaving',
            sample: mode === 'sample',
        };
        setJobs((all) => [job, ...all].slice(0, KEPT));
        setNow(Date.now());
        try {
            if (mode === 'live') {
                // Where the counters stand before it leaves, or an arrival could not be told from an old one
                if (!open) counts.current = await readCounts();
                await api('/api/cloudflare/queues', { method: 'POST', body });
            } else {
                await new Promise((resolve) => setTimeout(resolve, 300));
            }
            change(id, { state: 'waiting', sentAt: Date.now() });
        } catch (problem) {
            change(id, {
                state: 'refused',
                error: isApiError(problem) ? problem.message : 'No answer from the Worker',
            });
        }
    };

    const sendOne = () => send(type, 1, delay, { type, payload: value, ...(delay > 0 ? { delay } : {}) });
    const sendMany = () =>
        send(BATCH, many, 0, {
            batch: Array.from({ length: many }, (_, index) => ({
                userId: `user-${index + 1}`,
                action: BATCH,
                data: { taskNumber: index + 1 },
            })),
        });

    const ready = mode !== 'checking' && !sending;
    const code = [
        "import { dispatch } from '@ottabase/queue';",
        '',
        `await dispatch(env.OBCF_QUEUE, ${literal(type)}, ${error ? '{ … }' : JSON.stringify(value, null, 4)}${
            delay > 0 ? `, { delay: ${delay} }` : ''
        });`,
        '',
        '// where the app lists its handlers',
        `registry.register(${literal(type)}, async (job) => {`,
        '    // throw, and the queue tries again later',
        '});',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="Work that can wait leaves the request. The visitor gets an answer now, and the job runs a moment later."
                actions={<ModeTag mode={mode} />}
            />

            <Stage
                title="Send a job and watch it land"
                description={
                    mode === 'sample'
                        ? 'These jobs run in the page. The live queue does the app’s real work, so it is for the app’s owner.'
                        : 'This is the app’s own queue. A job lands when the queue’s counters say so.'
                }
                code={code}
                language="ts"
                bleed
            >
                <div className="grid gap-x-10 gap-y-10 px-4 py-8 sm:p-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (ready && !error) void sendOne();
                        }}
                    >
                        <FieldGroup className="gap-5">
                            <Field>
                                <FieldLabel htmlFor="queue-type">Job</FieldLabel>
                                <NativeSelect
                                    id="queue-type"
                                    wrapperClassName="w-full"
                                    value={type}
                                    onChange={(event) => {
                                        const picked = event.target.value as JobType;
                                        setType(picked);
                                        setPayload(JSON.stringify(JOBS[picked].payload, null, 2));
                                    }}
                                >
                                    {Object.entries(JOBS).map(([kind, job]) => (
                                        <NativeSelectOption key={kind} value={kind}>
                                            {job.label}
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                                <FieldDescription>{JOBS[type].does}</FieldDescription>
                            </Field>
                            <Field data-invalid={error ? true : undefined}>
                                <FieldLabel htmlFor="queue-payload">What it carries</FieldLabel>
                                <Textarea
                                    id="queue-payload"
                                    rows={6}
                                    value={payload}
                                    onChange={(event) => setPayload(event.target.value)}
                                    aria-invalid={error ? true : undefined}
                                    className="font-mono text-[0.8125rem]"
                                    spellCheck={false}
                                />
                                {error && <FieldError>{error}</FieldError>}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="queue-delay">Delay</FieldLabel>
                                <NumberInput
                                    id="queue-delay"
                                    aria-label="Delay in seconds"
                                    value={delay}
                                    onChange={(seconds) => setDelay(seconds ?? 0)}
                                    min={0}
                                    max={LONGEST}
                                    decimalScale={0}
                                    suffix="s"
                                    className="w-36"
                                />
                                <FieldDescription>Up to 43,200 seconds, which is twelve hours.</FieldDescription>
                            </Field>
                            <Button type="submit" className="w-fit" disabled={!ready || Boolean(error)}>
                                {type === 'send-email' && mode === 'live' ? 'Send a real email' : 'Send it'}
                            </Button>
                            <div className="flex flex-wrap items-center gap-2 border-t pt-5">
                                <NumberInput
                                    aria-label="How many at once"
                                    value={many}
                                    onChange={(count) => setMany(count || 1)}
                                    min={1}
                                    max={100}
                                    decimalScale={0}
                                    className="w-24"
                                />
                                <Button variant="outline" disabled={!ready} onClick={() => void sendMany()}>
                                    Send {many} small {many === 1 ? 'task' : 'tasks'}
                                </Button>
                            </div>
                        </FieldGroup>
                    </form>

                    <section aria-label="Jobs you sent" className="flex min-w-0 flex-col">
                        <div
                            aria-hidden="true"
                            className="grid grid-cols-3 pb-2 text-[0.8125rem] text-muted-foreground [&>*:nth-child(2)]:text-center [&>*:nth-child(3)]:text-right"
                        >
                            <span>Sent</span>
                            <span>In the queue</span>
                            <span>Done</span>
                        </div>
                        {jobs.length === 0 ? (
                            <div className="grid flex-1 place-items-center rounded-xl border border-dashed border-input px-6 py-16 text-center text-sm text-muted-foreground">
                                Nothing sent yet. A job shows up here and travels from left to right.
                            </div>
                        ) : (
                            <ul className="flex flex-col divide-y border-t border-input" aria-live="polite">
                                {jobs.map((job) => (
                                    <Track key={job.id} job={job} now={now} />
                                ))}
                            </ul>
                        )}
                        {mode === 'live' && (
                            <p className="pt-4 text-[0.8125rem] text-muted-foreground">
                                Every job of the app, and how many went wrong, is under{' '}
                                <Link
                                    to="/admin/infrastructure/queues"
                                    className="link-line font-medium text-foreground"
                                >
                                    Queues in Admin
                                </Link>
                                .
                            </p>
                        )}
                    </section>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'It tries again',
                        text: 'A handler that throws gets the job back later. One that keeps failing is set aside for you to look at.',
                    },
                    {
                        title: 'One handler for each kind',
                        text: 'Register a name and a function. The job carries plain JSON, so it can be sent from anywhere in the app.',
                    },
                    {
                        title: 'Once is not promised',
                        text: 'A job can arrive twice after a hiccup. Write handlers so that doing the work again does no harm.',
                    },
                ]}
            />
        </div>
    );
}

/** One job on its way: the line fills to where it is, and the end of it says what became of it. */
function Track({ job, now }: { job: Job; now: number }) {
    const untilDue = Math.ceil((job.sentAt + job.delay * 1000 - now) / 1000);
    const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
    const done = job.state === 'landed';
    const wrong = job.failed > 0 || job.state === 'refused';
    const at = done ? 100 : job.state === 'waiting' || job.state === 'lost' ? 50 : 4;
    const says =
        job.state === 'leaving'
            ? 'Leaving'
            : job.state === 'refused'
              ? job.error
              : job.state === 'lost'
                ? 'No news yet. It may still run.'
                : job.state === 'waiting'
                  ? untilDue > 0
                      ? `Due in ${untilDue.toLocaleString('en-US')} s`
                      : job.count > 1
                        ? `${job.ran} of ${job.count} done`
                        : 'Waiting its turn'
                  : `${job.failed > 0 ? `${job.failed === job.count ? 'Failed' : `${job.failed} failed`} after` : 'Done in'} ${seconds((job.landedAt ?? now) - job.sentAt)}`;
    return (
        <li className="flex animate-in flex-col gap-3 py-4 duration-normal ease-theme fade-in slide-in-from-top-2">
            <div className="flex items-baseline justify-between gap-4 text-sm">
                <span className="min-w-0 truncate font-medium">
                    {job.count > 1 ? `${job.count} small tasks` : JOBS[job.type].label}
                </span>
                <span className={cn('text-right tabular-nums text-muted-foreground', wrong && 'text-destructive-text')}>
                    {says}
                    {job.sample && done && ', a sample'}
                </span>
            </div>
            <div className="relative mx-1 h-2" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 h-px bg-input" />
                {[0, 50, 100].map((stop) => (
                    <span
                        key={stop}
                        className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-input"
                        style={{ left: `${stop}%` }}
                    />
                ))}
                <span
                    className={cn(
                        'absolute left-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full transition-[width] duration-slow ease-theme',
                        wrong ? 'bg-destructive' : 'bg-primary',
                    )}
                    style={{ width: `${at}%` }}
                />
                <span
                    className={cn(
                        'absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-slow ease-theme',
                        wrong ? 'bg-destructive' : 'bg-primary',
                    )}
                    style={{ left: `${at}%` }}
                />
            </div>
            {job.count > 1 && (
                <TickLine
                    className="flex-wrap"
                    label={`${job.ran} of ${job.count} done`}
                    ticks={Array.from({ length: job.count }, (_, index) => ({
                        id: String(index),
                        tone: index >= job.ran ? 'off' : index >= job.ran - job.failed ? 'bad' : 'good',
                    }))}
                />
            )}
        </li>
    );
}
