/**
 * OttaAI playground: real app routes, not a parallel demo client.
 *
 * Chat calls `/api/ai/complete` (the `scan` task attaches an image and returns JSON); vectors
 * call `/api/ai/embed`. Both resolve the signed-in
 * tenant's selected credential before the platform fallback, enforce their task policy on
 * the server, and expose only redacted provenance back to this page.
 */
import { api, isApiError } from '@/lib/api';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { Button, cn, FileInput, Input, Skeleton, Spinner, Textarea, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { CornerDownLeft, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { DemoAccountButton, DemoAccountNote, useDemoGate } from '../DemoAccountGate';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { SAMPLE_MODEL, SAMPLE_VECTORS } from './ai/sampleVectors';
import { IMAGE_TYPES, readImage, type AttachedImage } from './ai/scan-image';
import { likeness, outline, toyVector } from './ai/vectors';
import { AssistantDemoPanel } from './AssistantDemoPanel'; // otta:only mcp

type Source = 'byok' | 'platform' | null;

interface AiStatus {
    configured: boolean;
    source: Source;
    reason: string;
    provider: string | null;
    model: string | null;
    keyHint: string | null;
    hasSecret: boolean;
    strategy: string;
    gates: Record<string, { allowed: boolean; reason?: string }>;
}

interface Served {
    source: Source;
    provider: string | null;
    model: string | null;
}

interface CompleteResponse extends Served {
    text: string;
    /** Present for tasks that answer in JSON (`scan`). */
    json?: Record<string, unknown>;
    usage: { input: number; output: number; cached?: number } | null;
}

interface EmbedResponse extends Served {
    vectors: number[][];
    usage: { input: number } | null;
}

/** The model as the gateway names it: `openai/gpt-4o-mini`. */
const fullName = ({ provider, model }: Pick<Served, 'provider' | 'model'>) =>
    model && provider && !model.includes('/') ? `${provider}/${model}` : (model ?? provider);

/** What the page knows about the reader's own route before anything is sent. */
interface Route {
    state: 'checking' | 'signed-out' | 'ready' | 'closed';
    status: AiStatus | null;
    error: string | null;
}

function useRoute(): Route {
    const { isAuthenticated, isInitialized, isLoading } = useSession();
    const [status, setStatus] = useState<AiStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [closed, setClosed] = useState(false);
    const signedIn = isInitialized && !isLoading && isAuthenticated;

    useEffect(() => {
        if (!signedIn) return;
        let live = true;
        api<{ data: AiStatus }>('/api/ai/status')
            .then((answer) => live && setStatus(answer?.data ?? null))
            .catch((failure) => {
                if (!live) return;
                setClosed(isApiError(failure) && failure.code === 'NOT_CONFIGURED');
                setError(isApiError(failure) ? failure.message : 'The app did not answer.');
            });
        return () => {
            live = false;
        };
    }, [signedIn]);

    if (!isInitialized || isLoading) return { state: 'checking', status, error };
    if (!isAuthenticated) return { state: 'signed-out', status, error };
    if (closed || (status && !status.configured)) return { state: 'closed', status, error: null };
    // A route that could not be read may still work: sending is what finds out.
    return { state: status || error ? 'ready' : 'checking', status, error };
}

export function CloudflareAIDemoPage() {
    const route = useRoute();
    const ready = route.state === 'ready';
    const locked = useDemoGate() !== null;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="The app names a task. The server finds whose key pays, which model answers and how much it may say, then tells you what it did." />
            <DemoAccountNote />
            <WhoAnswers route={route} />
            <ChatStage ready={ready} locked={locked} />
            <VectorStage ready={ready} locked={locked} />
            {/* otta:begin mcp */}
            <AssistantDemoPanel signedIn={route.state !== 'signed-out' && route.state !== 'checking'} />
            {/* otta:end mcp */}
            <Facts
                items={[
                    {
                        title: 'Keys stay on the server',
                        text: 'The browser learns whose key was used, never the key, and never the gateway token.',
                    },
                    {
                        title: 'A task is a policy',
                        text: 'Each one says who may pay, what the model must be able to do and how long the answer may be.',
                    },
                    {
                        title: 'One place to look',
                        text: 'Every call goes through Cloudflare AI Gateway, with its logs, its cache and its costs.',
                    },
                    {
                        title: 'Photos get smaller first',
                        text: 'A picture is resized in the browser, so a phone photo is a few hundred kilobytes on the way.',
                    },
                    {
                        title: 'Changing the model',
                        text: 'Nothing on this page names one. Move a task to another model and no screen changes.',
                    },
                    {
                        title: 'Vectors are yours to store',
                        text: 'This page throws them away. Keep them in Vectorize when a feature needs to search.',
                    },
                ]}
            />
        </div>
    );
}

/** The two that can pay, on one line, and the one that would. */
function WhoAnswers({ route }: { route: Route }) {
    const { user } = useSession();
    const { state, status } = route;
    const model = status && fullName(status);
    const stops: { source: Exclude<Source, null>; title: string; text: string }[] = [
        { source: 'byok', title: 'Your key', text: 'Yours, or the one your workspace shares. It goes first.' },
        { source: 'platform', title: "The app's own model", text: 'Steps in for the tasks that allow it.' },
    ];

    let words: ReactNode;
    if (state === 'checking') words = <Skeleton className="h-5 w-64" />;
    else if (state === 'signed-out') words = 'Which of the two pays is settled by who is signed in.';
    else if (state === 'closed') {
        words = (
            <>
                <span>Nothing can answer yet: no key of yours, and the app has no model of its own.</span>
                <Button size="sm" variant="outline" asChild>
                    {isPlatformAdmin(user) ? (
                        <Link to="/admin/infrastructure/ai">See what is left to set</Link>
                    ) : (
                        <Link to="/profile">Add a key of your own</Link>
                    )}
                </Button>
            </>
        );
    } else {
        words = (
            <>
                <span>
                    {!status
                        ? `Which one is not known: ${route.error}`
                        : status.source === 'byok'
                          ? 'Your key answers'
                          : "The app's own model answers"}
                    {model && (
                        <>
                            {' '}
                            with <span className="font-mono text-[0.8125rem] text-foreground">{model}</span>
                        </>
                    )}
                    {status && '.'}
                </span>
                <Button size="sm" variant="outline" asChild>
                    <Link to="/profile">Your keys</Link>
                </Button>
            </>
        );
    }

    return (
        <section aria-label="Who answers you" className="flex flex-col gap-5">
            <ol className="grid grid-cols-2 gap-x-8">
                {stops.map((stop, i) => {
                    const lit = state === 'ready' && status?.source === stop.source;
                    return (
                        <li key={stop.source} className="relative flex flex-col gap-1 pt-6">
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'absolute left-0 top-[5px] h-px bg-border',
                                    i === 0
                                        ? '-right-8'
                                        : 'right-0 [mask-image:linear-gradient(to_right,#000,transparent)]',
                                )}
                            />
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'absolute left-0 top-0 size-[11px] rounded-full border-2 transition-colors duration-normal ease-theme',
                                    lit ? 'border-primary bg-primary' : 'border-input bg-card',
                                )}
                            />
                            <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em]">
                                {stop.title}
                                {lit && <span className="sr-only">, in use</span>}
                            </h2>
                            <p className="max-w-[40ch] text-sm leading-relaxed text-muted-foreground">{stop.text}</p>
                        </li>
                    );
                })}
            </ol>
            <div
                aria-live="polite"
                className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm text-muted-foreground"
            >
                {words}
            </div>
        </section>
    );
}

