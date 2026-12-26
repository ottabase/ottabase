import { api, isApiError } from '@/lib/api';
import { ConnectionState, RealtimeClient } from '@ottabase/cf-realtime';
import {
    Button,
    cn,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    LiveDot,
    NativeSelect,
    NativeSelectOption,
    StatusChip,
    Switch,
    Tag,
    Textarea,
} from '@ottabase/ui';
import { AppWindow, ArrowUp, Plus, Radio, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DemoAccountButton, DemoAccountNote, useDemoGate } from '../DemoAccountGate';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { SampleRoom, type Broadcast, type RoomClient, type RoomStats } from './sampleRoom';
import { literal } from './service';
import './wire.css';

const ENDPOINT = '/api/cloudflare/realtime';
const NAME_LENGTH = 64;
const KEPT = 50;

/** What the windows on this page send. Anything else that arrives was sent by hand, and is shown as it is. */
interface Note {
    text: string;
    from: string;
    at: number;
}
const isNote = (data: unknown): data is Note =>
    typeof data === 'object' && data !== null && 'text' in data && 'from' in data && 'at' in data;

interface Heard {
    id: number;
    channel: string;
    event: string;
    data: unknown;
    /** From the press of the button to here. Not known for a copy that was handed over again. */
    took: number | null;
    kept: boolean;
}

type Send = (message: Broadcast) => Promise<boolean>;

function liveClient(): RoomClient {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return new RealtimeClient({
        url: `${protocol}//${window.location.host}${ENDPOINT}/ws`,
        clientId: `demo-${Math.random().toString(36).slice(2, 11)}`,
        autoReconnect: true,
    });
}

const explain = (problem: unknown) => {
    if (!isApiError(problem)) return 'It did not leave. Check your connection.';
    if (problem.status === 429) return 'That was more than ten in a minute. Wait a moment, then send it again.';
    return problem.message;
};

