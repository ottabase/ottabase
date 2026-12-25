/**
 * /admin/infrastructure/email, platform admins only, over /api/email/{providers,test}: which way each kind of mail
 * leaves the app, and a test that goes the same way. Templates are written and previewed in the email demo.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { api, getErrorMessage } from '@/lib/api';
import { useSession } from '@/lib/auth';
import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    cn,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
    Input,
    NativeSelect,
    NativeSelectOption,
    PageHeader,
    PageSection,
    Skeleton,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
    Verdict,
} from '@ottabase/ui';
import { listEmailTemplates } from '@ottabase/email';
import { EMAIL_PROVIDERS, type EmailProvider, type EmailStream } from '@ottabase/email/streams';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Check, Send, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** What GET /api/email/providers answers. Labels and requirements are `EMAIL_PROVIDERS`. */
interface EmailSetup {
    providers?: Partial<Record<EmailProvider, { available: boolean }>>;
    streams?: Partial<Record<EmailStream, { provider: EmailProvider | null; error: string | null }>>;
}

const PROVIDER_KEYS = Object.keys(EMAIL_PROVIDERS) as EmailProvider[];

const PROVIDER_NOTE: Record<EmailProvider, string> = {
    'dev-trap': 'A local inbox. Nothing is delivered, and it wins over every other provider while it is on.',
    cloudflare: 'Through the Worker itself, with no API key.',
    ses: 'Over HTTP, so it runs in a Worker.',
    resend: 'Over HTTP, so it runs in a Worker.',
    nodemailer: 'Over TCP, so it needs a Node.js host. A Worker cannot use it.',
};

const STREAMS: Array<{ id: EmailStream; label: string; what: string }> = [
    {
        id: 'transactional',
        label: 'Transactional',
        what: 'To one person, about something they did: sign-in links, resets, invites, receipts.',
    },
    {
        id: 'bulk',
        label: 'Bulk',
        what: 'To many people, or on a schedule: campaigns, newsletters, sequences, status posts.',
    },
];

/** Whether mail gets out, in a sentence. */
export function mailVerdict(streams: EmailSetup['streams']): string {
    const one = streams?.transactional?.provider ?? null;
    const many = streams?.bulk?.provider ?? null;
    if (!one && !many) return 'No mail can leave yet';
    if (!many) return 'Sign-in mail leaves, bulk mail has no way out';
    if (!one) return 'Bulk mail leaves, sign-in mail has no way out';
    if (one === 'dev-trap') return 'Every message is held in Dev mail';
    if (one === many) return `All mail leaves through ${EMAIL_PROVIDERS[one].label}`;
    return `Mail leaves through ${EMAIL_PROVIDERS[one].label} and ${EMAIL_PROVIDERS[many].label}`;
}

/** Sign-in links with no way out stop people at the door; bulk mail can wait. */
export function mailTone(streams: EmailSetup['streams']): 'plain' | 'warn' | 'bad' {
    if (!streams?.transactional?.provider) return 'bad';
    return streams.bulk?.provider ? 'plain' : 'warn';
}

/** Addresses separated by spaces, commas, semicolons or new lines, as they come out of a paste. */
export const addressesIn = (text: string) =>
    text
        .split(/[\s,;]+/)
        .map((address) => address.trim())
        .filter(Boolean);

type SendProvider = EmailProvider | 'auto';
type SendResult = { email: string; ok: boolean; provider?: string; error?: string };
type Sending =
    | { state: 'idle' }
    | { state: 'sending' }
    | { state: 'done'; results: SendResult[] }
    | { state: 'error'; message: string };

