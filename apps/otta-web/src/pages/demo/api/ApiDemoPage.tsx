import { api, isApiError } from '@/lib/api';
import { cn, GlideMarker, Input, Spinner, useGlide } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

interface DemoResponse {
    message: string;
    timestamp: number;
}

type RequestId = 'get' | 'post' | 'delete' | 'refused' | 'error';

const REQUESTS: { id: RequestId; verb: string; path: string; what: string }[] = [
    { id: 'get', verb: 'GET', path: '/api/demo', what: 'Read something' },
    { id: 'post', verb: 'POST', path: '/api/demo', what: 'Send a body' },
    { id: 'delete', verb: 'DELETE', path: '/api/demo', what: 'The short way' },
    { id: 'refused', verb: 'PUT', path: '/api/demo', what: 'One it refuses' },
    { id: 'error', verb: 'GET', path: '/api/demo/error', what: 'One that crashes' },
];

const caught = (line: string) => `try {
    ${line}
} catch (error) {
    if (isApiError(error)) toast.error(error.message, { description: error.hint });
}`;

const codeFor = (id: RequestId, name: string) =>
    ({
        get: `const data = await api<Greeting>('/api/demo');`,
        post: `const data = await api<Greeting>('/api/demo', {
    method: 'POST',
    body: { name: ${JSON.stringify(name)} },
});`,
        delete: `await api('/api/demo', 'DELETE');`,
        refused: caught(`await api('/api/demo', 'PUT');`),
        error: caught(`await api('/api/demo/error');`),
    })[id];

const call = (id: RequestId, name: string) =>
    ({
        get: () => api<DemoResponse>('/api/demo'),
        post: () => api<DemoResponse>('/api/demo', { method: 'POST', body: { name } }),
        delete: () => api<DemoResponse>('/api/demo', 'DELETE'),
        refused: () => api<DemoResponse>('/api/demo', 'PUT'),
        error: () => api<DemoResponse>('/api/demo/error'),
    })[id]();

interface Trip {
    key: number;
    id: RequestId;
    ms: number;
    /** The client hands back data alone, so a status is known only when the call failed. */
    failed: number | null;
    body: string;
}

/** What the thrown error carries: every field the server sent, already read. */
const errorFields = (error: unknown) =>
    isApiError(error)
        ? {
              status: error.status,
              message: error.message,
              code: error.code,
              hint: error.hint,
              messages: error.messages,
              details: error.details,
              fieldErrors: error.fieldErrors,
          }
        : { message: error instanceof Error ? error.message : String(error) };

const KEPT = 24;

