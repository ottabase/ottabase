import { describeCron } from '@/pages/admin/infrastructure/cron-page-utils';
import { CronPresets, getNextRun, matchesCron, parseCron } from '@ottabase/cron';
import { Button, cn, RollingNumber, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { runTime } from '../dates';
import { Facts, Stage, StageControl } from '../Stage';

const FIELDS = [
    { key: 'minutes', label: 'Minute', range: '0 to 59' },
    { key: 'hours', label: 'Hour', range: '0 to 23' },
    { key: 'days', label: 'Day', range: '1 to 31' },
    { key: 'months', label: 'Month', range: '1 to 12' },
    { key: 'weekdays', label: 'Weekday', range: '0 to 6, Sunday is 0' },
] as const;

const WINDOWS = [
    { id: 'hour', label: 'Hour', minutes: 60 },
    { id: 'day', label: 'Day', minutes: 1440 },
    { id: 'week', label: 'Week', minutes: 10_080 },
    { id: 'month', label: 'Month', minutes: 43_200 },
] as const;
type WindowId = (typeof WINDOWS)[number]['id'];

/** More marks than this on one line are a solid bar, which is the truth about a schedule that dense. */
const MOST_MARKS = 180;

const PRESETS = Object.entries(CronPresets) as [string, string][];
const presetName = (name: string) => {
    const words = name.toLowerCase().replace(/_/g, ' ').replace(/9am/, '9 am');
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The runs after `from`, up to `end` or a count: whichever comes first. */
export function runsBetween(expression: string, from: Date, end: Date, most: number): Date[] {
    const runs: Date[] = [];
    let after = from;
    while (runs.length < most) {
        const next = getNextRun(expression, after);
        if (next > end) break;
        runs.push(next);
        after = next;
    }
    return runs;
}

/** "in 4 min", "in 3 h 20 min", "in 12 days": how long until a run. */
export function until(ms: number): string {
    const minutes = Math.max(0, Math.ceil(ms / 60_000));
    if (minutes < 60) return `in ${minutes} min`;
    if (minutes < 2880) {
        const rest = minutes % 60;
        return `in ${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
    }
    return `in ${Math.round(minutes / 1440)} days`;
}

export function CronDemoPage() {
    const [fields, setFields] = useState(['0', '9,17', '*', '*', '1-5']);
    const [look, setLook] = useState<WindowId>('week');
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 5_000);
        return () => window.clearInterval(timer);
    }, []);

    const expression = fields.map((field) => field.trim() || '*').join(' ');
    const span = WINDOWS.find((entry) => entry.id === look)!.minutes * 60_000;
    // By the minute, so the marks are worked out again when the clock has moved and not on every tick
    const minute = Math.floor(now.getTime() / 60_000);
    const { runs, dense, next, error } = useMemo(() => {
        const from = new Date(minute * 60_000);
        try {
            parseCron(expression);
            const found = runsBetween(expression, from, new Date(from.getTime() + span), MOST_MARKS + 1);
            return {
                runs: found.slice(0, MOST_MARKS),
                dense: found.length > MOST_MARKS,
                next: runsBetween(expression, from, new Date(8.64e15), 5),
                error: null,
            };
        } catch (cause) {
            return { runs: [], dense: false, next: [], error: cause instanceof Error ? cause.message : String(cause) };
        }
    }, [expression, span, minute]);

    const setField = (index: number, value: string) => {
        // A whole expression pasted into one field fills all five
        const pasted = value.trim().split(/\s+/);
        setFields((current) =>
            pasted.length === 5 ? pasted : current.map((field, at) => (at === index ? value : field)),
        );
    };
    const code = `import { createCronHandler } from '@ottabase/cron';

const scheduled = createCronHandler({
    jobs: [
        {
            name: 'tidy-up',
            schedule: '${expression}',
            handler: async (ctx) => {
                // runs in UTC
            },
        },
    ],
});

export default { scheduled };`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="Five small fields, and every moment they will run."
                actions={
                    <Button variant="outline" asChild>
                        <Link to="/admin/infrastructure/cron">This app's scheduled tasks</Link>
                    </Button>
                }
            />

            <Stage
                title="Change a field, watch the runs move"
                bleed
                code={code}
                controls={
                    <>
                        <StageControl label="Look ahead one">
                            <ToggleGroup
                                type="single"
                                aria-label="Look ahead"
                                value={look}
                                onValueChange={(value) => value && setLook(value as WindowId)}
                            >
                                {WINDOWS.map((entry) => (
                                    <ToggleGroupItem key={entry.id} value={entry.id}>
                                        {entry.label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                        {!error && (
                            <span className="text-sm text-muted-foreground">
                                {matchesCron(expression, now) ? 'Runs this minute' : 'Does not run this minute'}
                            </span>
                        )}
                    </>
                }
            >
                <div className="flex flex-col gap-10 p-6 sm:p-10">
                    <div className="grid grid-cols-5 gap-2 sm:gap-3">
                        {FIELDS.map((field, index) => (
                            <label key={field.key} className="flex min-w-0 flex-col gap-2">
                                <input
                                    value={fields[index]}
                                    spellCheck={false}
                                    autoComplete="off"
                                    aria-describedby="cron-says"
                                    onFocus={(event) => event.target.select()}
                                    onChange={(event) => setField(index, event.target.value)}
                                    className="h-16 w-full min-w-0 rounded-lg border border-input bg-card px-1 text-center font-mono text-lg font-medium transition duration-fast ease-theme hover:border-faint-foreground sm:h-20 sm:text-2xl"
                                />
                                <span className="text-center text-[0.8125rem] font-medium">{field.label}</span>
                                <span className="-mt-1.5 text-center text-xs text-muted-foreground max-sm:hidden">
                                    {field.range}
                                </span>
                            </label>
                        ))}
                    </div>

                    <div
                        id="cron-says"
                        aria-live="polite"
                        className="flex min-h-16 flex-col items-center gap-1 text-center"
                    >
                        {error ? (
                            <p className="max-w-[52ch] text-balance font-medium text-destructive-text">{error}</p>
                        ) : (
                            <>
                                <p className="text-balance font-heading text-2xl font-semibold tracking-[-0.035em]">
                                    {describeCron(expression) ?? (
                                        <>
                                            <RollingNumber value={runs.length} />
                                            {dense && ' or more'} {runs.length === 1 ? 'run' : 'runs'} in the next{' '}
                                            {look}
                                        </>
                                    )}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    {next[0] &&
                                        `Next ${until(next[0].getTime() - now.getTime())}, ${runTime(next[0])} UTC`}
                                </p>
                            </>
                        )}
                    </div>

                    <RunLine runs={runs} dense={dense} from={minute * 60_000} span={span} look={look} />
                </div>
            </Stage>

            <section aria-label="The next five and ready-made schedules" className="grid gap-10 lg:grid-cols-2">
                <div className="flex flex-col gap-4">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">The next five</h2>
                    {next.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Fix the expression to see them.</p>
                    ) : (
                        <ol className="flex flex-col divide-y border-y">
                            {next.map((run) => (
                                <li
                                    key={run.getTime()}
                                    className="flex items-baseline justify-between gap-4 py-3 text-sm tabular-nums"
                                >
                                    <span className="font-medium">{runTime(run)} UTC</span>
                                    <span className="text-muted-foreground">
                                        {until(run.getTime() - now.getTime())}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
                <div className="flex flex-col gap-4">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">Ready-made</h2>
                    <ul className="grid gap-x-6 sm:grid-cols-2">
                        {PRESETS.map(([name, value]) => (
                            <li key={name} className="border-b">
                                <button
                                    type="button"
                                    aria-pressed={value === expression}
                                    onClick={() => setFields(value.split(' '))}
                                    className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm transition duration-fast ease-theme hover:text-accent-foreground aria-pressed:text-accent-foreground"
                                >
                                    <span className="link-line font-medium">{presetName(name)}</span>
                                    <code className="font-mono text-xs text-muted-foreground">{value}</code>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <section aria-label="Tasks an admin can change" className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">Or let the database hold the schedule</h2>
                    <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                        Name the job in your app’s package. It becomes a task an admin can pause, run now or move
                        without a deploy, and the Worker runs whatever is due, once a minute.
                    </p>
                </div>
                <CodeBlock language="ts" filename="ottabase/packages/app.ts" code={taskCode(expression)} />
            </section>

            <Facts
                items={[
                    {
                        title: 'Always UTC',
                        text: 'Cloudflare runs its cron triggers in UTC, so a schedule means the same everywhere and never shifts with the clocks.',
                    },
                    {
                        title: 'Lists, ranges and steps',
                        text: 'Write 1,15 for two values, 9-17 for a range and */15 for every fifteenth. They combine.',
                    },
                    {
                        title: 'Day or weekday',
                        text: 'When both are set, a run needs only one of them to match. That is how cron has always worked.',
                    },
                ]}
            />
        </div>
    );
}

/** As packages/cron/README.md does it: the manifest's entry is all of it, and the app's scheduler finds it there. */
const taskCode = (schedule: string) => `cron: {
    'app:send-digest': {
        description: 'Mail every member what is new since yesterday',
        schedule: '${schedule}',
        handler: async ({ env }) => {
            // your work, in UTC
        },
    },
},`;

/** Every run in the window as a mark on one line. A mark keeps its place in the order, so a new schedule slides it there. */
function RunLine({
    runs,
    dense,
    from,
    span,
    look,
}: {
    runs: Date[];
    dense: boolean;
    from: number;
    span: number;
    look: WindowId;
}) {
    const [aimed, setAimed] = useState<number | null>(null);
    const place = (run: Date) => ((run.getTime() - from) / span) * 100;
    const nearest = (share: number) =>
        runs.reduce(
            (best, run, index) => (Math.abs(place(run) - share) < Math.abs(place(runs[best]) - share) ? index : best),
            0,
        );
    const shown = aimed !== null && runs[aimed] ? runs[aimed] : null;
    return (
        <div aria-hidden="true" className="flex flex-col gap-2">
            <div
                className="relative h-14"
                onPointerLeave={() => setAimed(null)}
                onPointerMove={(event) => {
                    if (runs.length === 0 || dense) return;
                    const box = event.currentTarget.getBoundingClientRect();
                    setAimed(nearest(((event.clientX - box.left) / box.width) * 100));
                }}
            >
                <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-input" />
                {dense ? (
                    <span className="absolute inset-x-0 top-1/2 h-6 -translate-y-1/2 rounded-sm bg-foreground" />
                ) : (
                    runs.map((run, index) => (
                        <span
                            key={index}
                            style={{ left: `${place(run)}%` }}
                            className={cn(
                                'absolute top-1/2 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left,height,background-color] duration-slow ease-theme',
                                index === aimed
                                    ? 'h-14 bg-primary'
                                    : index === 0
                                      ? 'h-9 bg-primary'
                                      : 'h-6 bg-foreground',
                            )}
                        />
                    ))
                )}
            </div>
            <div className="flex justify-between gap-4 text-xs tabular-nums text-muted-foreground">
                <span className="shrink-0">Now</span>
                {shown && <span className="font-medium text-foreground">{runTime(shown)} UTC</span>}
                <span className="shrink-0">
                    In {look === 'hour' ? 'an' : 'a'} {look}
                </span>
            </div>
        </div>
    );
}