export function AdminEmailPage() {
    const { data, isPending, error, refetch } = useQuery({
        queryKey: ['admin', 'email', 'providers'],
        queryFn: () => api<EmailSetup>('/api/email/providers'),
        meta: { errorPresentation: 'inline' },
    });
    const streams = data?.streams;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Email"
                description="Which way each kind of mail leaves the app, and a test that goes the same way."
            />

            {error ? (
                <ApiErrorDisplay what="The mail setup" error={error} onRetry={() => refetch()} />
            ) : (
                <Verdict
                    aria-label="Where mail goes"
                    loading={isPending}
                    tone={mailTone(streams)}
                    title={mailVerdict(streams)}
                    actions={
                        streams?.transactional?.provider === 'dev-trap' && (
                            <Button variant="outline" asChild>
                                <Link to="/admin/infrastructure/dev-mail">Open Dev mail</Link>
                            </Button>
                        )
                    }
                >
                    <ul className="flex flex-col gap-6">
                        {STREAMS.map(({ id, label, what }) => {
                            const pick = streams?.[id];
                            return (
                                <li key={id} className="flex flex-col gap-1.5">
                                    <Way from={label} provider={pick?.provider ?? null} loading={isPending} />
                                    <p className="max-w-[68ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                                        {what}
                                    </p>
                                    {pick?.error && (
                                        <p className="max-w-[68ch] text-pretty text-sm leading-relaxed">{pick.error}</p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </Verdict>
            )}

            <TestSend streams={streams} loading={isPending} />

            <PageSection
                split
                title="Providers"
                description="Set one up with a binding or a secret. With several, EMAIL_PROVIDER and EMAIL_BULK_PROVIDER name the one to use."
            >
                <ul className="@container flex flex-col divide-y rounded-xl border">
                    {[...PROVIDER_KEYS]
                        // What is set up first, otherwise in the order the app tries them
                        .sort(
                            (a, b) =>
                                Number(data?.providers?.[b]?.available ?? false) -
                                Number(data?.providers?.[a]?.available ?? false),
                        )
                        .map((key) => {
                            const info = EMAIL_PROVIDERS[key];
                            const available = data?.providers?.[key]?.available;
                            return (
                                <li
                                    key={key}
                                    className="flex items-start justify-between gap-x-6 gap-y-1 px-4 py-3.5 @max-[20rem]:flex-col"
                                >
                                    <div className="flex min-w-0 flex-col gap-0.5 text-sm leading-relaxed">
                                        <h3 className="font-medium">{info.label}</h3>
                                        <p className="text-pretty text-muted-foreground">
                                            {PROVIDER_NOTE[key]}{' '}
                                            {info.streams.length === 1 && 'It cannot carry bulk mail.'}
                                        </p>
                                        {!available && (
                                            <p className="text-pretty text-muted-foreground">Needs {info.requires}.</p>
                                        )}
                                    </div>
                                    {data && (
                                        <span
                                            className={cn(
                                                'mt-px flex shrink-0 items-center gap-1.5 text-sm',
                                                !available && 'text-muted-foreground',
                                            )}
                                        >
                                            {available && <Check className="size-4 text-primary" aria-hidden="true" />}
                                            {available ? 'Set up' : 'Not set up'}
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                </ul>
            </PageSection>
        </div>
    );
}

/**
 * One way out, drawn: a line from the kind of mail to the provider that carries it. With nothing to carry it the line
 * has a gap, and while a test is on its way a dot runs along it.
 */
function Way({
    from,
    provider,
    to,
    loading,
    unknown,
    running,
}: {
    from: string;
    provider: EmailProvider | null;
    to?: string;
    loading?: boolean;
    unknown?: boolean;
    running?: boolean;
}) {
    const open = provider !== null;
    return (
        <div className="@container">
            {/* In a column too narrow for the line, the stops stand under each other without it */}
            <div className="flex min-h-8 items-center gap-3 text-[0.9375rem] sm:gap-4 @max-[20rem]:flex-col @max-[20rem]:items-start @max-[20rem]:gap-1">
                <span className="w-28 shrink-0 font-medium max-sm:w-24">{from}</span>
                <Line whole={open} running={running} />
                <span
                    className={cn(
                        'shrink-0 font-medium',
                        !open && !loading && (unknown ? 'text-muted-foreground' : 'text-destructive-text'),
                    )}
                >
                    {loading ? (
                        <Skeleton className="h-5 w-24" />
                    ) : provider ? (
                        EMAIL_PROVIDERS[provider].label
                    ) : unknown ? (
                        'Not known'
                    ) : (
                        'No provider'
                    )}
                </span>
                {to && (
                    <>
                        <Line whole={open} running={running} />
                        <span className="min-w-0 max-w-[40%] truncate font-medium @max-[20rem]:max-w-full">{to}</span>
                    </>
                )}
            </div>
        </div>
    );
}

function Line({ whole, running }: { whole: boolean; running?: boolean }) {
    const dot = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!running || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const run = dot.current?.animate?.([{ left: '0%' }, { left: '100%' }], {
            duration: 900,
            iterations: Infinity,
            easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
        });
        return () => run?.cancel();
    }, [running]);
    const half = 'absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full transition-all duration-slow ease-theme';
    return (
        <span aria-hidden="true" className="relative h-4 min-w-6 flex-1 @max-[20rem]:hidden">
            <span className={cn(half, 'left-0', whole ? 'w-1/2 bg-foreground' : 'w-[42%] bg-input')} />
            <span className={cn(half, 'right-0', whole ? 'w-1/2 bg-foreground' : 'w-[42%] bg-input')} />
            <span
                ref={dot}
                className={cn(
                    'absolute left-0 top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary transition-opacity duration-fast ease-theme',
                    running ? 'opacity-100' : 'opacity-0',
                )}
            />
        </span>
    );
}

function TestSend({ streams, loading }: { streams: EmailSetup['streams']; loading: boolean }) {
    const { user } = useSession();
    const [templates] = useState(() => listEmailTemplates());
    // The first test goes to the person who presses the button
    const [recipients, setRecipients] = useState(user?.email ?? '');
    const [template, setTemplate] = useState(templates[0] || 'default');
    const [subject, setSubject] = useState('Ottabase test email');
    const [provider, setProvider] = useState<SendProvider>('auto');
    const [stream, setStream] = useState<EmailStream>('transactional');
    const [sending, setSending] = useState<Sending>({ state: 'idle' });

    const list = addressesIn(recipients);
    const chosen = provider === 'auto' ? (streams?.[stream]?.provider ?? null) : provider;
    const refused = chosen !== null && !EMAIL_PROVIDERS[chosen].streams.includes(stream);

    const send = async () => {
        if (list.length === 0) {
            setSending({ state: 'error', message: 'Add at least one address to send it to.' });
            return;
        }
        setSending({ state: 'sending' });
        try {
            const { results } = await api<{ results: SendResult[] }>('/api/email/test', {
                method: 'POST',
                body: { recipients: list, template, subject, provider, stream },
            });
            setSending({ state: 'done', results: results ?? [] });
        } catch (err) {
            setSending({ state: 'error', message: getErrorMessage(err) });
        }
    };
    const noAddress = sending.state === 'error' && list.length === 0;

    return (
        <PageSection
            split
            title="Send a test"
            description="It goes the way real mail of that kind goes. A provider that may not carry it is refused, never swapped for another."
        >
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                }}
            >
                <FieldGroup>
                    <Field>
                        <FieldTitle>Kind of mail</FieldTitle>
                        <ToggleGroup
                            type="single"
                            value={stream}
                            onValueChange={(value) => value && setStream(value as EmailStream)}
                            aria-label="Kind of mail"
                        >
                            {STREAMS.map((entry) => (
                                <ToggleGroupItem key={entry.id} value={entry.id}>
                                    {entry.label}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </Field>
                    <Field data-invalid={noAddress ? true : undefined}>
                        <FieldLabel htmlFor="recipients">Recipients</FieldLabel>
                        <Textarea
                            id="recipients"
                            rows={2}
                            value={recipients}
                            aria-invalid={noAddress ? true : undefined}
                            placeholder="ana@example.com, kofi@example.com"
                            onChange={(event) => setRecipients(event.target.value)}
                        />
                        {noAddress ? (
                            <FieldError>{sending.message}</FieldError>
                        ) : (
                            <FieldDescription>Separate several with a comma or a new line.</FieldDescription>
                        )}
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="subject">Subject</FieldLabel>
                        <Input id="subject" value={subject} onChange={(event) => setSubject(event.target.value)} />
                    </Field>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <FieldLabel htmlFor="provider">Provider</FieldLabel>
                            <NativeSelect
                                id="provider"
                                wrapperClassName="w-full"
                                value={provider}
                                onChange={(event) => setProvider(event.target.value as SendProvider)}
                            >
                                <NativeSelectOption value="auto">The one real mail uses</NativeSelectOption>
                                {PROVIDER_KEYS.map((key) => (
                                    <NativeSelectOption key={key} value={key}>
                                        {EMAIL_PROVIDERS[key].label}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="template">Template</FieldLabel>
                            <NativeSelect
                                id="template"
                                wrapperClassName="w-full"
                                value={template}
                                onChange={(event) => setTemplate(event.target.value)}
                            >
                                {templates.map((name) => (
                                    <NativeSelectOption key={name} value={name}>
                                        {name}
                                    </NativeSelectOption>
                                ))}
                            </NativeSelect>
                        </Field>
                    </div>

                    <div className="flex flex-col gap-4 border-t pt-5">
                        <Way
                            from={STREAMS.find((entry) => entry.id === stream)?.label ?? ''}
                            provider={refused ? null : chosen}
                            loading={provider === 'auto' && loading}
                            // The setup could not be read: which provider it is stays open, and the test still tells
                            unknown={provider === 'auto' && !loading && !streams}
                            to={list.length === 0 ? 'Nobody' : list.length === 1 ? list[0] : `${list.length} people`}
                            running={sending.state === 'sending'}
                        />
                        {refused && chosen && (
                            <p className="text-sm text-destructive-text">
                                {EMAIL_PROVIDERS[chosen].label} carries transactional mail only, so this will be
                                refused.
                            </p>
                        )}
                        <Button type="submit" className="self-start" loading={sending.state === 'sending'}>
                            <Send className="draw-line" />
                            Send test email
                        </Button>
                    </div>

                    <div aria-live="polite" className="empty:hidden">
                        {sending.state === 'error' && !noAddress && (
                            <Alert variant="destructive">
                                <TriangleAlert />
                                <AlertTitle>The test was not sent</AlertTitle>
                                <AlertDescription>{sending.message}</AlertDescription>
                            </Alert>
                        )}
                        {sending.state === 'done' && (
                            <ul className="flex flex-col divide-y rounded-xl border text-sm">
                                {sending.results.map((result) => (
                                    <li key={result.email} className="flex items-start gap-3 px-4 py-3">
                                        <span
                                            className={cn(
                                                'draw-in flex h-[22px] items-center',
                                                result.ok ? 'text-success' : 'text-destructive',
                                            )}
                                        >
                                            {result.ok ? <Check className="size-4" /> : <X className="size-4" />}
                                        </span>
                                        <span className="flex min-w-0 flex-1 flex-col leading-relaxed">
                                            <span className="break-all font-medium">{result.email}</span>
                                            <span className="break-words text-muted-foreground">
                                                {result.ok
                                                    ? result.provider === 'dev-trap'
                                                        ? 'Held in Dev mail'
                                                        : 'Handed to the provider'
                                                    : (result.error ?? 'Not sent')}
                                                {result.ok && result.provider && result.provider !== 'dev-trap'
                                                    ? `, ${EMAIL_PROVIDERS[result.provider as EmailProvider]?.label ?? result.provider}`
                                                    : ''}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </FieldGroup>
            </form>
        </PageSection>
    );
}
