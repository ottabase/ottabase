import { api } from '@/lib/api';
import { Button, cn, CopyButton, EnvName, PageHeader, PageSection, Skeleton, Verdict } from '@ottabase/ui';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, RefreshCw, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

interface KillSwitchStatus {
    readonly: boolean;
    lockdown: boolean;
}

const SWITCHES = [
    {
        id: 'readonly',
        name: 'Read-only',
        env: 'KILLSWITCH_READONLY_MODE',
        off: 'When on, the app stays open to read and refuses everything that would save, upload or delete.',
        on: 'The app is open to read. It refuses everything that would save, upload or delete.',
        use: 'For a risky migration, or while you find out what is writing bad data.',
    },
    {
        id: 'lockdown',
        name: 'Lockdown',
        env: 'KILLSWITCH_LOCKDOWN',
        off: 'When on, every page says the site is closed for now and every API call is refused.',
        on: 'Every page says the site is closed for now, and every API call is refused.',
        use: 'For a breach. It closes this admin too, so the way back is Cloudflare, not this page.',
    },
] as const;

/** What `checkKillSwitches` lets through. It guards requests only: cron and the queue never pass by it. */
const EFFECTS: { what: string; readonly: boolean; lockdown: boolean }[] = [
    { what: 'Open a page', readonly: true, lockdown: false },
    { what: 'Read through the API', readonly: true, lockdown: false },
    { what: 'An agent reads over MCP', readonly: true, lockdown: false }, // otta:only mcp
    { what: 'Sign in with a password', readonly: false, lockdown: false },
    { what: 'Save, upload or delete', readonly: false, lockdown: false },
    { what: 'Scheduled tasks and queued jobs run', readonly: true, lockdown: true },
];