export function CloudflareRealtimeDemoPage() {
    // Without an account there is no room to ask: the two windows talk inside the page, and nothing is sent
    const locked = useDemoGate() !== null;
    /** Null until the room has answered once. */
    const [sample, setSample] = useState<boolean | null>(locked ? true : null);
    const [stats, setStats] = useState<RoomStats | null>(null);
    const [keep, setKeep] = useState(false);
    const [trip, setTrip] = useState<{ id: number; back: boolean } | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const room = useRef(new SampleRoom());
    /** The last word to both windows at once. A new one each time, so saying the same again counts. */
    const [call, setCall] = useState<Call>({ to: null });
    const [states, setStates] = useState<Record<string, ConnectionState>>({});
    const heardFrom = useCallback((name: string, state: ConnectionState) => {
        setStates((all) => ({ ...all, [name]: state }));
    }, []);
    const all = Object.values(states);
    const together = all.length > 0 && all.every((state) => state === ConnectionState.CONNECTED);

    const look = useCallback(async () => {
        try {
            setStats(await api<RoomStats>(`${ENDPOINT}/stats`));
            setSample(false);
        } catch (error) {
            // 501 is a deployment without the Durable Object. Anything else is a bad moment, and the next look tells.
            if (isApiError(error) && error.status === 501) setSample(true);
        }
    }, []);

    useEffect(() => {
        if (sample) {
            const timer = setInterval(() => setStats(room.current.stats()), 1000);
            return () => clearInterval(timer);
        }
        void look();
        const timer = setInterval(() => void look(), 5000);
        return () => clearInterval(timer);
    }, [look, sample]);

    const makeClient = useCallback(() => (sample ? room.current.join() : liveClient()), [sample]);

    const send: Send = useCallback(
        async (message) => {
            setProblem(null);
            try {
                if (sample) await room.current.broadcast(message);
                else await api(`${ENDPOINT}/broadcast`, { method: 'POST', body: message });
                void (sample ? setStats(room.current.stats()) : look());
                return true;
            } catch (error) {
                setProblem(explain(error));
                return false;
            }
        },
        [look, sample],
    );
    const sendFrom = useCallback(
        (back: boolean): Send =>
            (message) => {
                setTrip((last) => ({ id: (last?.id ?? 0) + 1, back }));
                return send({ ...message, persistForOffline: keep });
            },
        [send, keep],
    );
    const fromLeft = useMemo(() => sendFrom(false), [sendFrom]);
    const fromRight = useMemo(() => sendFrom(true), [sendFrom]);

    const code = [
        "import { RealtimeClient } from '@ottabase/cf-realtime';",
        '',
        "const client = new RealtimeClient({ url: 'wss://example.com/api/cloudflare/realtime/ws' });",
        'await client.connect();',
        "client.subscribe('orders', (event, data) => show(event, data));",
        '',
        '// On the server, when something happened',
        "import { RealtimeBroadcaster } from '@ottabase/cf-realtime/server';",
        '',
        'const broadcaster = new RealtimeBroadcaster(env.OBCF_REALTIME, room);',
        'await broadcaster.broadcast({',
        "    channels: ['orders'],",
        "    event: 'note',",
        "    data: { text: 'FH-1042 is on the press' },",
        ...(keep ? ['    persistForOffline: true, // handed over again if the line breaks and comes back'] : []),
        '});',
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="Say it once and every open window hears it. A room of your own, on a Durable Object."
                actions={
                    <>
                        {sample && <StatusChip>Sample</StatusChip>}
                        {!locked && (
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={sample !== false}
                                onClick={() =>
                                    window.open(window.location.href, '_blank', 'noopener,width=1100,height=800')
                                }
                            >
                                <AppWindow />
                                Open a second window
                            </Button>
                        )}
                    </>
                }
            />

            <DemoAccountNote>
                <DemoAccountButton size="sm">Create a free account</DemoAccountButton>
            </DemoAccountNote>

            <Stage
                title="Two windows, one room"
                description={
                    locked
                        ? 'Connect both, then write in either one. For now they talk inside this page. With an account they go through Cloudflare, and so does every other tab of yours.'
                        : sample
                          ? 'This deployment has no Durable Object, so these two talk inside the page. With the binding set they go through Cloudflare.'
                          : 'Connect both, then write in either one. Another tab of your account is in the same room, and nobody else is.'
                }
                code={code}
                language="ts"
                controls={
                    <>
                        <Button
                            size="sm"
                            variant={together || locked ? 'outline' : 'default'}
                            disabled={sample === null}
                            onClick={() => setCall({ to: together ? 'out' : 'in' })}
                        >
                            {together ? 'Disconnect both' : 'Connect both'}
                        </Button>
                        <StageControl label="Keep a copy for a broken line" htmlFor="realtime-keep">
                            <Switch id="realtime-keep" checked={keep} onCheckedChange={setKeep} />
                        </StageControl>
                        <p className="text-sm tabular-nums text-muted-foreground sm:ml-auto">
                            {stats
                                ? `${stats.totalConnections} connected, ${
                                      stats.offlineMessagesQueued === 0
                                          ? 'no copies kept'
                                          : `${stats.offlineMessagesQueued} ${stats.offlineMessagesQueued === 1 ? 'copy' : 'copies'} kept`
                                  }`
                                : 'Looking into the room'}
                        </p>
                    </>
                }
                bleed
            >
                <div className="grid items-stretch gap-4 p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] lg:gap-0">
                    <RoomWindow
                        key={`desk-${sample}`}
                        name="Front desk"
                        channels={['orders']}
                        makeClient={makeClient}
                        send={fromLeft}
                        ready={sample !== null}
                        call={call}
                        onState={heardFrom}
                    />
                    <div aria-hidden="true" className="hidden items-center lg:flex">
                        <Relay key={trip?.id ?? 0} moving={trip !== null} back={trip?.back ?? false} />
                    </div>
                    <RoomWindow
                        key={`press-${sample}`}
                        name="Press room"
                        channels={['orders', 'proofs']}
                        makeClient={makeClient}
                        send={fromRight}
                        ready={sample !== null}
                        call={call}
                        onState={heardFrom}
                    />
                </div>
                {problem && (
                    <p role="alert" className="border-t bg-card px-4 py-3 text-sm text-destructive-text sm:px-8">
                        {problem}
                    </p>
                )}
            </Stage>

            <FromTheServer send={send} stats={stats} />

            <Facts
                items={[
                    {
                        title: 'A room for each account',
                        text: 'Two tabs of yours see each other. Nobody can list, read or fill a room that is not theirs.',
                    },
                    {
                        title: 'It finds its way back',
                        text: 'A dropped line reconnects by itself and asks for its channels again.',
                    },
                    {
                        title: 'Kept for a day',
                        text: 'A kept copy is handed over again to a window whose line broke. One that was not there when it was sent does not get it.',
                    },
                ]}
            />
        </div>
    );
}

