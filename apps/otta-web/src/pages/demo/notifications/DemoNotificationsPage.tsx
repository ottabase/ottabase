/**
 * The notifications demo: write one, send it, and watch it travel to a bell. Signed in, it goes through the server and
 * comes back over a socket, so a second tab gets it too.
 */
import { RelativeTime } from '@/components/RelativeTime';
import {
    Button,
    CountBadge,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldLabel,
    Input,
    LiveDot,
    StatusChip,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
    cn,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { Bell, Mail, Send, Server, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { ACTION, useBell, type Draft, type Priority, type Received, type Way, type Wire } from './useBell';

const SAMPLES = [
    {
        title: 'Your order is on its way',
        message: 'It left the workshop this morning and should be with you on Friday.',
    },
    { title: 'Linnaeus replied to you', message: 'He says the fern cannot be called Gerald.' },
    { title: 'Payment failed', message: 'Your card was declined. Update it to keep your plan.' },
    { title: 'Your export is ready', message: 'All 4,210 rows are in one file. The link works for a day.' },
];

const PRIORITIES: { value: Priority; label: string }[] = [
    { value: 'low', label: 'Low' },
    { value: 'normal', label: 'Normal' },
    { value: 'high', label: 'High' },
    { value: 'urgent', label: 'Urgent' },
];

const SETUP_CODE = `import { createEmailChannel, createWebSocketChannel } from '@ottabase/notifications/channels';
import { NotificationManager } from '@ottabase/notifications/manager';

const manager = new NotificationManager({ defaultChannels: ['websocket', 'email'] });

manager.registerChannel(createWebSocketChannel({ broadcaster }));
manager.registerChannel(createEmailChannel({ mailer, from: 'hello@example.com' }));`;

const quoted = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** The call that sends what is written on the stage. */
const codeFor = (draft: Draft) => `await manager.notify({
    recipient: { userId: user.id, email: user.email },
    payload: {
        title: ${quoted(draft.title)},
        message: ${quoted(draft.message)},
        actionUrl: '${ACTION.actionUrl}',
        actionText: '${ACTION.actionText}',
        metadata: { priority: '${draft.priority}' }, // reaches the screen with it
    },
    options: { channels: ['${draft.way}'], priority: '${draft.priority}' },
});`;

const WIRE: Record<Wire, string> = {
    tab: 'You are signed out, so it stays in this tab. Signed in, it goes through the server.',
    connecting: 'Connecting to the server.',
    live: 'You are connected. Open this page in a second tab: it arrives there too.',
    lost: 'The server is out of reach, so it stays in this tab. Reload the page to connect again.',
};

export function DemoNotificationsPage() {
    const [sample, setSample] = useState(0);
    const [draft, setDraft] = useState<Draft>({ ...SAMPLES[0], priority: 'normal', way: 'websocket' });
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [shown, setShown] = useState<'all' | Way>('all');
    const bell = useRef<HTMLSpanElement>(null);
    const pulse = useRef<HTMLSpanElement>(null);

    const { received, send, markRead, wire } = useBell(() => {
        // The bell swings and the line lights from one end to the other, once
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        bell.current?.animate(
            [0, 16, -13, 9, -6, 3, 0].map((angle) => ({ rotate: `${angle}deg` })),
            { duration: 760, delay: 180, easing: 'ease-out' },
        );
        pulse.current?.animate(
            [
                { transform: 'scaleX(0)', transformOrigin: 'left' },
                { transform: 'scaleX(1)', transformOrigin: 'left', offset: 0.4 },
                { transform: 'scaleX(1)', transformOrigin: 'right', offset: 0.41 },
                { transform: 'scaleX(0)', transformOrigin: 'right' },
            ],
            { duration: 620, easing: 'ease-in-out' },
        );
    });

    const submit = async () => {
        setSending(true);
        setError(null);
        const problem = await send(draft);
        setSending(false);
        if (problem) return setError(problem);
        // The next press sends something else, unless the words are your own
        const { title, message } = SAMPLES[sample];
        if (draft.title === title && draft.message === message) {
            const next = (sample + 1) % SAMPLES.length;
            setSample(next);
            setDraft((prev) => ({ ...prev, ...SAMPLES[next] }));
        }
    };

    const unread = received.filter((item) => !item.read).length;
    const latest = received[0];
    const list = received.filter((item) => shown === 'all' || item.way === shown);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Tell a person something while they have your app open, or by email when they do not. One call does both." />

            <Stage
                title="Send yourself one"
                description={WIRE[wire]}
                bleed
                code={codeFor(draft)}
                language="typescript"
                controls={
                    <>
                        <StageControl label="Goes">
                            <ToggleGroup
                                type="single"
                                aria-label="Goes"
                                value={draft.way}
                                onValueChange={(way) => way && setDraft((prev) => ({ ...prev, way: way as Way }))}
                            >
                                <ToggleGroupItem value="websocket">Live</ToggleGroupItem>
                                <ToggleGroupItem value="email">By email</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Priority">
                            <ToggleGroup
                                type="single"
                                aria-label="Priority"
                                value={draft.priority}
                                onValueChange={(priority) =>
                                    priority && setDraft((prev) => ({ ...prev, priority: priority as Priority }))
                                }
                            >
                                {PRIORITIES.map((level) => (
                                    <ToggleGroupItem key={level.value} value={level.value}>
                                        {level.label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                    </>
                }
            >
                {/* From the app to the person, and how long the last one took */}
                <div className="flex items-center gap-4 border-b px-5 py-5 sm:px-8">
                    <span className="flex shrink-0 items-center gap-2.5 text-sm font-medium">
                        <span className="flex size-10 items-center justify-center rounded-lg border bg-card">
                            <Server className="size-[1.125rem]" aria-hidden="true" />
                        </span>
                        <span className="hidden sm:inline">Your app</span>
                    </span>
                    <span className="relative flex h-6 min-w-0 flex-1 items-center justify-center">
                        <span
                            aria-hidden="true"
                            className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-input"
                        />
                        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2">
                            <span ref={pulse} className="block h-full scale-x-0 bg-primary" />
                        </span>
                        <span
                            role="status"
                            className="relative bg-background px-2.5 text-[0.8125rem] tabular-nums text-muted-foreground"
                        >
                            {!latest
                                ? 'Nothing sent yet'
                                : latest.way === 'email'
                                  ? 'Written, not mailed'
                                  : `There in ${latest.ms} ms`}
                        </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2.5 text-sm font-medium">
                        <span className="hidden sm:inline">You</span>
                        <span className="relative flex size-10 items-center justify-center rounded-lg border bg-card">
                            <span ref={bell} className="origin-top">
                                <Bell className="size-[1.125rem]" aria-hidden="true" />
                            </span>
                            {unread > 0 && (
                                <CountBadge
                                    brand
                                    className="absolute -right-2 -top-2 ring-2 ring-background"
                                    aria-label={`${unread} unread`}
                                >
                                    {unread}
                                </CountBadge>
                            )}
                        </span>
                    </span>
                </div>

                <div className="flex flex-col lg:flex-row">
                    <form
                        className="flex min-w-0 flex-1 flex-col gap-5 p-5 sm:p-8"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submit();
                        }}
                    >
                        <Field className="gap-1.5">
                            <FieldLabel htmlFor="notification-title">Title</FieldLabel>
                            <Input
                                id="notification-title"
                                required
                                maxLength={120}
                                value={draft.title}
                                onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
                            />
                        </Field>
                        <Field className="gap-1.5">
                            <FieldLabel htmlFor="notification-message">Message</FieldLabel>
                            <Textarea
                                id="notification-message"
                                required
                                rows={3}
                                maxLength={500}
                                value={draft.message}
                                onChange={(event) => setDraft((prev) => ({ ...prev, message: event.target.value }))}
                            />
                        </Field>
                        <div className="flex flex-col gap-2">
                            <Button type="submit" className="w-fit" loading={sending} disabled={wire === 'connecting'}>
                                <Send className="draw-line" />
                                Send it to me
                            </Button>
                            {error && (
                                <p role="alert" className="text-sm text-destructive-text">
                                    {error}
                                </p>
                            )}
                        </div>
                    </form>

                    <div className="flex min-w-0 flex-[1.2] flex-col border-t bg-card lg:border-l lg:border-t-0">
                        <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                            <ToggleGroup
                                type="single"
                                size="sm"
                                aria-label="Show"
                                value={shown}
                                onValueChange={(value) => value && setShown(value as typeof shown)}
                            >
                                <ToggleGroupItem value="all">All</ToggleGroupItem>
                                <ToggleGroupItem value="websocket">Live</ToggleGroupItem>
                                <ToggleGroupItem value="email">Email</ToggleGroupItem>
                            </ToggleGroup>
                            <span className="flex items-center gap-2">
                                {wire === 'live' && (
                                    <span className="inline-flex items-center gap-2 text-[0.8125rem] font-medium text-success-text">
                                        <LiveDot />
                                        Connected
                                    </span>
                                )}
                                <Button variant="ghost" size="sm" disabled={unread === 0} onClick={() => markRead()}>
                                    Mark all as read
                                </Button>
                            </span>
                        </div>
                        {list.length === 0 ? (
                            <Empty variant="plain" className="flex-1 py-10">
                                <EmptyIcon>
                                    <Bell />
                                </EmptyIcon>
                                <EmptyTitle>
                                    {received.length === 0 ? 'Nothing for you yet' : 'None of this kind yet'}
                                </EmptyTitle>
                                <EmptyDescription>Send one and it lands here.</EmptyDescription>
                            </Empty>
                        ) : (
                            <ul aria-label="Received" className="max-h-96 divide-y overflow-y-auto overscroll-contain">
                                {list.map((item) => (
                                    <Arrival key={item.id} item={item} onRead={() => markRead(item.id)} />
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </Stage>

            <section className="flex flex-col gap-4">
                <h2 className="text-xl font-semibold tracking-[-0.03em]">Set up once</h2>
                <CodeBlock code={SETUP_CODE} language="typescript" />
            </section>

            <Facts
                items={[
                    {
                        title: 'One call, every channel',
                        text: 'You say who and what. The channels you registered do the carrying.',
                    },
                    {
                        title: 'Later, if you like',
                        text: 'Hand it to a queue and the request does not wait for a mail server.',
                    },
                    {
                        title: 'People choose',
                        text: 'Each person can turn off one kind of notification, or all of them on one channel.',
                    },
                    {
                        title: 'You know what became of it',
                        text: 'There is a table to keep them in, each one waiting, sent, failed or read.',
                    },
                    {
                        title: 'Links are checked',
                        text: 'A link that would run a script never makes it into the mail.',
                    },
                    {
                        title: 'Not for your own alarms',
                        text: (
                            <>
                                A failing task or an app that is down goes to the people who run it, through{' '}
                                <Link
                                    to={'/docs/$' as never}
                                    params={{ _splat: 'packages/alerts' } as never}
                                    className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4"
                                >
                                    alerts
                                </Link>
                                .
                            </>
                        ),
                    },
                ]}
            />
        </div>
    );
}

/** Reaches past the words, so a line of text is still 32px to press. */
const HIT_AREA = "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";

/** One that arrived. Unread it is marked and set in full strength; read it steps back. */
function Arrival({ item, onRead }: { item: Received; onRead: () => void }) {
    const Way = item.way === 'email' ? Mail : Zap;
    return (
        <li className="flex gap-3.5 px-4 py-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-slow">
            <span
                aria-hidden="true"
                className={cn(
                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border text-muted-foreground',
                    !item.read && 'border-accent-line bg-accent text-accent-foreground',
                )}
            >
                <Way className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-start justify-between gap-3">
                    <p className={cn('min-w-0 break-words text-sm font-semibold', item.read && 'font-medium')}>
                        {item.title}
                        {!item.read && <span className="sr-only"> (unread)</span>}
                    </p>
                    <RelativeTime value={item.at} className="shrink-0 text-[0.8125rem] text-muted-foreground" />
                </div>
                <p className="break-words text-sm leading-relaxed text-muted-foreground">{item.message}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                    {item.priority === 'urgent' && <StatusChip tone="red">Urgent</StatusChip>}
                    {item.priority === 'high' && <StatusChip tone="amber">High</StatusChip>}
                    {item.actionUrl && (
                        <Link to={item.actionUrl as never} className={`link-line rounded-sm font-medium ${HIT_AREA}`}>
                            {item.actionText}
                        </Link>
                    )}
                    {!item.read && (
                        <button
                            type="button"
                            onClick={onRead}
                            className={`link-line rounded-sm font-medium text-muted-foreground hover:text-foreground ${HIT_AREA}`}
                        >
                            Mark as read
                        </button>
                    )}
                </div>
            </div>
        </li>
    );
}