/** /admin/security/kill-switches: what is on, what each one stops, and where it is thrown, which is not here. */
export default function KillSwitchesPage() {
    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ['admin', 'kill-switches'],
        queryFn: () => api<KillSwitchStatus>('/api/system/kill-switches'),
        meta: { errorPresentation: 'inline' },
        // An old answer is worse than none here
        staleTime: 0,
    });
    const nothing = data && !data.readonly && !data.lockdown;
    const mode = data?.lockdown ? 'lockdown' : data?.readonly ? 'readonly' : 'open';

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Kill switches"
                description="Two ways to stop the app in a hurry. They live in the Worker's environment, so they are thrown in Cloudflare and only read here."
                actions={
                    <Button variant="outline" loading={isFetching} onClick={() => void refetch()}>
                        <RefreshCw className="draw-line" />
                        Check again
                    </Button>
                }
            />

            <Verdict
                loading={isLoading}
                tone={error ? 'warn' : nothing || isLoading ? 'plain' : 'bad'}
                title={
                    error
                        ? 'The switches could not be read'
                        : nothing
                          ? 'The app is open'
                          : data?.lockdown
                            ? 'The app is closed to everyone'
                            : 'The app can be read, and nothing can be saved'
                }
                description={
                    error
                        ? 'That is what happens under lockdown, and also when the Worker is down. The variables in Cloudflare say which.'
                        : nothing
                          ? 'Neither switch is on.'
                          : `${data?.lockdown ? 'Lockdown' : 'Read-only'} is on. How to turn it off is under the switch.`
                }
            />

            <div className="grid items-start gap-5 lg:grid-cols-2">
                {SWITCHES.map((entry) => (
                    <Breaker
                        key={entry.id}
                        {...entry}
                        state={isLoading ? 'loading' : !data ? 'unknown' : data[entry.id] ? 'on' : 'off'}
                    />
                ))}
            </div>

            <PageSection title="What still works" description="In each state. The one you are in now is marked.">
                <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b bg-muted text-xs text-muted-foreground">
                                <th scope="col" className="px-4 py-2.5 text-left font-medium">
                                    <span className="sr-only">Request</span>
                                </th>
                                {[
                                    ['open', 'Both off'],
                                    ['readonly', 'Read-only'],
                                    ['lockdown', 'Lockdown'],
                                ].map(([id, label]) => (
                                    <th
                                        key={id}
                                        scope="col"
                                        className={cn(
                                            'w-32 px-4 py-2.5 text-center font-medium max-sm:w-[4.5rem] max-sm:px-1',
                                            data && mode === id && 'text-foreground',
                                        )}
                                    >
                                        {label}
                                        {data && mode === id && <span className="block text-success-text">Now</span>}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {EFFECTS.map((row) => (
                                <tr
                                    key={row.what}
                                    className="border-b transition duration-fast ease-theme last:border-0 hover:bg-muted/60"
                                >
                                    <th scope="row" className="px-4 py-3 text-left font-normal">
                                        {row.what}
                                    </th>
                                    {[true, row.readonly, row.lockdown].map((works, index) => (
                                        <td key={index} className="px-4 py-3 max-sm:px-1">
                                            <span
                                                role="img"
                                                aria-label={works ? 'works' : 'stopped'}
                                                className={cn(
                                                    'mx-auto flex size-5 items-center justify-center',
                                                    works ? 'text-foreground' : 'text-destructive',
                                                )}
                                            >
                                                {works ? <Check className="size-4" /> : <X className="size-4" />}
                                            </span>
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="mt-3 max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
                    A refused request answers 503. Built files, such as scripts and images, are served by Cloudflare
                    without the Worker, so neither switch touches them.
                </p>
            </PageSection>
        </div>
    );
}

type BreakerState = 'loading' | 'unknown' | 'on' | 'off';

/**
 * One switch, as large as its consequences. The lever is a picture of the environment variable: pressing it cannot move
 * it, so it strains, stays, and opens the steps that do.
 */
function Breaker({
    name,
    env,
    on: whenOn,
    off: whenOff,
    use,
    state,
}: {
    name: string;
    env: string;
    /** What it does, said of now and said of then. */
    on: string;
    off: string;
    use: string;
    state: BreakerState;
}) {
    const [steps, setSteps] = useState(false);
    const lever = useRef<HTMLSpanElement>(null);
    const stepsId = useId();
    const on = state === 'on';
    const toggleSteps = () => {
        setSteps((value) => !value);
        // Pulled, and held by the guard: it gives a little and falls back
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const give = on ? 7 : -7;
        lever.current?.animate?.(
            [0, give, give * -0.15, 0].map((y) => ({ transform: `translateY(${y}px)` })),
            { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
    };

    return (
        <section
            aria-label={name}
            data-tone={on ? 'red' : undefined}
            className={cn(
                'flex flex-col rounded-2xl border transition duration-slow ease-theme',
                on ? 'border-destructive bg-destructive-soft' : 'bg-card',
            )}
        >
            <div className="flex gap-6 p-6 sm:gap-8 sm:p-8">
                <button
                    type="button"
                    aria-expanded={steps}
                    aria-controls={stepsId}
                    aria-label={`How to turn ${name.toLowerCase()} ${on ? 'off' : 'on'}`}
                    onClick={toggleSteps}
                    className="group/breaker relative h-44 w-24 shrink-0 rounded-xl border border-input bg-background p-2.5 shadow-sm"
                >
                    {/* The track. The lever carries the one word there is: the state it is in */}
                    <span className="relative block size-full rounded-lg bg-secondary">
                        <span
                            className={cn(
                                'absolute inset-x-1 h-[calc(50%-0.25rem)] transition-[top] duration-slow ease-theme',
                                on ? 'top-1' : 'top-1/2',
                            )}
                        >
                            <span
                                ref={lever}
                                className={cn(
                                    'flex size-full flex-col items-center justify-center gap-1 rounded-md border shadow-md transition duration-fast ease-theme',
                                    on ? 'group-hover/breaker:translate-y-0.5' : 'group-hover/breaker:-translate-y-0.5',
                                    on
                                        ? 'border-destructive bg-destructive text-destructive-foreground'
                                        : 'border-input bg-card text-faint-foreground dark:bg-muted',
                                    (state === 'unknown' || state === 'loading') && 'opacity-40',
                                )}
                            >
                                <span className="h-0.5 w-7 rounded-full bg-current" />
                                <span
                                    className={cn(
                                        'font-heading text-sm font-semibold leading-tight',
                                        !on && 'text-foreground',
                                    )}
                                >
                                    {state === 'on' ? 'On' : state === 'off' ? 'Off' : '?'}
                                </span>
                                <span className="h-0.5 w-7 rounded-full bg-current" />
                            </span>
                        </span>
                    </span>
                </button>
                <div className="flex min-w-0 flex-col gap-3">
                    <h2 className="text-lg font-semibold leading-snug tracking-[-0.025em]">{name}</h2>
                    {state === 'loading' ? (
                        <Skeleton className="h-11 w-20" />
                    ) : (
                        <p
                            className={cn(
                                'font-heading text-5xl font-semibold leading-none tracking-[-0.05em]',
                                on ? 'text-destructive-text' : state === 'off' ? '' : 'text-muted-foreground',
                            )}
                            aria-live="polite"
                        >
                            {state === 'on' ? 'On' : state === 'off' ? 'Off' : 'Unknown'}
                        </p>
                    )}
                    <p className="text-[0.9375rem] leading-relaxed">{on ? whenOn : whenOff}</p>
                    <p className="text-sm leading-relaxed text-muted-foreground">{use}</p>
                </div>
            </div>

            <button
                type="button"
                aria-expanded={steps}
                aria-controls={stepsId}
                onClick={toggleSteps}
                className="mt-auto flex items-center justify-between gap-3 border-t px-6 py-3.5 text-left text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground sm:px-8"
            >
                How to turn it {on ? 'off' : 'on'}
                <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4 transition duration-normal ease-theme', steps && 'rotate-180')}
                />
            </button>
            <div
                id={stepsId}
                inert={!steps}
                className={cn(
                    'grid transition-[grid-template-rows] duration-slow ease-theme',
                    steps ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                )}
            >
                <div className="min-h-0 overflow-hidden">
                    <div className="flex flex-col gap-4 px-6 pb-6 text-sm leading-relaxed sm:px-8">
                        <div
                            data-brand-scope="terminal"
                            className="flex items-center justify-between gap-2 rounded-lg border bg-background py-1.5 pl-4 pr-1.5 font-mono text-[0.8125rem] text-foreground"
                        >
                            <span className="min-w-0 truncate">
                                {env}=<span className="text-primary">{on ? 'false' : 'true'}</span>
                            </span>
                            <CopyButton value={`${env}=${on ? 'false' : 'true'}`} label="the variable" />
                        </div>
                        <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:text-muted-foreground">
                            <li>In Cloudflare, open the Worker, then Settings, then Variables and Secrets.</li>
                            <li>
                                Set <EnvName className="align-middle">{env}</EnvName> to {on ? 'false' : 'true'} and
                                deploy. The next request obeys it.
                            </li>
                            <li>
                                To keep it through your own deploys, put it in <code>vars</code> in{' '}
                                <code>wrangler.jsonc</code> as well. A deploy brings back what that file says.
                            </li>
                        </ol>
                    </div>
                </div>
            </div>
        </section>
    );
}