/** "On your key, openai/gpt-4o-mini. 118 tokens in, 80 out." */
function Provenance({ served, children }: { served: Served; children?: ReactNode }) {
    const name = fullName(served);
    const who =
        served.source === 'byok' ? 'On your key' : served.source === 'platform' ? 'On the app' : 'Unknown source';
    return (
        <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{who}</span>
            {name && ', '}
            {name && <span className="font-mono text-[0.8125rem]">{name}</span>}
            {children && <>. {children}</>}
        </p>
    );
}

const TASKS = [
    { key: 'assist', label: 'Assist', note: "A plain question. The app's own model steps in when you have no key." },
    { key: 'summarize', label: 'Summarize', note: 'Longer text in, a short answer out. Your model goes first.' },
    { key: 'extract', label: 'Extract', note: 'Only on a key of your own: the app never pays for this one.' },
    { key: 'scan', label: 'Scan a photo', note: 'A receipt, an invoice, a form. It answers in JSON.' },
] as const;

const CHAT_SYSTEM = 'Answer in three short bullets.';
const CHAT_PROMPT = 'What should a bakery write on the box of a cake it ships?';
const SCAN_PROMPT = 'Extract the merchant, date, currency, line items and total. Use null for anything unreadable.';
const SAMPLE = [
    'What it is and who made it, large enough to read at the door.',
    'Eat by this day, and where to keep it until then.',
    'What is in it, with the allergens in bold.',
];