export function ApiDemoPage() {
    const [id, setId] = useState<RequestId>('get');
    const [name, setName] = useState('Ottabase');
    const [trips, setTrips] = useState<Trip[]>([]);
    const [shownKey, setShownKey] = useState<number | null>(null);
    const [waiting, setWaiting] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const count = useRef(0);
    const started = useRef(0);
    const glide = useGlide<HTMLDivElement>();
    const shown = trips.find((trip) => trip.key === shownKey) ?? null;

    // The clock beside the request, while it is out
    useEffect(() => {
        if (!waiting) return;
        let frame = requestAnimationFrame(function tick() {
            setElapsed(performance.now() - started.current);
            frame = requestAnimationFrame(tick);
        });
        return () => cancelAnimationFrame(frame);
    }, [waiting]);

    const send = async (next: RequestId) => {
        setId(next);
        setWaiting(true);
        setElapsed(0);
        started.current = performance.now();
        const finish = (body: unknown, failed: number | null) => {
            const trip = {
                key: (count.current += 1),
                id: next,
                ms: performance.now() - started.current,
                failed,
                body: JSON.stringify(body, null, 2),
            };
            setTrips((current) => [...current, trip].slice(-KEPT));
            setShownKey(trip.key);
        };
        try {
            finish(await call(next, name), null);
        } catch (error) {
            finish(errorFields(error), isApiError(error) ? error.status : 0);
        } finally {
            setWaiting(false);
        }
    };

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="One function for every request the app makes: typed answers, and errors you can show to a person." />

            <Stage
                title="Send one"
                bleed
                code={codeFor(id, name)}
                controls={
                    <StageControl label="Name in the POST body" htmlFor="api-name">
                        <Input
                            id="api-name"
                            className="w-44"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                        />
                    </StageControl>
                }
            >
                <div className="grid md:grid-cols-[17rem_minmax(0,1fr)]">
                    <div
                        ref={glide}
                        role="group"
                        aria-label="Requests"
                        className="relative isolate flex flex-col p-3 max-md:border-b md:border-r"
                    >
                        <GlideMarker variant="pill" />
                        {REQUESTS.map((request) => (
                            <button
                                key={request.id}
                                type="button"
                                data-glide-item=""
                                data-glide-active={request.id === id}
                                disabled={waiting}
                                onClick={() => void send(request.id)}
                                className="group/send flex min-h-14 items-center gap-3 rounded-md px-3 text-left"
                            >
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="text-sm font-medium">{request.what}</span>
                                    <span className="truncate font-mono text-xs text-muted-foreground">
                                        {request.verb} {request.path}
                                    </span>
                                </span>
                                {waiting && request.id === id ? (
                                    <Spinner className="size-4" />
                                ) : (
                                    <Send
                                        aria-hidden="true"
                                        className="draw-line size-4 text-muted-foreground transition duration-fast ease-theme group-hover/send:text-foreground"
                                    />
                                )}
                            </button>
                        ))}
                    </div>

                    <div data-brand-scope="terminal" className="flex min-w-0 flex-col bg-background text-foreground">
                        <div className="flex min-h-12 items-center justify-between gap-4 border-b px-5 text-sm">
                            <span className="truncate font-mono text-[0.8125rem]">
                                {shown || waiting
                                    ? `${REQUESTS.find((entry) => entry.id === (waiting ? id : shown?.id))?.verb} ${REQUESTS.find((entry) => entry.id === (waiting ? id : shown?.id))?.path}`
                                    : 'No request yet'}
                            </span>
                            <span className="shrink-0 tabular-nums text-muted-foreground" aria-live="polite">
                                {waiting
                                    ? `${Math.round(elapsed)} ms`
                                    : shown &&
                                      `${shown.failed === null ? 'Answered' : shown.failed ? `Failed with ${shown.failed}` : 'No answer'} in ${Math.round(shown.ms)} ms`}
                            </span>
                        </div>
                        <pre
                            className={cn(
                                'h-72 overflow-auto px-5 py-4 font-mono text-[0.8125rem] leading-relaxed transition-opacity duration-fast ease-theme',
                                waiting && 'opacity-40',
                                shown?.failed != null && 'text-destructive-text',
                            )}
                        >
                            {shown ? shown.body : <span className="text-muted-foreground">The answer lands here.</span>}
                        </pre>
                        <Trips trips={trips} shown={shownKey} onPick={setShownKey} />
                    </div>
                </div>
            </Stage>

            <section aria-label="In a component" className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">In a component</h2>
                    <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                        Give it to TanStack Query. The client makes one attempt; the query decides about caching and
                        trying again.
                    </p>
                </div>
                <CodeBlock
                    language="tsx"
                    code={`const { data, error } = useQuery({
    queryKey: ['greeting'],
    queryFn: () => api<Greeting>('/api/demo'),
});`}
                />
            </section>

            <Facts
                items={[
                    {
                        title: 'Errors are read for you',
                        text: 'A failed call throws one kind of error, with the status, a message, a hint and the fields that were wrong.',
                    },
                    {
                        title: 'A crash says little, on purpose',
                        text: 'When the server breaks, the answer is only that it did. The reason stays in the logs, where a stranger cannot read it.',
                    },
                    {
                        title: 'The right organization, every time',
                        text: 'The app and the organization someone is working in go along as headers. The server still decides what they allow.',
                    },
                ]}
            />
        </div>
    );
}

/** The round trips so far as bars, as tall as they were long. Press one to read its answer again. */
function Trips({ trips, shown, onPick }: { trips: Trip[]; shown: number | null; onPick: (key: number) => void }) {
    const longest = Math.max(1, ...trips.map((trip) => trip.ms));
    return (
        <div className="flex h-20 items-end gap-4 border-t px-5 py-3">
            <span className="shrink-0 self-center text-[0.8125rem] text-muted-foreground">
                {trips.length === 0 ? 'Round trips show up here' : 'Round trips'}
            </span>
            <div className="flex h-full min-w-0 flex-1 items-end justify-end gap-px overflow-hidden">
                {trips.map((trip) => (
                    <button
                        key={trip.key}
                        type="button"
                        aria-pressed={trip.key === shown}
                        aria-label={`${REQUESTS.find((entry) => entry.id === trip.id)?.what}, ${Math.round(trip.ms)} ms`}
                        title={`${Math.round(trip.ms)} ms`}
                        onClick={() => onPick(trip.key)}
                        className="group/trip flex h-full w-3 items-end justify-center"
                    >
                        <span
                            style={{ height: `${Math.max(12, (trip.ms / longest) * 100)}%` }}
                            className={cn(
                                'w-1 rounded-full transition-[height,background-color] duration-normal ease-theme',
                                trip.failed !== null
                                    ? 'bg-destructive'
                                    : trip.key === shown
                                      ? 'bg-primary'
                                      : 'bg-faint-foreground group-hover/trip:bg-foreground',
                            )}
                        />
                    </button>
                ))}
            </div>
        </div>
    );
}
