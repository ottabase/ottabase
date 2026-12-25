/**
 * The API keys demo: the whole life of one key on one stage. Make it, see it once, send it with a request and read the
 * answer, then revoke it and watch the same request be refused. The keys are real and belong to whoever is signed in.
 */
import { RelativeTime } from '@/components/RelativeTime';
import { api } from '@/lib/api'; // otta:only mcp
import { isApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
// Types only: the root entry also carries the Worker side.
import type { ApiKeyView, IssuedKey } from '@ottabase/apikeys';
import { useApiMutation, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    Checkbox,
    ConfirmDialog,
    CopyButton,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldError,
    FieldLabel,
    Input,
    Label,
    NativeSelect,
    NativeSelectOption,
    Skeleton,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    cn,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage } from '../Stage';

// Mirrors `allowedScopes` in ottabase/packages/apikeys.ts; the server refuses anything else.
const SCOPES = [
    { name: 'agent:read', does: 'Read your records as you, over /api/mcp' }, // otta:only mcp
    { name: 'read', does: 'A name for you to give a meaning' },
    { name: 'write', does: 'The same' },
    { name: 'events:ingest', does: 'Used in the route below' },
];
const DAY = 86_400_000;
const KEYS_QUERY = ['demo', 'apikeys'];

const CURL_EXAMPLE = `curl -X POST https://your-app.com/api/ingest \\
  -H "Authorization: Bearer ok_live_…" \\
  -d '{"event":"signup"}'`;

/** The route a key with these scopes would open. */
const routeFor = (scopes: string[]) => `import { apiKeys } from '../ottabase/packages/apikeys';

router.post('/api/ingest', async (c) => {
    const auth = await apiKeys.authenticate(c.req, c.env, { scopes: [${scopes.map((scope) => `'${scope}'`).join(', ')}] });
    if (auth instanceof Response) return auth; // 401 or 403
    // auth.subject = { appId, organizationId, userId }: stamp tenancy from it, never from the body.
    return ingest(auth.subject, await c.req.json());
});`;

function stateOf(key: ApiKeyView): { tone: 'green' | 'red' | 'smoke'; label: string } {
    if (key.revokedAt) return { tone: 'smoke', label: 'Revoked' };
    if (key.expiresAt && key.expiresAt <= Date.now()) return { tone: 'red', label: 'Expired' };
    return { tone: 'green', label: 'Active' };
}

const problem = (error: unknown, otherwise: string) => (isApiError(error) ? error.message : otherwise);

export function ApiKeysDemoPage() {
    const { isAuthenticated, isInitialized, isLoading } = useSession();
    const ready = isInitialized && !isLoading;
    const signedIn = ready && isAuthenticated;

    const [name, setName] = useState('My integration');
    const [scopes, setScopes] = useState<string[]>([SCOPES[0].name]);
    const [expiresInDays, setExpiresInDays] = useState('1');
    const [issued, setIssued] = useState<IssuedKey | null>(null);
    const [revoking, setRevoking] = useState<ApiKeyView | null>(null);

    const keys = useApiQuery<{ data: ApiKeyView[] }>({
        queryKey: KEYS_QUERY,
        endpoint: '/api/keys',
        queryOptions: { enabled: signedIn, meta: { errorPresentation: 'local' } },
    });

    const create = useApiMutation<{ data: IssuedKey }, { name: string; scopes: string[]; expiresAt: number | null }>({
        endpoint: '/api/keys',
        invalidateKeys: [KEYS_QUERY],
        mutationOptions: {
            meta: { errorPresentation: 'local' },
            onSuccess: (response) => setIssued(response.data),
        },
    });

    const revoke = useApiMutation<unknown, string>({
        endpoint: (id) => `/api/keys/${id}`,
        method: 'DELETE',
        invalidateKeys: [KEYS_QUERY],
    });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        const days = Number(expiresInDays);
        create.mutate({ name: name.trim(), scopes, expiresAt: days ? Date.now() + days * DAY : null });
    };

    const list = keys.data?.data ?? [];
    // The one on the stage, as the list knows it now
    const current = issued && (list.find((key) => key.id === issued.record.id) ?? issued.record);

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Keys your customers make to call your API from their own code. These are not your provider keys: they belong to the people who use your app." />

            <Stage
                title="Make one, use it, end it"
                description="This key is real and yours. Revoke it and send the same request again."
                bleed
                code={routeFor(scopes)}
                language="typescript"
            >
                {!ready ? (
                    <div className="flex flex-col gap-4 p-6 sm:p-8" aria-busy="true" aria-label="Loading">
                        <Skeleton className="h-10 max-w-sm" />
                        <Skeleton className="h-24 max-w-sm" />
                        <Skeleton className="h-10 w-28" />
                    </div>
                ) : !signedIn ? (
                    <Empty variant="plain" className="py-16">
                        <EmptyIcon>
                            <KeyRound />
                        </EmptyIcon>
                        <EmptyTitle>A key belongs to a person</EmptyTitle>
                        <EmptyDescription>Sign in to make one, use it and revoke it here.</EmptyDescription>
                        <EmptyContent>
                            <Button asChild>
                                <Link to="/login">Sign in</Link>
                            </Button>
                        </EmptyContent>
                    </Empty>
                ) : (
                    <div className="flex flex-col lg:flex-row">
                        <div className="min-w-0 flex-1 p-5 sm:p-7">
                            {issued && current ? (
                                <TheKey
                                    issued={issued.key}
                                    record={current}
                                    onRevoke={() => setRevoking(current)}
                                    revoking={revoke.isPending}
                                    onAnother={() => setIssued(null)}
                                />
                            ) : (
                                <form onSubmit={submit} className="flex flex-col gap-6">
                                    <Field className="gap-1.5">
                                        <FieldLabel htmlFor="key-name">Name</FieldLabel>
                                        <Input
                                            id="key-name"
                                            value={name}
                                            onChange={(event) => setName(event.target.value)}
                                            required
                                        />
                                    </Field>
                                    <fieldset className="flex flex-col gap-3">
                                        <legend className="mb-3 text-sm font-medium">It may</legend>
                                        {SCOPES.map((scope) => (
                                            <div key={scope.name} className="flex items-start gap-2.5">
                                                <Checkbox
                                                    id={`scope-${scope.name}`}
                                                    className="mt-0.5"
                                                    checked={scopes.includes(scope.name)}
                                                    onCheckedChange={(on) =>
                                                        setScopes((prev) =>
                                                            on === true
                                                                ? [...prev, scope.name]
                                                                : prev.filter((held) => held !== scope.name),
                                                        )
                                                    }
                                                />
                                                <Label
                                                    htmlFor={`scope-${scope.name}`}
                                                    className="flex flex-wrap gap-x-2 gap-y-0.5 text-sm font-normal leading-snug"
                                                >
                                                    <span className="font-mono text-[0.8125rem]">{scope.name}</span>
                                                    <span className="text-muted-foreground">{scope.does}</span>
                                                </Label>
                                            </div>
                                        ))}
                                    </fieldset>
                                    <Field className="gap-1.5">
                                        <FieldLabel htmlFor="key-expiry">Stops working</FieldLabel>
                                        <NativeSelect
                                            id="key-expiry"
                                            value={expiresInDays}
                                            onChange={(event) => setExpiresInDays(event.target.value)}
                                            className="w-full"
                                        >
                                            <NativeSelectOption value="1">In 1 day</NativeSelectOption>
                                            <NativeSelectOption value="30">In 30 days</NativeSelectOption>
                                            <NativeSelectOption value="0">Never</NativeSelectOption>
                                        </NativeSelect>
                                    </Field>
                                    <div className="flex flex-col gap-2">
                                        <Button
                                            type="submit"
                                            className="w-fit"
                                            loading={create.isPending}
                                            disabled={!name.trim()}
                                        >
                                            <KeyRound className="draw-line" />
                                            Create key
                                        </Button>
                                        {create.error && (
                                            <FieldError>
                                                {problem(create.error, 'The key was not made. Try again.')}
                                            </FieldError>
                                        )}
                                    </div>
                                </form>
                            )}
                        </div>
                        {/* otta:begin mcp */}
                        <TryKey
                            issued={issued?.key ?? null}
                            prefix={current?.prefix ?? null}
                            revoked={Boolean(current?.revokedAt)}
                            onAnswer={() => void keys.refetch()}
                        />
                        {/* otta:end mcp */}
                    </div>
                )}
            </Stage>

            {signedIn && (
                <section className="flex flex-col gap-4">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">Your keys</h2>
                    {keys.isLoading ? (
                        <Skeleton className="h-24 rounded-xl" aria-label="Loading your keys" />
                    ) : keys.error ? (
                        <p className="text-sm text-destructive-text">
                            {problem(keys.error, 'Your keys did not load. Reload the page to try again.')}
                        </p>
                    ) : list.length === 0 ? (
                        <p className="text-sm text-muted-foreground">None yet. The first one you make appears here.</p>
                    ) : (
                        <div className="overflow-hidden rounded-xl border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Name</TableHead>
                                        <TableHead>It may</TableHead>
                                        <TableHead>Used</TableHead>
                                        <TableHead>Ends</TableHead>
                                        <TableHead>State</TableHead>
                                        <TableHead>
                                            <span className="sr-only">Revoke</span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {list.map((key) => {
                                        const state = stateOf(key);
                                        return (
                                            <TableRow
                                                key={key.id}
                                                className={cn(key.revokedAt && 'text-muted-foreground')}
                                            >
                                                <TableCell>
                                                    <span className="flex flex-col gap-0.5">
                                                        <span className="font-medium">{key.name}</span>
                                                        <span className="font-mono text-[0.8125rem] text-muted-foreground">
                                                            {key.prefix}…
                                                        </span>
                                                    </span>
                                                </TableCell>
                                                <TableCell className="font-mono text-[0.8125rem]">
                                                    {key.scopes.join(', ') || 'nothing'}
                                                </TableCell>
                                                <TableCell>
                                                    <RelativeTime value={key.lastUsedAt} fallback="Not yet" />
                                                </TableCell>
                                                <TableCell>
                                                    {/* A revoked key stopped when it was revoked, whatever it was given */}
                                                    <RelativeTime
                                                        value={key.revokedAt ?? key.expiresAt}
                                                        fallback="Never"
                                                    />
                                                </TableCell>
                                                <TableCell>
                                                    <StatusChip tone={state.tone}>{state.label}</StatusChip>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {!key.revokedAt && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            aria-label={`Revoke ${key.name}`}
                                                            loading={revoke.isPending && revoke.variables === key.id}
                                                            disabled={revoke.isPending}
                                                            onClick={() => setRevoking(key)}
                                                        >
                                                            Revoke
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </section>
            )}

            <section className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h2 className="text-xl font-semibold tracking-[-0.03em]">Ask for one on your own route</h2>
                    <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                        A key comes in as <code className="font-mono text-[0.8125rem]">Authorization: Bearer</code> or{' '}
                        <code className="font-mono text-[0.8125rem]">X-Api-Key</code>. One that is missing, revoked or
                        expired gets a 401; one without the scope gets a 403.
                    </p>
                </div>
                <CodeBlock code={routeFor(['events:ingest'])} language="typescript" />
                <CodeBlock code={CURL_EXAMPLE} language="bash" />
            </section>

            <Facts
                items={[
                    {
                        title: 'Seen once',
                        text: 'Only a hash of it is stored. Nobody can read it back, you included.',
                    },
                    {
                        title: 'Easy to catch',
                        text: 'Every key starts with ok_live_, so a secret scanner knows one when it leaks.',
                    },
                    {
                        title: 'Your own words',
                        text: 'You decide what the scopes are called and which route asks for which.',
                    },
                    {
                        title: 'One person or a whole organization',
                        text: 'A key belongs to whoever made it, or to an organization when a manager makes it there.',
                    },
                    {
                        title: 'A limit of its own',
                        text: 'Each key is counted by itself, so one busy script cannot slow the others.',
                    },
                    {
                        title: 'You see when it was used',
                        text: 'The last use is written down, once a minute at most, so an unused key is easy to spot.',
                    },
                ]}
            />

            <ConfirmDialog
                open={revoking !== null}
                onOpenChange={(open) => !open && setRevoking(null)}
                tone="destructive"
                title={`Revoke ${revoking?.name ?? 'this key'}?`}
                description="Whatever uses it stops at once, and it cannot be turned on again."
                confirmLabel="Revoke key"
                onConfirm={() => {
                    if (revoking) revoke.mutate(revoking.id);
                    setRevoking(null);
                }}
            />
        </div>
    );
}

/** The key that was just made: shown here and never again. */
function TheKey({
    issued,
    record,
    onRevoke,
    revoking,
    onAnother,
}: {
    issued: string;
    record: ApiKeyView;
    onRevoke: () => void;
    revoking: boolean;
    onAnother: () => void;
}) {
    const state = stateOf(record);
    return (
        <div className="flex h-full flex-col gap-6">
            <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-semibold tracking-[-0.02em]">{record.name}</h3>
                    <StatusChip tone={state.tone}>{state.label}</StatusChip>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                    {record.revokedAt
                        ? 'It opens nothing now, and cannot be turned on again.'
                        : 'Copy it now. This is the only time it is shown.'}
                </p>
            </div>
            <div
                className={cn(
                    'flex items-center gap-1 rounded-lg border bg-card pl-3',
                    record.revokedAt && 'opacity-60',
                )}
            >
                <code
                    className={cn(
                        'min-w-0 flex-1 break-all py-2.5 font-mono text-[0.8125rem] leading-relaxed',
                        record.revokedAt && 'line-through',
                    )}
                >
                    {issued}
                </code>
                {!record.revokedAt && <CopyButton value={issued} label="API key" className="size-9 shrink-0" />}
            </div>
            <div className="flex flex-wrap gap-2">
                {record.revokedAt ? (
                    <Button onClick={onAnother}>Make another</Button>
                ) : (
                    <>
                        <Button variant="outline" loading={revoking} onClick={onRevoke}>
                            Revoke it
                        </Button>
                        <Button variant="ghost" onClick={onAnother}>
                            Make another
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
}

// otta:begin mcp
interface Answer {
    id: number;
    status: number | null;
    text: string;
    ms: number;
}

const REFUSALS: Record<string, string> = {
    MISSING: 'No key came with it.',
    REVOKED: 'The key was revoked.',
    EXPIRED: 'The key has expired.',
};

/** The key at work: one request to the app's agent endpoint, and what comes back. */
function TryKey({
    issued,
    prefix,
    revoked,
    onAnswer,
}: {
    issued: string | null;
    prefix: string | null;
    revoked: boolean;
    /** An answer came: the list may know a newer last use. */
    onAnswer: () => void;
}) {
    const [answers, setAnswers] = useState<Answer[]>([]);
    const [sending, setSending] = useState(false);

    const send = async () => {
        const started = performance.now();
        setSending(true);
        let status: number | null = 200;
        let text = 'Let in.';
        try {
            const body = await api<string>('/api/mcp', {
                method: 'POST',
                body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
                headers: {
                    Accept: 'application/json, text/event-stream',
                    ...(issued ? { Authorization: `Bearer ${issued}` } : {}),
                },
                responseType: 'text',
            });
            const tools = body.match(/"inputSchema"/g)?.length ?? 0;
            if (tools) text = `Let in. It can use ${tools} ${tools === 1 ? 'tool' : 'tools'}.`;
        } catch (error) {
            status = isApiError(error) ? error.status : null;
            const reason = isApiError(error) ? String(error.metadata?.reason ?? '') : '';
            text =
                status === 403
                    ? 'The key is good, but it lacks agent:read.'
                    : (REFUSALS[reason] ?? problem(error, 'No answer came back.'));
        }
        const ms = Math.round(performance.now() - started);
        setAnswers((prev) => [{ id: (prev[0]?.id ?? 0) + 1, status, text, ms }, ...prev].slice(0, 5));
        setSending(false);
        onAnswer();
    };

    return (
        <div
            data-brand-scope="terminal"
            className="flex min-w-0 flex-[1.2] flex-col border-t bg-background font-mono text-[0.8125rem] leading-relaxed text-foreground lg:border-l lg:border-t-0"
        >
            <div className="flex flex-col p-5 sm:p-7">
                <span>POST /api/mcp</span>
                <span className="break-words text-muted-foreground">
                    Authorization:{' '}
                    {prefix ? (
                        <span className="text-foreground">Bearer {prefix}…</span>
                    ) : (
                        <span>none yet, make a key first</span>
                    )}
                </span>
                <span className="mt-3 break-all">{'{ "method": "tools/list" }'}</span>
                <Button
                    size="sm"
                    // The next step only while there is a key that works
                    variant={issued && !revoked ? 'default' : 'outline'}
                    className="mt-5 w-fit font-sans"
                    loading={sending}
                    onClick={() => void send()}
                >
                    {issued ? 'Send it with the key' : 'Send it without a key'}
                </Button>
            </div>
            <ol
                aria-label="Answers"
                aria-live="polite"
                className="flex min-h-40 flex-1 flex-col border-t px-5 py-4 sm:px-7"
            >
                {answers.length === 0 ? (
                    <li className="text-muted-foreground">The answers appear here.</li>
                ) : (
                    answers.map((answer, index) => (
                        <li key={answer.id} className={cn('flex gap-4 py-1', index > 0 && 'text-muted-foreground')}>
                            <span
                                className={cn(
                                    'w-8 shrink-0 font-semibold tabular-nums',
                                    answer.status === 200 ? 'text-success-text' : 'text-destructive-text',
                                )}
                            >
                                {answer.status ?? 'None'}
                            </span>
                            <span className="min-w-0 flex-1">{answer.text}</span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">{answer.ms} ms</span>
                        </li>
                    ))
                )}
            </ol>
        </div>
    );
}
// otta:end mcp
