import { isApiError } from '@/lib/api';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { cn, StatusChip } from '@ottabase/ui';
import { AppWindow, Cloud, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import './wire.css';

export { literal } from './literal';

/**
 * `live`: the page talks to the real service. `sample`: it answers from the page itself and sends nothing, because the
 * route behind it would refuse this visitor. `checking`: not known yet, so nothing is sent either.
 */
export type ServiceMode = 'checking' | 'live' | 'sample';

/** For the demos whose routes write to the app's own store, queue or limiter: they answer the platform's owner only. */
export function useOwnerMode(): ServiceMode {
    const { user, isInitialized } = useSession();
    if (!isInitialized) return 'checking';
    return isPlatformAdmin(user) ? 'live' : 'sample';
}

export interface Call {
    id: number;
    /** What was asked, in a word: "Write", "Read". */
    verb: string;
    /** What it was asked about: a key, a file, a row. */
    on: string;
    /** Measured around the real request. A sample has none, because it went nowhere. */
    ms: number | null;
    ok: boolean;
    note: string;
}

const took = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

const KEPT = 5;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs calls one at a time, times the real ones and keeps the last few. A failed call is noted and handed back as undefined. */
export function useCalls(mode: ServiceMode) {
    const [calls, setCalls] = useState<Call[]>([]);
    const [busy, setBusy] = useState<string | null>(null);
    const next = useRef(1);
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    const call = useCallback(
        async <T,>(
            { verb, on, note }: { verb: string; on: string; note: (answer: T) => string },
            real: () => Promise<T>,
            sample: () => T,
        ): Promise<T | undefined> => {
            if (mode === 'checking') return undefined;
            const id = next.current++;
            const keep = (entry: Pick<Call, 'ms' | 'ok' | 'note'>) => {
                if (alive.current) setCalls((all) => [{ id, verb, on, ...entry }, ...all].slice(0, KEPT));
            };
            setBusy(verb);
            const from = performance.now();
            try {
                if (mode === 'sample') await pause(450);
                const answer = mode === 'live' ? await real() : sample();
                keep({
                    ms: mode === 'live' ? Math.round(performance.now() - from) : null,
                    ok: true,
                    note: note(answer),
                });
                return answer;
            } catch (error) {
                keep({
                    ms: mode === 'live' ? Math.round(performance.now() - from) : null,
                    ok: false,
                    note: isApiError(error) ? error.message : 'No answer. Is the Worker running?',
                });
                return undefined;
            } finally {
                if (alive.current) setBusy(null);
            }
        },
        [mode],
    );

    return { calls, busy, call };
}

function Station({ icon: Icon, name, far }: { icon: LucideIcon; name: string; far?: boolean }) {
    return (
        <div className="flex w-20 shrink-0 flex-col items-center gap-2 text-center sm:w-24">
            <span
                data-end={far ? 'far' : undefined}
                className="grid size-11 place-items-center rounded-lg border bg-card text-foreground shadow-xs"
            >
                <Icon className={cn('size-5', far && 'text-primary')} />
            </span>
            <span className="text-[0.8125rem] leading-tight text-muted-foreground">{name}</span>
        </div>
    );
}

/** The path of a call, drawn: a dot goes out and comes back for as long as an answer is awaited, and once at the least. */
export function Wire({
    icon,
    name,
    middle = 'Your Worker',
    busy,
    className,
}: {
    icon: LucideIcon;
    /** The service at the far end. */
    name: string;
    middle?: string;
    busy: boolean;
    className?: string;
}) {
    const [moving, setMoving] = useState(false);
    const waiting = useRef(busy);
    waiting.current = busy;
    useEffect(() => {
        if (busy) setMoving(true);
    }, [busy]);

    return (
        <div
            aria-hidden="true"
            data-trip={moving ? 'on' : 'off'}
            // A trip that has started is finished, or a quick answer would leave the dot halfway
            onAnimationIteration={() => !waiting.current && setMoving(false)}
            className={cn('flex w-full items-start justify-center', className)}
        >
            <Station icon={AppWindow} name="This browser" />
            <span className="wire-line relative -mx-4 mt-[1.375rem] h-px max-w-56 flex-1 bg-input sm:-mx-6">
                <span className="wire-dot" data-leg="near" />
            </span>
            <Station icon={Cloud} name={middle} />
            <span className="wire-line relative -mx-4 mt-[1.375rem] h-px max-w-56 flex-1 bg-input sm:-mx-6">
                <span className="wire-dot" data-leg="far" />
            </span>
            <Station icon={icon} name={name} far />
        </div>
    );
}

/** What was asked and answered, newest first, at the foot of a stage. */
export function CallLog({ calls, mode, className }: { calls: Call[]; mode: ServiceMode; className?: string }) {
    return (
        <div className={cn('border-t bg-card px-4 py-3 sm:px-6', className)}>
            <ol role="log" aria-label="Calls" className="flex min-h-7 flex-col text-sm">
                {calls.length === 0 && (
                    <li className="py-1 text-muted-foreground">
                        {mode === 'sample'
                            ? 'Each call is listed here. On the real service, with how long it took.'
                            : 'Each call is listed here, with how long it took.'}
                    </li>
                )}
                {calls.map((entry, index) => (
                    <li
                        key={entry.id}
                        className={cn(
                            'grid animate-in grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-1 duration-normal ease-theme fade-in slide-in-from-top-1 sm:grid-cols-[4.5rem_minmax(0,14rem)_minmax(0,1fr)_auto]',
                            index > 0 && 'text-muted-foreground',
                        )}
                    >
                        <span className="font-medium">{entry.verb}</span>
                        <span className="truncate font-mono text-[0.8125rem]">{entry.on}</span>
                        <span
                            className={cn(
                                'truncate max-sm:order-last max-sm:col-span-2 max-sm:col-start-2 max-sm:whitespace-normal',
                                !entry.ok && 'text-destructive-text',
                            )}
                        >
                            {entry.note}
                        </span>
                        <span className="text-right tabular-nums">{entry.ms === null ? 'sample' : took(entry.ms)}</span>
                    </li>
                ))}
            </ol>
        </div>
    );
}

/** Beside a page's title: whether this is the real thing. */
export function ModeTag({ mode }: { mode: ServiceMode }) {
    if (mode === 'checking') return null;
    return mode === 'live' ? <StatusChip tone="green">Live on this app</StatusChip> : <StatusChip>Sample</StatusChip>;
}
