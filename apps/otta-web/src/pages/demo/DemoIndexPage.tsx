import { DirectoryGroup, DirectoryRow } from '@/components/Directory';
import { CronPresets, getNextRun } from '@ottabase/cron';
import { decodeFuzzyDateTime, type DateResolution, type FuzzyDateTime } from '@ottabase/ottadate';
import { FuzzyDateTimePicker } from '@ottabase/ottadate/react';
import '@ottabase/ottadate/styles.css';
import { useSpotlight } from '@ottabase/spotlight';
import { Button, Input, Kbd, Label, Progress, Switch, cn } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import '../home/home.css';
import { PAINTS, type Paint } from '../home/OttabaseHero';
import { useBigChart } from './charts/BigChart';
import { DEMO_ACCOUNT_GATES } from './demoAccountGates';
import { DEMO_GROUPS, DEMO_ITEMS } from './demoItems';
import { runTime } from './dates';
import { FreeAccountBadge } from './FreeAccountBadge';

/** The front of the gallery: a few packages already at work, then every demo in one readable list. */
export function DemoIndexPage() {
    return (
        <div className="flex flex-col">
            <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-5">
                <h1 className="text-3xl font-semibold leading-tight tracking-[-0.04em]">Everything, running</h1>
                <p className="text-pretty text-[0.9375rem] text-muted-foreground">
                    {DEMO_ITEMS.length} pages where the packages do their work. These five run right here.
                </p>
            </header>

            <div className="grid gap-4 pb-16 md:grid-cols-6">
                <Live to="/demo/charts" className="md:col-span-6">
                    <ManyRows />
                </Live>
                <Live to="/demo/ottadate" className="md:col-span-3 md:row-span-2 xl:col-span-2">
                    <Remember />
                </Live>
                <Live to="/demo/cron" className="md:col-span-3 xl:col-span-2">
                    <NextRuns />
                </Live>
                <Live to="/demo/spotlight" className="md:col-span-3 xl:col-span-2">
                    <Shortcut />
                </Live>
                <Live to="/demo/theming" className="md:col-span-6 xl:col-span-4">
                    <Repaint />
                </Live>
            </div>

            <div className="flex flex-col">
                {DEMO_GROUPS.map((group) => (
                    <DirectoryGroup key={group.id} id={group.id} label={group.label}>
                        {DEMO_ITEMS.filter((item) => item.group === group.id).map((item) => (
                            <DirectoryRow
                                key={item.to}
                                to={item.to}
                                icon={item.icon}
                                label={item.label}
                                description={item.description}
                                mark={DEMO_ACCOUNT_GATES[item.to] ? <FreeAccountBadge /> : null}
                            />
                        ))}
                    </DirectoryGroup>
                ))}
            </div>
        </div>
    );
}

/** One package at work, with the way to its page under it. The piece itself takes the clicks; only the foot is a link. */
function Live({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
    const item = DEMO_ITEMS.find((candidate) => candidate.to === to);
    if (!item) return null;
    return (
        <div className={cn('flex min-w-0 flex-col overflow-hidden rounded-xl border', className)}>
            <div className="flex flex-1 flex-col p-5">{children}</div>
            <Link
                to={item.to}
                className="group flex h-12 items-center gap-2.5 border-t px-5 text-sm font-medium transition duration-fast ease-theme hover:bg-accent hover:text-accent-foreground focus-visible:-outline-offset-2"
            >
                <item.icon className="draw-line size-4 text-primary" />
                {item.label}
            </Link>
        </div>
    );
}

function ManyRows() {
    const { title, untouched, chart, controls } = useBigChart();
    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
                <h2 className="text-xl font-semibold leading-tight tracking-[-0.03em]">{title}</h2>
                <p className="text-sm text-muted-foreground">
                    Every spike stays, and hover reads every row.{untouched && ' Try 100,000.'}
                </p>
            </div>
            {chart}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">{controls}</div>
        </div>
    );
}

const SCHEDULES = [
    ['Every quarter hour', CronPresets.EVERY_15_MINUTES],
    ['Weekdays at nine', CronPresets.WEEKDAYS_9AM],
    ['First of the month', CronPresets.MONTHLY],
] as const;

