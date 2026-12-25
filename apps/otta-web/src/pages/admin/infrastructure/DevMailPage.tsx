import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { getErrorMessage, isApiError } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    ConfirmDialog,
    CopyButton,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    GlideMarker,
    NativeSelect,
    NativeSelectOption,
    PageHeader,
    SetupStep,
    SetupSteps,
    SkeletonRows,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
    toast,
    useGlide,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { sanitizeBlockHtml, sanitizeUrl } from '@ottabase/utils/sanitize';
import { stripHtml } from '@ottabase/utils/string';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Inbox, MailOpen, RefreshCw, SquareArrowOutUpRight, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

interface DevMailAddress {
    email: string;
    name?: string;
}

interface DevMailMessage {
    id: string;
    provider: string;
    createdAt: number;
    from: DevMailAddress;
    to: DevMailAddress[];
    cc: DevMailAddress[];
    bcc: DevMailAddress[];
    replyTo?: DevMailAddress;
    subject: string;
    html: string;
    text?: string;
    previewText: string;
}

interface DevMailListResponse {
    messages: DevMailMessage[];
    cursor?: string;
    hasMore: boolean;
}

const NO_MESSAGES: DevMailMessage[] = [];

const addressText = (address: DevMailAddress) => (address.name ? `${address.name} <${address.email}>` : address.email);

/** The addresses a message asks its reader to open, once each: the sign-in link is what someone came for. */
export function linksIn(message: Pick<DevMailMessage, 'html' | 'text'>): string[] {
    const matches = `${message.html} ${message.text ?? ''}`.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
    return [...new Set(matches.map((link) => link.replaceAll('&amp;', '&')))];
}

/** Markup to one line of words. A closing tag is a space: without it a heading runs into the paragraph after it. */
export const plainText = (html: string) => stripHtml(html.replace(/</g, ' <')).replace(/\s+/g, ' ').trim();

/** The trap answers CONFIG_ERROR while it is off. That is a setting, not a failure. */
const isTrapOff = (error: unknown) => isApiError(error) && error.code === 'CONFIG_ERROR';

/** /admin/infrastructure/dev-mail: the mail this app would have sent, held on the machine that wrote it. */
export function AdminDevMailPage() {
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [recipient, setRecipient] = useState('');
    const [asking, setAsking] = useState<'all' | DevMailMessage | null>(null);

    const { data, isLoading, isFetching, error, refetch } = useApiQuery<DevMailListResponse>({
        queryKey: ['admin', 'dev-mail'],
        endpoint: '/api/admin/dev-mail?limit=50',
        // Off is a state of this page, told on the page: no error toast
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });

    const done = {
        onSuccess: () => {
            setAsking(null);
            setSelectedId(null);
        },
        onError: (err: unknown) => {
            setAsking(null);
            toast.error('Not deleted', { description: getErrorMessage(err) });
        },
    };
    const clearMutation = useApiMutation<{ deleted: number }>({
        endpoint: '/api/admin/dev-mail',
        method: 'DELETE',
        invalidateKeys: [['admin', 'dev-mail']],
        mutationOptions: done,
    });
    const deleteMutation = useApiMutation<unknown, string>({
        endpoint: (messageId) => `/api/admin/dev-mail/${encodeURIComponent(messageId)}`,
        method: 'DELETE',
        invalidateKeys: [['admin', 'dev-mail']],
        mutationOptions: done,
    });
    const deleting = clearMutation.isPending || deleteMutation.isPending;

    const messages = data?.messages ?? NO_MESSAGES;
    const recipients = useMemo(
        () => [...new Set(messages.flatMap((message) => message.to.map((to) => to.email.toLowerCase())))].sort(),
        [messages],
    );
    const shown = useMemo(
        () =>
            recipient
                ? messages.filter((message) => message.to.some((to) => to.email.toLowerCase() === recipient))
                : messages,
        [messages, recipient],
    );
    // Wide screens always have a message open; a phone starts at the list
    const selected = shown.find((message) => message.id === selectedId) ?? shown[0] ?? null;
    const picked = selected !== null && selected.id === selectedId;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Dev mail"
                description={
                    isTrapOff(error)
                        ? 'An inbox for the mail this app writes while you build it, so none of it leaves your machine.'
                        : 'The mail this app writes while you build it. Held here, delivered to nobody.'
                }
                actions={
                    isTrapOff(error) ? undefined : (
                        <>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Refresh"
                                loading={isFetching && !isLoading}
                                onClick={() => void refetch()}
                            >
                                <RefreshCw className="draw-line" />
                            </Button>
                            <Button variant="outline" disabled={messages.length === 0} onClick={() => setAsking('all')}>
                                <Trash2 className="draw-line" />
                                Empty the inbox
                            </Button>
                        </>
                    )
                }
            />

            {isTrapOff(error) ? (
                <TrapOff onCheck={() => void refetch()} checking={isFetching} />
            ) : error ? (
                <ApiErrorDisplay what="The inbox" error={error} onRetry={() => refetch()} />
            ) : isLoading ? (
                <SkeletonRows label="Loading the inbox" rows={5} />
            ) : messages.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <Inbox />
                    </EmptyIcon>
                    <EmptyTitle>Nothing has been caught yet</EmptyTitle>
                    <EmptyDescription>
                        Ask for a sign-in link or a password reset, and the message lands here.
                    </EmptyDescription>
                </Empty>
            ) : (
                <div className="grid h-[calc(100vh-18rem)] min-h-[30rem] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border md:grid-cols-[20rem_minmax(0,1fr)]">
                    <div className={cn('flex min-h-0 flex-col bg-background md:border-r', picked && 'max-md:hidden')}>
                        {recipients.length > 1 && (
                            <div className="border-b p-2">
                                <NativeSelect
                                    aria-label="Show mail to"
                                    value={recipient}
                                    onChange={(event) => {
                                        setRecipient(event.target.value);
                                        setSelectedId(null);
                                    }}
                                    wrapperClassName="w-full"
                                >
                                    <NativeSelectOption value="">To anyone</NativeSelectOption>
                                    {recipients.map((address) => (
                                        <NativeSelectOption key={address} value={address}>
                                            {address}
                                        </NativeSelectOption>
                                    ))}
                                </NativeSelect>
                            </div>
                        )}
                        <MessageList messages={shown} current={selected?.id} onPick={setSelectedId} />
                        {data?.hasMore && (
                            <p className="border-t px-4 py-2.5 text-[0.8125rem] text-muted-foreground">
                                The newest {messages.length}. Older ones are still held.
                            </p>
                        )}
                    </div>
                    {selected && (
                        <Message
                            key={selected.id}
                            message={selected}
                            className={cn(!picked && 'max-md:hidden')}
                            onBack={() => setSelectedId(null)}
                            onDelete={() => setAsking(selected)}
                        />
                    )}
                </div>
            )}

            <ConfirmDialog
                open={asking !== null}
                onOpenChange={(next) => !next && setAsking(null)}
                title={asking === 'all' ? 'Empty the inbox?' : 'Delete this message?'}
                description={
                    asking === 'all'
                        ? 'Every message held here is deleted. They were never sent, so nobody else has them.'
                        : `"${asking?.subject ?? ''}" is deleted. It was never sent, so nobody else has it.`
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText={asking === 'all' ? 'Empty it' : 'Delete'}
                onConfirm={() => {
                    if (asking === 'all') clearMutation.mutate({});
                    else if (asking) deleteMutation.mutate(asking.id);
                }}
                confirmProps={{ disabled: deleting }}
                cancelProps={{ disabled: deleting }}
            />
        </div>
    );
}