function ChatStage({ ready, locked }: { ready: boolean; locked: boolean }) {
    const [task, setTask] = useState<string>('assist');
    const [prompt, setPrompt] = useState(CHAT_PROMPT);
    const [system, setSystem] = useState(CHAT_SYSTEM);
    const [image, setImage] = useState<AttachedImage | null>(null);
    const [response, setResponse] = useState<CompleteResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const scanning = task === 'scan';
    const canSend = ready && !sending && !!prompt.trim() && (!scanning || !!image);

    const changeTask = (next: string) => {
        setTask(next);
        // Swap only the untouched sample prompt; never overwrite what the person typed.
        setPrompt((current) =>
            next === 'scan' && current === CHAT_PROMPT
                ? SCAN_PROMPT
                : next !== 'scan' && current === SCAN_PROMPT
                  ? CHAT_PROMPT
                  : current,
        );
        // Three bullets are no use to a task that answers in JSON.
        setSystem((current) =>
            next === 'scan' && current === CHAT_SYSTEM ? '' : next !== 'scan' && current === '' ? CHAT_SYSTEM : current,
        );
    };

    const attach = async (file: File | undefined) => {
        if (!file) return;
        try {
            setImage(await readImage(file));
            setError(null);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Could not read that file');
        }
    };

    // Image tasks have their own route: it accepts the large body a photo needs, which
    // the text route deliberately does not.
    const path = scanning ? '/api/ai/vision' : '/api/ai/complete';
    const send = async (event?: FormEvent) => {
        event?.preventDefault();
        if (!canSend) return;
        setSending(true);
        setError(null);
        setResponse(null);
        try {
            setResponse(
                await api<CompleteResponse>(path, {
                    method: 'POST',
                    body: {
                        task,
                        prompt: prompt.trim(),
                        ...(system.trim() ? { system: system.trim() } : {}),
                        ...(scanning && image ? { images: [{ mimeType: image.mimeType, data: image.data }] } : {}),
                    },
                }),
            );
        } catch (failure) {
            setError(isApiError(failure) ? failure.message : 'The request did not go out. Try again.');
        } finally {
            setSending(false);
        }
    };

    const quote = (text: string) => JSON.stringify(text.trim());
    const code = `const { text, ${scanning ? 'json, ' : ''}source, model, usage } = await api('${path}', {
    method: 'POST',
    body: {
        task: '${task}',
        prompt: ${quote(prompt)},${system.trim() ? `\n        system: ${quote(system)},` : ''}${scanning ? "\n        images: [{ mimeType: 'image/jpeg', data: base64 }]," : ''}
    },
});`;

    return (
        <Stage
            title="Ask"
            description={TASKS.find((entry) => entry.key === task)?.note}
            className="!block !p-0"
            code={code}
            language="ts"
            controls={
                <>
                    <StageControl label="Task" className="max-w-full">
                        <ToggleGroup
                            type="single"
                            size="sm"
                            aria-label="Task"
                            value={task}
                            onValueChange={(next) => next && changeTask(next)}
                            className="h-auto max-w-full flex-wrap justify-start"
                        >
                            {TASKS.map((entry) => (
                                <ToggleGroupItem key={entry.key} value={entry.key}>
                                    {entry.label}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </StageControl>
                    <StageControl
                        label="Instructions"
                        htmlFor="ai-system"
                        className="min-w-0 flex-1 basis-72 [&>label]:whitespace-nowrap"
                    >
                        <Input
                            id="ai-system"
                            value={system}
                            onChange={(event) => setSystem(event.target.value)}
                            placeholder="None"
                        />
                    </StageControl>
                </>
            }
        >
            <div aria-live="polite" className="flex min-h-[15rem] flex-col justify-end gap-3 px-5 pb-6 pt-8 sm:px-10">
                {sending ? (
                    <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
                        <Spinner className="size-4" /> Waiting for the model
                    </p>
                ) : error ? (
                    <p role="alert" className="max-w-[62ch] text-[0.9375rem] leading-relaxed text-destructive-text">
                        {error}
                    </p>
                ) : response ? (
                    <>
                        {response.json ? (
                            <CodeBlock code={JSON.stringify(response.json, null, 2)} language="json" />
                        ) : (
                            <p className="max-w-[68ch] whitespace-pre-wrap text-[1.0625rem] leading-relaxed">
                                {response.text}
                            </p>
                        )}
                        <Provenance served={response}>
                            {response.usage && (
                                <span className="tabular-nums">
                                    {response.usage.input.toLocaleString()} tokens in,{' '}
                                    {response.usage.output.toLocaleString()} out
                                    {response.usage.cached ? `, ${response.usage.cached.toLocaleString()} cached` : ''}
                                </span>
                            )}
                        </Provenance>
                    </>
                ) : (
                    <>
                        {scanning ? (
                            <p className="max-w-[68ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
                                The JSON lands here, with a field for each thing you asked for.
                            </p>
                        ) : (
                            <ul className="flex max-w-[68ch] list-disc flex-col gap-1.5 pl-5 text-[1.0625rem] leading-relaxed text-muted-foreground marker:text-faint-foreground">
                                {SAMPLE.map((line) => (
                                    <li key={line}>{line}</li>
                                ))}
                            </ul>
                        )}
                        <p className="text-sm text-subtle-foreground">
                            {scanning ? 'Attach a photo to start.' : 'A sample, written by hand. Yours replaces it.'}
                        </p>
                    </>
                )}
            </div>
            <form onSubmit={send} className="border-t bg-card p-3 sm:p-4">
                {scanning && (
                    <div className="mb-3">
                        {image ? (
                            <div className="flex items-center gap-3 rounded-md border p-2">
                                <img src={image.previewUrl} alt="" className="size-12 rounded-sm border object-cover" />
                                <span className="min-w-0 flex-1 truncate text-sm">{image.name}</span>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Remove the photo"
                                    onClick={() => setImage(null)}
                                >
                                    <X />
                                </Button>
                            </div>
                        ) : (
                            <FileInput
                                id="ai-image"
                                aria-label="Photo"
                                accept={IMAGE_TYPES.join(',')}
                                placeholder="Choose a photo"
                                hint="JPEG, PNG, GIF or WebP"
                                onChange={([file]) => void attach(file)}
                            />
                        )}
                    </div>
                )}
                <div className="flex items-end gap-2">
                    <Textarea
                        aria-label="Prompt"
                        value={prompt}
                        onChange={(event) => setPrompt(event.target.value)}
                        rows={2}
                        placeholder="Ask anything"
                        className="max-h-60 min-h-[5.25rem] flex-1 resize-none [field-sizing:content] sm:min-h-[3.25rem] border-0 bg-transparent px-2 text-base shadow-none focus-visible:ring-0"
                        onKeyDown={(event) => {
                            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                            event.preventDefault();
                            void send();
                        }}
                    />
                    {locked ? (
                        <DemoAccountButton>Create an account to send</DemoAccountButton>
                    ) : (
                        <Button type="submit" disabled={!canSend} title="Enter sends, Shift and Enter makes a new line">
                            <CornerDownLeft className="draw-line" />
                            Send
                        </Button>
                    )}
                </div>
            </form>
        </Stage>
    );
}

const LINES = `How do I get my money back?
Refunds take five working days
Send back a loaf that came out wrong
Our oven is from 1962`;
/** The route takes this many texts at once. */
const MOST_LINES = 16;

/** Text to numbers, and what the numbers are for: the first line is a question, the rest are sorted by it. */
function VectorStage({ ready, locked }: { ready: boolean; locked: boolean }) {
    const [text, setText] = useState(LINES);
    const [dimensions, setDimensions] = useState('');
    const [answer, setAnswer] = useState<{ lines: string[]; response: EmbedResponse } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const lines = useMemo(
        () =>
            text
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean),
        [text],
    );
    const real = answer && answer.lines.join('\n') === lines.join('\n') ? answer.response : null;
    // Three kinds: what the model just answered, the stored ones for the lines the page came with, and a stand-in
    const stored = !real && lines.every((line) => line in SAMPLE_VECTORS);
    const vectors = real ? real.vectors : lines.map((line) => (stored ? SAMPLE_VECTORS[line]! : toyVector(line)));
    const [question, ...others] = lines;
    const ranked = others
        .map((line, i) => ({
            at: i,
            line,
            vector: vectors[i + 1] ?? [],
            like: likeness(vectors[0] ?? [], vectors[i + 1] ?? []),
        }))
        .sort((a, b) => b.like - a.like);

    const send = async () => {
        if (!ready || lines.length === 0 || sending) return;
        setSending(true);
        setError(null);
        try {
            const response = await api<EmbedResponse>('/api/ai/embed', {
                method: 'POST',
                body: {
                    input: lines.length === 1 ? lines[0] : lines,
                    ...(dimensions.trim() ? { dimensions: Number(dimensions) } : {}),
                },
            });
            setAnswer({ lines, response });
        } catch (failure) {
            setError(isApiError(failure) ? failure.message : 'The request did not go out. Try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <Stage
            title="Search by meaning"
            description="Each line of text becomes a line of numbers. The first is the question; the others are sorted by how close they come."
            className="!block !p-0"
            code={`const { vectors } = await api('/api/ai/embed', {
    method: 'POST',
    body: {
        input: ${JSON.stringify(lines, null, 4).replace(/\n/g, '\n        ')},${dimensions.trim() ? `\n        dimensions: ${dimensions},` : ''}
    },
});
// vectors[0] is the question. One vector per line, in order.`}
            language="ts"
            controls={
                <>
                    <StageControl label="Numbers in each" htmlFor="embedding-dimensions">
                        <Input
                            id="embedding-dimensions"
                            inputMode="numeric"
                            value={dimensions}
                            onChange={(event) => setDimensions(event.target.value.replace(/[^0-9]/g, ''))}
                            placeholder="1536"
                            title="1 to 1536. Fewer are cheaper to store and a little less exact."
                            className="w-24 tabular-nums"
                        />
                    </StageControl>
                    {!locked && (
                        <Button
                            className="ml-auto"
                            variant={stored ? 'outline' : 'default'}
                            onClick={() => void send()}
                            loading={sending}
                            disabled={!ready || lines.length === 0 || lines.length > MOST_LINES}
                        >
                            Ask the model for these
                        </Button>
                    )}
                </>
            }
        >
            <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <div className="flex flex-col gap-2 border-b bg-card p-5 lg:border-b-0 lg:border-r">
                    <label htmlFor="embedding-text" className="text-sm font-medium">
                        One text on each line
                    </label>
                    <Textarea
                        id="embedding-text"
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        rows={9}
                        className="flex-1 resize-none leading-7"
                    />
                    <p
                        className={cn(
                            'text-sm text-muted-foreground',
                            lines.length > MOST_LINES && 'text-destructive-text',
                        )}
                    >
                        {lines.length} of {MOST_LINES} lines
                    </p>
                </div>
                <div className="flex min-w-0 flex-col gap-4 p-5 sm:p-7">
                    {question ? (
                        <>
                            <div className="flex flex-col gap-1">
                                <p className="font-medium">{question}</p>
                                <Outline vector={vectors[0] ?? []} strong />
                            </div>
                            <ol className="flex flex-col divide-y border-t">
                                {ranked.map((entry) => (
                                    <li key={entry.at} className="grid grid-cols-[minmax(0,1fr)_3.5rem] gap-x-4 py-3">
                                        <span className="min-w-0 truncate text-sm">{entry.line}</span>
                                        <span className="text-right text-sm font-medium tabular-nums">
                                            {Math.round(entry.like * 100)}%<span className="sr-only"> alike</span>
                                        </span>
                                        <span className="col-span-2">
                                            <Outline vector={entry.vector} opacity={0.3 + entry.like * 0.7} />
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </>
                    ) : (
                        <p className="text-sm text-muted-foreground">Write a line to see it as numbers.</p>
                    )}
                    <div aria-live="polite" className="mt-auto text-sm text-muted-foreground">
                        {error ? (
                            <p className="text-destructive-text">{error}</p>
                        ) : real ? (
                            <Provenance served={real}>
                                <span className="tabular-nums">
                                    {real.vectors.length} {real.vectors.length === 1 ? 'vector' : 'vectors'} of{' '}
                                    {(real.vectors[0]?.length ?? 0).toLocaleString()} numbers
                                    {real.usage && `, ${real.usage.input.toLocaleString()} tokens in`}
                                </span>
                            </Provenance>
                        ) : stored ? (
                            <p className="text-pretty">
                                Real vectors, kept from an earlier run of{' '}
                                <span className="font-mono text-[0.8125rem]">{SAMPLE_MODEL}</span>. The question and its
                                answer share no word: the model knows that a refund is money back.
                            </p>
                        ) : (
                            <p className="text-pretty">
                                Your own lines have no vectors yet. Until {locked ? 'you have an account' : 'you ask'},
                                these are stand-ins made from shared letters, which know nothing of what you mean.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </Stage>
    );
}

/** A vector drawn as one line, so two of them can be compared by eye. */
function Outline({ vector, opacity = 1, strong = false }: { vector: number[]; opacity?: number; strong?: boolean }) {
    const heights = outline(vector);
    const d = heights.map((h, i) => `${i ? 'L' : 'M'}${i} ${(14 - h * 12).toFixed(2)}`).join('');
    return (
        <svg
            aria-hidden="true"
            viewBox={`0 0 ${Math.max(1, heights.length - 1)} 28`}
            preserveAspectRatio="none"
            className={cn('h-8 w-full', strong ? 'text-primary' : 'text-foreground')}
            style={{ opacity }}
        >
            <path d={d} fill="none" stroke="currentColor" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
        </svg>
    );
}