function NextRuns() {
    const [expression, setExpression] = useState<string>(SCHEDULES[1][1]);
    const runs = useMemo(() => {
        try {
            const found: Date[] = [];
            for (let from = new Date(); found.length < 3; from = found[found.length - 1]) {
                found.push(getNextRun(expression, from));
            }
            return found;
        } catch {
            return null;
        }
    }, [expression]);

    return (
        <div className="flex h-full flex-col gap-4">
            <Input
                aria-label="Cron expression"
                aria-invalid={runs === null || undefined}
                value={expression}
                onChange={(event) => setExpression(event.target.value)}
                className="font-mono"
                spellCheck={false}
            />
            <div className="flex flex-wrap gap-1.5">
                {SCHEDULES.map(([name, value]) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={value === expression}
                        onClick={() => setExpression(value)}
                        className="h-8 rounded-full border px-3 text-[0.8125rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-pressed:border-accent-line aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                        {name}
                    </button>
                ))}
            </div>
            <ol aria-live="polite" className="mt-auto flex min-h-[6.75rem] flex-col divide-y text-sm tabular-nums">
                {runs === null ? (
                    <li className="py-2 text-muted-foreground">That is not a schedule yet. It takes five parts.</li>
                ) : (
                    runs.map((run, index) => (
                        <li
                            key={run.getTime()}
                            className={cn(
                                'flex h-9 items-center justify-between',
                                index > 0 && 'text-muted-foreground',
                            )}
                        >
                            <span className={cn(index === 0 && 'font-medium')}>{runTime(run)}</span>
                            <span className="text-muted-foreground">UTC</span>
                        </li>
                    ))
                )}
            </ol>
        </div>
    );
}

const RESOLUTIONS: DateResolution[] = ['decade', 'year', 'month'];

/** A question nobody answers with a date, so no day is asked for. As tall with an answer as without one. */
function Remember() {
    const [when, setWhen] = useState<FuzzyDateTime | null>(() => decodeFuzzyDateTime('1998:summer'));
    return (
        <div className="flex min-h-[38.25rem] flex-1 flex-col gap-5">
            <h2 className="text-balance text-xl font-semibold leading-tight tracking-[-0.03em]">
                When did you learn to swim?
            </h2>
            <FuzzyDateTimePicker inline resolutions={RESOLUTIONS} value={when} onChange={setWhen} />
        </div>
    );
}

function Repaint() {
    const [paint, setPaint] = useState<Paint>('monsoon');
    const [on, setOn] = useState(true);
    return (
        <div className="flex flex-1 flex-col justify-between gap-8">
            <div role="group" aria-label="Paint" className="-ml-1.5 flex gap-1">
                {PAINTS.map((option) => (
                    <button
                        key={option.id}
                        type="button"
                        data-paint={option.id}
                        aria-label={option.name}
                        aria-pressed={paint === option.id}
                        onClick={() => setPaint(option.id)}
                        className="group flex size-9 items-center justify-center rounded-full"
                    >
                        <span className="size-6 rounded-full bg-primary ring-2 ring-transparent ring-offset-2 ring-offset-card transition duration-normal ease-theme group-hover:scale-110 group-aria-pressed:ring-primary" />
                    </button>
                ))}
            </div>
            <div data-paint={paint} className="grid items-end gap-x-10 gap-y-6 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="flex flex-col gap-5">
                    <div className="flex items-center justify-between">
                        <Label htmlFor="gallery-paint">Open for orders</Label>
                        <Switch id="gallery-paint" checked={on} onCheckedChange={setOn} />
                    </div>
                    <div className="flex flex-col gap-2">
                        <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Packed today</span>
                            <span className="font-medium tabular-nums">{on ? '18 of 24' : 'Closed'}</span>
                        </div>
                        <Progress value={on ? 75 : 0} aria-label="Packed today" />
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button disabled={!on}>Pack the next one</Button>
                    <Button variant="secondary">Print labels</Button>
                </div>
            </div>
        </div>
    );
}

const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function Shortcut() {
    const { setOpen } = useSpotlight();
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6 text-center">
            <div className="flex items-center gap-2 [&_kbd]:h-14 [&_kbd]:min-w-14 [&_kbd]:rounded-xl [&_kbd]:px-4 [&_kbd]:text-lg">
                <Kbd live={isApple ? 'Meta' : 'Control'}>{isApple ? '⌘' : 'Ctrl'}</Kbd>
                <Kbd live="k">K</Kbd>
            </div>
            <p className="max-w-[26ch] text-sm leading-relaxed text-muted-foreground">
                Press both, on this page or any other. The keys here feel it too.
            </p>
            <Button variant="outline" onClick={() => setOpen(true)}>
                <Search className="draw-line" />
                Or press this
            </Button>
        </div>
    );
}