/** The trap is off, which on a deployed app is as it should be: say so, and how to turn it on where it belongs. */
function TrapOff({ onCheck, checking }: { onCheck: () => void; checking: boolean }) {
    return (
        <SetupSteps
            title="The trap is off, so nothing is caught here"
            description="That is right for a deployed app: its mail goes to the provider you set up. On your own machine, turn it on and every message stops here instead, so nobody gets a test by accident."
            onCheck={onCheck}
            checking={checking}
            note={
                <Link to="/admin/infrastructure/email" className="link-line font-medium text-foreground">
                    See where mail goes now
                </Link>
            }
        >
            <SetupStep title="Turn it on">
                <p className="text-sm leading-relaxed text-muted-foreground">
                    One line in the app's local environment file, next to the other variables.
                </p>
                <span
                    data-brand-scope="terminal"
                    className="flex w-fit max-w-full items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 font-mono text-[0.8125rem] text-foreground"
                >
                    <span className="min-w-0 truncate">
                        DEV_EMAIL_TRAP_ENABLED=<span className="text-primary">true</span>
                    </span>
                    <CopyButton value="DEV_EMAIL_TRAP_ENABLED=true" label="the variable" />
                </span>
            </SetupStep>
            <SetupStep title="Start the Worker again">
                <p className="text-sm leading-relaxed text-muted-foreground">
                    It reads that file once, as it starts. It also needs the{' '}
                    <code className="font-mono text-[0.8125rem]">OBCF_KV</code> binding, which the template has.
                </p>
            </SetupStep>
            <SetupStep title="Ask for a sign-in link">
                <p className="text-sm leading-relaxed text-muted-foreground">
                    The message lands here a moment later, with its link ready to open.
                </p>
            </SetupStep>
        </SetupSteps>
    );
}