/** The room between the windows, with the message passing through it once. */
function Relay({ moving, back }: { moving: boolean; back: boolean }) {
    const [on, setOn] = useState(moving);
    return (
        <div
            data-trip={on ? 'on' : 'off'}
            onAnimationIteration={() => setOn(false)}
            className={cn('flex w-full items-center', back && '-scale-x-100')}
        >
            <span className="wire-line relative h-px flex-1 bg-input">
                <span className="wire-dot" data-leg="near" />
            </span>
            <span
                className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-full border bg-card',
                    back && '-scale-x-100',
                )}
            >
                <Radio className="size-4 text-primary" />
            </span>
            <span className="wire-line relative h-px flex-1 bg-input">
                <span className="wire-dot" data-leg="far" />
            </span>
        </div>
    );
}

/** What the dock says to both windows. */
interface Call {
    to: 'in' | 'out' | null;
}

const WORDS: Record<ConnectionState, string> = {
    [ConnectionState.CONNECTED]: 'Connected',
    [ConnectionState.CONNECTING]: 'Connecting',
    [ConnectionState.RECONNECTING]: 'Finding its way back',
    [ConnectionState.DISCONNECTED]: 'Not connected',
    [ConnectionState.FAILED]: 'Could not connect',
};

function RoomWindow({
    name,
    channels: first,
    makeClient,
    send,
    ready,
    call,
    onState,
}: {
    name: string;
    channels: string[];
    makeClient: () => RoomClient;
    send: Send;
    ready: boolean;
    call: Call;
    onState: (name: string, state: ConnectionState) => void;
}) {
    const [state, setState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
    const [channels, setChannels] = useState(first);
    const [heard, setHeard] = useState<Heard[]>([]);
    const [text, setText] = useState('');
    const [to, setTo] = useState(first[0]);
    const [adding, setAdding] = useState('');
    const [sending, setSending] = useState(false);
    const client = useRef<RoomClient | null>(null);
    const next = useRef(1);
    const copies = useRef(new Set<string>());
    const feed = useRef<HTMLOListElement>(null);

    const connected = state === ConnectionState.CONNECTED;
    const trying = state === ConnectionState.CONNECTING || state === ConnectionState.RECONNECTING;

    const listen = (channel: string) =>
        client.current?.subscribe(channel, (event, data, metadata) => {
            const kept = metadata?.offline === true;
            // The room hands a kept copy over on the way in and again with its channel: once is enough
            const copy = kept ? `${channel} ${metadata?.queuedAt ?? ''} ${JSON.stringify(data)}` : null;
            if (copy && copies.current.has(copy)) return;
            if (copy) copies.current.add(copy);
            const took = !kept && isNote(data) ? Math.max(0, Date.now() - data.at) : null;
            setHeard((all) => [...all, { id: next.current++, channel, event, data, took, kept }].slice(-KEPT));
        });

    useEffect(() => () => client.current?.disconnect(), []);
    useEffect(() => onState(name, state), [onState, name, state]);
    useEffect(() => {
        feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: 'smooth' });
    }, [heard]);

    const connect = async () => {
        if (!client.current) {
            client.current = makeClient();
            client.current.onStateChange(setState);
            channels.forEach(listen);
        }
        // A refused connection shows as the window's own state
        await client.current.connect().catch(() => {});
    };

    const answer = useRef<(call: Call) => void>(() => {});
    answer.current = ({ to: where }) => {
        if (where === 'in' && !connected && !trying) void connect();
        if (where === 'out') client.current?.disconnect();
    };
    useEffect(() => answer.current(call), [call]);

    const add = () => {
        const channel = adding.trim();
        setAdding('');
        if (!channel || channels.includes(channel)) return;
        setChannels((all) => [...all, channel]);
        listen(channel);
    };
    const leave = (channel: string) => {
        client.current?.unsubscribe(channel);
        const left = channels.filter((one) => one !== channel);
        setChannels(left);
        if (to === channel) setTo(left[0] ?? '');
    };

    const say = async () => {
        const words = text.trim();
        if (!words || !to) return;
        setSending(true);
        const note: Note = { text: words, from: name, at: Date.now() };
        if (await send({ channels: [to], event: 'note', data: note, persistForOffline: false })) setText('');
        setSending(false);
    };

    return (
        <section
            aria-label={name}
            className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-md"
        >
            <header className="flex min-h-12 items-center gap-3 border-b px-4 py-2">
                <h3 className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]">{name}</h3>
                <span className="flex min-w-0 items-center gap-2 truncate text-[0.8125rem] text-muted-foreground">
                    {connected && <LiveDot />}
                    <span role="status">{WORDS[state]}</span>
                </span>
                <Button
                    variant={connected || trying ? 'ghost' : 'outline'}
                    size="sm"
                    className="ml-auto"
                    disabled={!ready}
                    loading={state === ConnectionState.CONNECTING}
                    onClick={() => (connected || trying ? client.current?.disconnect() : void connect())}
                >
                    {connected || trying ? 'Disconnect' : heard.length > 0 ? 'Reconnect' : 'Connect'}
                </Button>
            </header>

            <ol
                ref={feed}
                aria-label={`What ${name} heard`}
                aria-live="polite"
                className="flex h-64 flex-col gap-3 overflow-y-auto px-4 py-4"
            >
                {heard.length === 0 && (
                    <li className="m-auto max-w-[30ch] text-balance text-center text-sm text-muted-foreground">
                        {connected ? 'Nothing said yet.' : 'Not in the room. Connect it to hear anything.'}
                    </li>
                )}
                {heard.map((one) => {
                    const mine = isNote(one.data) && one.data.from === name;
                    return (
                        <li
                            key={one.id}
                            className={cn(
                                'flex max-w-[85%] animate-in flex-col gap-1 duration-normal ease-theme fade-in slide-in-from-bottom-2',
                                mine ? 'items-end self-end' : 'items-start self-start',
                            )}
                        >
                            {isNote(one.data) ? (
                                <p
                                    className={cn(
                                        'whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm',
                                        mine ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground',
                                    )}
                                >
                                    {one.data.text}
                                </p>
                            ) : (
                                <pre className="max-w-full overflow-x-auto rounded-lg border bg-background px-3 py-2 font-mono text-[0.8125rem]">
                                    {JSON.stringify(one.data, null, 2)}
                                </pre>
                            )}
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {isNote(one.data) ? one.channel : `${one.event} on ${one.channel}`}
                                {one.kept ? ', handed over again' : one.took !== null && `, ${one.took} ms`}
                            </span>
                        </li>
                    );
                })}
            </ol>

            <div className="flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5">
                <span className="pr-1 text-[0.8125rem] text-muted-foreground">Hears</span>
                {channels.map((channel) => (
                    <Tag key={channel} className="gap-1 pr-0.5">
                        {channel}
                        <button
                            type="button"
                            aria-label={`${name} stops hearing ${channel}`}
                            onClick={() => leave(channel)}
                            className="relative grid size-4 place-items-center rounded-sm text-muted-foreground transition duration-fast ease-theme after:absolute after:-inset-1 hover:text-foreground"
                        >
                            <X className="size-3" />
                        </button>
                    </Tag>
                ))}
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        add();
                    }}
                    className="flex items-center gap-0.5"
                >
                    <Input
                        aria-label={`Another channel for ${name}`}
                        placeholder="another"
                        value={adding}
                        maxLength={NAME_LENGTH}
                        onChange={(event) => setAdding(event.target.value)}
                        className="h-(--control-sm) w-24 border-0 bg-transparent px-1.5 text-[0.8125rem] shadow-none"
                    />
                    <Button
                        type="submit"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Add the channel"
                        disabled={!adding.trim()}
                    >
                        <Plus />
                    </Button>
                </form>
            </div>

            <form
                className="border-t p-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void say();
                }}
            >
                <InputGroup>
                    <InputGroupInput
                        aria-label={`Write from ${name}`}
                        placeholder="FH-1042 is on the press"
                        value={text}
                        maxLength={500}
                        onChange={(event) => setText(event.target.value)}
                        disabled={!connected}
                    />
                    <InputGroupAddon align="inline-end" className="gap-1.5">
                        {channels.length > 1 && (
                            <NativeSelect
                                aria-label="On channel"
                                value={to}
                                onChange={(event) => setTo(event.target.value)}
                                className="h-7 border-0 bg-transparent py-0 text-[0.8125rem] shadow-none"
                            >
                                {channels.map((channel) => (
                                    <NativeSelectOption key={channel} value={channel}>
                                        {channel}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        )}
                        <InputGroupButton
                            type="submit"
                            size="icon-sm"
                            // Green only in the window that has something to say
                            variant={text.trim() ? 'default' : 'ghost'}
                            aria-label="Send"
                            disabled={!connected || sending || !text.trim() || !to}
                        >
                            <ArrowUp />
                        </InputGroupButton>
                    </InputGroupAddon>
                </InputGroup>
            </form>
        </section>
    );
}

/** The other side of it: an event with any name and any data, on several channels at once, as a Worker would send it. */
function FromTheServer({ send, stats }: { send: Send; stats: RoomStats | null }) {
    const [channels, setChannels] = useState('orders, proofs');
    const [event, setEvent] = useState('order.paid');
    const [data, setData] = useState('{\n  "order": "FH-1042",\n  "total": 454\n}');
    const [keep, setKeep] = useState(false);
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);

    const names = channels
        .split(',')
        .map((channel) => channel.trim())
        .filter(Boolean);
    // Words that are not JSON are sent as words
    let body: unknown = data;
    try {
        body = JSON.parse(data);
    } catch {
        // as typed
    }

    const code = [
        'await broadcaster.broadcast({',
        `    channels: [${names.map(literal).join(', ')}],`,
        `    event: ${literal(event)},`,
        `    data: ${JSON.stringify(body, null, 4).replace(/\n/g, '\n    ')},`,
        ...(keep ? ['    persistForOffline: true,'] : []),
        '});',
    ].join('\n');

    return (
        <Stage
            title="Send it from the server"
            description="What a Worker sends when an order is paid or a job is done. It lands in the windows above, if they hear the channel."
            code={code}
            language="ts"
            className="items-stretch"
        >
            <form
                className="grid w-full items-start gap-x-10 gap-y-6 lg:grid-cols-2"
                onSubmit={async (submit) => {
                    submit.preventDefault();
                    setSending(true);
                    setSent(await send({ channels: names, event: event.trim(), data: body, persistForOffline: keep }));
                    setSending(false);
                }}
            >
                <FieldGroup className="gap-5">
                    <Field>
                        <FieldLabel htmlFor="broadcast-channels">Channels</FieldLabel>
                        <Input
                            id="broadcast-channels"
                            value={channels}
                            onChange={(change) => setChannels(change.target.value)}
                        />
                        <FieldDescription>Up to ten, with commas between them.</FieldDescription>
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="broadcast-event">Event</FieldLabel>
                        <Input
                            id="broadcast-event"
                            value={event}
                            maxLength={NAME_LENGTH}
                            onChange={(change) => setEvent(change.target.value)}
                            className="font-mono text-[0.8125rem]"
                            spellCheck={false}
                        />
                    </Field>
                    <Field orientation="horizontal" className="justify-between">
                        <FieldLabel htmlFor="broadcast-keep">Keep a copy for a broken line</FieldLabel>
                        <Switch id="broadcast-keep" checked={keep} onCheckedChange={setKeep} />
                    </Field>
                </FieldGroup>
                <FieldGroup className="gap-5">
                    <Field>
                        <FieldLabel htmlFor="broadcast-data">Data</FieldLabel>
                        <Textarea
                            id="broadcast-data"
                            rows={6}
                            value={data}
                            onChange={(change) => setData(change.target.value)}
                            className="font-mono text-[0.8125rem]"
                            spellCheck={false}
                        />
                    </Field>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <Button
                            type="submit"
                            loading={sending}
                            disabled={names.length === 0 || names.length > 10 || !event.trim()}
                        >
                            Send it
                        </Button>
                        <p role="status" className="text-sm text-muted-foreground">
                            {sent &&
                                !sending &&
                                (stats && stats.channels.length > 0
                                    ? `Sent. Heard now: ${stats.channels
                                          .map((one) => `${one.channel} by ${one.subscriberCount}`)
                                          .join(', ')}.`
                                    : 'Sent, and nobody was listening.')}
                        </p>
                    </div>
                </FieldGroup>
            </form>
        </Stage>
    );
}