function MessageList({
    messages,
    current,
    onPick,
}: {
    messages: DevMailMessage[];
    current?: string;
    onPick: (id: string) => void;
}) {
    const glide = useGlide<HTMLDivElement>();
    return (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div ref={glide} className="relative isolate flex flex-col">
                {/* A phone shows the list or the message, so nothing in the list is open there */}
                <GlideMarker variant="pill" className="max-md:hidden" />
                {messages.map((message) => (
                    <button
                        key={message.id}
                        type="button"
                        aria-current={message.id === current ? 'true' : undefined}
                        data-glide-item=""
                        onClick={() => onPick(message.id)}
                        className="flex w-full min-w-0 flex-col gap-0.5 rounded-md px-3 py-2.5 text-left"
                    >
                        <span className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate text-sm font-medium">
                                {message.to[0]?.name || message.to[0]?.email || 'Nobody'}
                                {message.to.length > 1 && ` and ${message.to.length - 1} more`}
                            </span>
                            <RelativeTime
                                value={message.createdAt}
                                className="shrink-0 text-xs text-muted-foreground"
                            />
                        </span>
                        <span className="truncate text-sm">{message.subject || 'No subject'}</span>
                        <span className="truncate text-[0.8125rem] text-muted-foreground">
                            {plainText(message.previewText)}
                        </span>
                    </button>
                ))}
            </div>
        </div>
    );
}

function Message({
    message,
    className,
    onBack,
    onDelete,
}: {
    message: DevMailMessage;
    className?: string;
    onBack: () => void;
    onDelete: () => void;
}) {
    const links = linksIn(message);
    const sanitizedHtml = sanitizeBlockHtml(message.html);
    const headers = [
        { label: 'From', value: addressText(message.from) },
        { label: 'To', value: message.to.map(addressText).join(', ') },
        { label: 'Cc', value: message.cc.map(addressText).join(', ') },
        { label: 'Bcc', value: message.bcc.map(addressText).join(', ') },
        { label: 'Reply to', value: message.replyTo ? addressText(message.replyTo) : '' },
        { label: 'Written', value: formatDateForUser(message.createdAt, 'datetime') },
        { label: 'Through', value: message.provider },
    ].filter((header) => header.value);

    return (
        <article aria-label={message.subject} className={cn('flex min-h-0 min-w-0 flex-col', className)}>
            <header className="flex shrink-0 flex-col gap-3 px-5 pb-4 pt-4 sm:px-6">
                <Button variant="ghost" size="sm" className="-ml-2 w-fit md:hidden" onClick={onBack}>
                    <ArrowLeft className="draw-line" />
                    Inbox
                </Button>
                <div className="flex items-start justify-between gap-4">
                    <h2 className="min-w-0 text-balance break-words text-xl font-semibold leading-snug tracking-[-0.03em]">
                        {message.subject || 'No subject'}
                    </h2>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete this message"
                        title="Delete"
                        onClick={onDelete}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                </div>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[0.8125rem]">
                    {headers.map((header) => (
                        <div key={header.label} className="contents">
                            <dt className="text-muted-foreground">{header.label}</dt>
                            <dd className="break-words">{header.value}</dd>
                        </div>
                    ))}
                </dl>
                {links.length > 0 && (
                    <ul aria-label="Links in this message" className="flex flex-col gap-1.5">
                        {links.slice(0, 3).map((link) => (
                            <li
                                key={link}
                                data-brand-scope="terminal"
                                className="flex items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 text-foreground"
                            >
                                <a
                                    href={sanitizeUrl(link)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-sm font-mono text-[0.8125rem] transition duration-fast ease-theme hover:text-primary"
                                >
                                    <SquareArrowOutUpRight className="draw-line size-3.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{link}</span>
                                </a>
                                <CopyButton value={link} label="the link" />
                            </li>
                        ))}
                        {links.length > 3 && (
                            <li className="text-[0.8125rem] text-muted-foreground">
                                {links.length - 3} more in the message
                            </li>
                        )}
                    </ul>
                )}
            </header>
            <Tabs defaultValue="preview" className="flex min-h-0 flex-1 flex-col">
                <TabsList className="shrink-0 px-5 sm:px-6">
                    <TabsTrigger value="preview">Preview</TabsTrigger>
                    <TabsTrigger value="text">Text</TabsTrigger>
                    <TabsTrigger value="source">HTML</TabsTrigger>
                </TabsList>
                <div className="min-h-0 flex-1 overflow-auto">
                    <TabsContent value="preview" className="m-0 p-5 sm:p-6">
                        {sanitizedHtml ? (
                            <div
                                className="prose prose-sm max-w-none dark:prose-invert"
                                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                            />
                        ) : (
                            <Empty variant="plain">
                                <EmptyIcon>
                                    <MailOpen />
                                </EmptyIcon>
                                <EmptyTitle>This message has no HTML</EmptyTitle>
                                <EmptyDescription>Its words are under Text.</EmptyDescription>
                            </Empty>
                        )}
                    </TabsContent>
                    <TabsContent value="text" className="m-0 flex flex-col gap-3 p-5 sm:p-6">
                        {!message.text && (
                            <p className="text-sm text-muted-foreground">
                                No text version was written. This is the HTML without its markup.
                            </p>
                        )}
                        <pre className="whitespace-pre-wrap break-words font-mono text-[0.8125rem] leading-relaxed">
                            {message.text || stripHtml(message.html)}
                        </pre>
                    </TabsContent>
                    <TabsContent value="source" className="m-0 p-5 sm:p-6">
                        <CodeBlock code={message.html} language="html" />
                    </TabsContent>
                </div>
            </Tabs>
        </article>
    );
}
