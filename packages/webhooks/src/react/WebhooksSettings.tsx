'use client';

// ============================================================
// @ottabase/webhooks/react: the drop-in settings surface
// ============================================================
// TAILWIND SETUP CHECKLIST (this fails with NO ERROR): a consuming app's stylesheet must
// scan this package with `@source`, or these components render structurally correct and
// completely unstyled. otta-web's globals.css scans every package.
//
// The endpoints, each with its last deliveries as marks on a line; the log; and the few
// lines a receiver needs to check a signature. A test is told where it was pressed: the
// server does not write tests to the log, and neither does this panel claim it.
// ============================================================

import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    Checkbox,
    cn,
    ConfirmDialog,
    CopyButton,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldTitle,
    Input,
    LoadFailed,
    NativeSelect,
    NativeSelectOption,
    PageSection,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    StatusChip,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { formatDateForUser, relativeTime } from '@ottabase/utils/timezone';
import { Check, KeyRound, Plus, Send, Trash2, Webhook, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { WebhookDeliveryView } from '../ottaorm-models/WebhookDelivery';
import type { WebhookEndpointView } from '../ottaorm-models/WebhookEndpoint';
import { useWebhookDeliveries, useWebhookEndpoints } from './hooks';
import { answered, endpointHealth, listensTo } from './words';

const VERIFY = `import { verifySignatureHeader } from '@ottabase/webhooks';

const body = await request.text();
const valid = await verifySignatureHeader(secret, body, request.headers.get('X-Ottabase-Signature'));
if (!valid) return new Response('bad signature', { status: 401 });`;

/** How many of an endpoint's last deliveries its line shows. */
const MARKS = 24;

export interface WebhooksSettingsProps {
    /** Event names offered in the create form. Defaults to the server's catalog. */
    events?: string[];
}

/** Endpoint management and the delivery log. */
export function WebhooksSettings({ events }: WebhooksSettingsProps) {
    const { data, isLoading, isFetching, error, refetch, create, update, remove, test, catalog } =
        useWebhookEndpoints();
    const deliveries = useWebhookDeliveries();
    const [adding, setAdding] = useState(false);
    const [secret, setSecret] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<WebhookEndpointView | null>(null);
    const [only, setOnly] = useState('');

    const endpoints = data ?? [];
    const options = (events ?? catalog.data ?? []).filter((event) => event !== '*');
    const addButton = (
        <Button onClick={() => setAdding(true)}>
            <Plus className="draw-line" />
            New endpoint
        </Button>
    );

    return (
        <div className="flex flex-col gap-8">
            {secret && (
                <Alert>
                    <KeyRound />
                    <AlertTitle>Copy the signing secret now. It is not shown again.</AlertTitle>
                    <AlertDescription className="flex flex-col items-start gap-3">
                        If you lose it, delete the endpoint and add it again to get a new one.
                        <span
                            data-brand-scope="terminal"
                            className="flex max-w-full items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 font-mono text-[0.8125rem] text-foreground"
                        >
                            <span className="min-w-0 break-all">{secret}</span>
                            <CopyButton value={secret} label="the signing secret" />
                        </span>
                        <Button size="sm" variant="outline" onClick={() => setSecret(null)}>
                            I have stored it
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            <section aria-label="Endpoints" className="flex flex-col gap-4">
                {(endpoints.length > 0 || isLoading) && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-lg font-semibold tracking-[-0.025em]">Endpoints</h2>
                        {addButton}
                    </div>
                )}
                {error ? (
                    <LoadFailed
                        what="The endpoints"
                        reason={error.message}
                        onRetry={() => void refetch()}
                        retrying={isFetching}
                    />
                ) : isLoading ? (
                    <SkeletonRows label="Loading the endpoints" rows={2} />
                ) : endpoints.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <Webhook />
                        </EmptyIcon>
                        <EmptyTitle>Nobody is listening yet</EmptyTitle>
                        <EmptyDescription>
                            Give the app an address of yours, and it sends a signed message there when something
                            happens.
                        </EmptyDescription>
                        <EmptyContent>{addButton}</EmptyContent>
                    </Empty>
                ) : (
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {endpoints.map((endpoint) => (
                            <EndpointRow
                                key={endpoint.id}
                                endpoint={endpoint}
                                deliveries={(deliveries.data ?? []).filter((row) => row.endpointId === endpoint.id)}
                                busy={remove.isPending || update.isPending}
                                onTest={async () => {
                                    const outcome = await test.mutateAsync({ id: endpoint.id });
                                    return outcome.data;
                                }}
                                onToggle={(enabled) => update.mutate({ id: endpoint.id, enabled })}
                                onDelete={() => {
                                    remove.reset();
                                    setDeleting(endpoint);
                                }}
                            />
                        ))}
                    </ul>
                )}
                {(remove.error ?? update.error) && (
                    <p role="alert" className="text-sm text-destructive-text">
                        {remove.error ? 'The endpoint was not deleted.' : 'The endpoint is as it was.'}{' '}
                        {(remove.error ?? update.error)?.message}
                    </p>
                )}
            </section>

            <PageSection
                title="Deliveries"
                description="What was sent when something happened, newest first. Tests are not listed."
                actions={
                    endpoints.length > 1 ? (
                        <NativeSelect
                            aria-label="Sent to"
                            value={only}
                            onChange={(event) => setOnly(event.target.value)}
                            wrapperClassName="max-w-[18rem]"
                        >
                            <NativeSelectOption value="">Sent to anyone</NativeSelectOption>
                            {endpoints.map((endpoint) => (
                                <NativeSelectOption key={endpoint.id} value={endpoint.id}>
                                    {endpoint.description || endpoint.url}
                                </NativeSelectOption>
                            ))}
                        </NativeSelect>
                    ) : undefined
                }
            >
                <DeliveryLog endpoints={endpoints} endpointId={only || undefined} />
            </PageSection>

            <PageSection
                split
                title="Check the signature"
                description="Anyone can post to a public address. The signature proves a message came from this app."
            >
                <div
                    data-brand-scope="terminal"
                    className="overflow-hidden rounded-xl border bg-background text-foreground"
                >
                    <div className="flex items-center justify-between border-b py-1 pl-4 pr-1.5">
                        <span className="font-mono text-xs text-muted-foreground">Your receiver</span>
                        <CopyButton value={VERIFY} label="the code" />
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-[0.8125rem] leading-relaxed">{VERIFY}</pre>
                </div>
            </PageSection>

            <Sheet open={adding} onOpenChange={setAdding}>
                <SheetContent>
                    <EndpointForm
                        options={options}
                        onCancel={() => setAdding(false)}
                        onCreate={async (input) => {
                            const created = await create.mutateAsync(input);
                            // Shown once, and on the page rather than in the sheet: closing must not lose it
                            setSecret(created.data.secret ?? null);
                            setAdding(false);
                        }}
                    />
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Delete this endpoint?"
                description={
                    <>
                        <strong className="break-all">{deleting?.url}</strong> stops receiving events, and its signing
                        secret is gone for good. Adding the URL again gives it a new secret. To stop it for a while,
                        pause it instead.
                    </>
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete the endpoint"
                onConfirm={() => {
                    if (deleting) remove.mutate({ id: deleting.id });
                    setDeleting(null);
                }}
            />
        </div>
    );
}

type Tested = { ok: boolean; text: string };

function EndpointRow({
    endpoint,
    deliveries,
    busy,
    onTest,
    onToggle,
    onDelete,
}: {
    endpoint: WebhookEndpointView;
    deliveries: WebhookDeliveryView[];
    busy: boolean;
    onTest: () => Promise<{ ok: boolean; statusCode: number | null }>;
    onToggle: (enabled: boolean) => void;
    onDelete: () => void;
}) {
    const [testing, setTesting] = useState(false);
    const [tested, setTested] = useState<Tested | null>(null);
    const health = endpointHealth(endpoint);
    const only = listensTo(endpoint.events);
    const name = endpoint.description || endpoint.url;

    const runTest = async () => {
        setTesting(true);
        setTested(null);
        try {
            const { ok, statusCode } = await onTest();
            setTested({
                ok,
                text:
                    statusCode === null
                        ? 'The test got no answer. Check the address and try again.'
                        : ok
                          ? `The test was answered with ${statusCode}.`
                          : `The test was refused with ${statusCode}. Check what your receiver expects.`,
            });
        } catch (cause) {
            setTested({ ok: false, text: cause instanceof Error ? cause.message : 'The test could not be sent.' });
        } finally {
            setTesting(false);
        }
    };

    return (
        <li className="flex flex-col gap-4 px-5 py-5">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1.5">
                    {endpoint.description && <h3 className="text-[0.9375rem] font-medium">{endpoint.description}</h3>}
                    <span className="flex min-w-0 items-center gap-1 font-mono text-[0.8125rem] text-muted-foreground">
                        <span className="min-w-0 truncate" title={endpoint.url}>
                            {endpoint.url}
                        </span>
                        <CopyButton value={endpoint.url} label="the address" className="-my-2" />
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                        {only ? (
                            <>
                                Gets
                                {only.map((event) => (
                                    <Tag key={event} mono>
                                        {event}
                                    </Tag>
                                ))}
                            </>
                        ) : (
                            'Gets every event'
                        )}
                    </span>
                </div>
                <div className="flex shrink-0 items-center gap-1 max-sm:w-full">
                    <Button
                        size="sm"
                        variant="outline"
                        loading={testing}
                        disabled={busy}
                        onClick={() => void runTest()}
                        aria-label={`Send a test to ${name}`}
                    >
                        <Send className="draw-line" />
                        Send a test
                    </Button>
                    <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={onDelete}
                        aria-label={`Delete ${name}`}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                    <Switch
                        className="ml-2 max-sm:ml-auto"
                        checked={endpoint.enabled}
                        disabled={busy}
                        onCheckedChange={onToggle}
                        aria-label={`Send events to ${name}`}
                    />
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <DeliveryLine deliveries={deliveries} />
                <p
                    aria-live="polite"
                    className={cn(
                        'flex items-center gap-1.5 text-[0.8125rem]',
                        (tested ? !tested.ok : health.tone === 'red')
                            ? 'text-destructive-text'
                            : 'text-muted-foreground',
                    )}
                >
                    {tested ? (
                        <>
                            <span className="draw-in shrink-0">
                                {tested.ok ? <Check className="size-3.5 text-success" /> : <X className="size-3.5" />}
                            </span>
                            {tested.text}
                        </>
                    ) : (
                        health.label
                    )}
                </p>
            </div>
        </li>
    );
}

/** An endpoint's last deliveries, oldest first: a tall mark was answered well, a red one was not. The log says it in words. */
function DeliveryLine({ deliveries }: { deliveries: WebhookDeliveryView[] }) {
    if (deliveries.length === 0) return null;
    const marks = deliveries.slice(0, MARKS).reverse();
    return (
        <span
            role="img"
            aria-label={`${marks.filter((mark) => mark.status === 'success').length} of the last ${marks.length} deliveries arrived`}
            className="flex h-6 items-center"
        >
            {marks.map((mark) => (
                <span
                    key={mark.id}
                    title={`${mark.event}, ${answered(mark).toLowerCase()}, ${relativeTime(mark.createdAt)}`}
                    className="group/mark flex h-6 w-[7px] items-center justify-center"
                >
                    <span
                        className={cn(
                            'w-[3px] rounded-full transition-[height] duration-fast ease-theme group-hover/mark:h-6',
                            mark.status === 'success' ? 'h-4 bg-foreground' : 'h-4 bg-destructive',
                        )}
                    />
                </span>
            ))}
        </span>
    );
}

function DeliveryLog({ endpoints, endpointId }: { endpoints: WebhookEndpointView[]; endpointId?: string }) {
    const { data, isLoading, isFetching, error, refetch } = useWebhookDeliveries(endpointId);
    if (error) {
        return (
            <LoadFailed
                what="The deliveries"
                reason={error.message}
                onRetry={() => void refetch()}
                retrying={isFetching}
            />
        );
    }
    if (isLoading) return <SkeletonRows label="Loading the deliveries" rows={6} lines={1} />;
    if (!data || data.length === 0) {
        return (
            <Empty>
                <EmptyIcon>
                    <Send />
                </EmptyIcon>
                <EmptyTitle>Nothing has been sent yet</EmptyTitle>
                <EmptyDescription>
                    The first event your endpoints listen for shows up here, with the answer it got.
                </EmptyDescription>
            </Empty>
        );
    }
    const nameOf = (id: string) => {
        const endpoint = endpoints.find((candidate) => candidate.id === id);
        return endpoint ? endpoint.description || endpoint.url : 'A deleted endpoint';
    };
    return (
        <div className="overflow-hidden rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Event</TableHead>
                        <TableHead className="max-lg:hidden">Sent to</TableHead>
                        <TableHead>Answer</TableHead>
                        <TableHead className="text-right max-xl:hidden">Took</TableHead>
                        <TableHead className="text-right max-lg:hidden">When</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {data.map((delivery) => (
                        <TableRow key={delivery.id}>
                            <TableCell className="font-mono text-[0.8125rem] font-medium">
                                {delivery.event}
                                {/* A phone has no room for the last column, so the time goes under the name */}
                                <span className="block font-sans font-normal text-muted-foreground lg:hidden">
                                    {relativeTime(delivery.createdAt)}
                                </span>
                            </TableCell>
                            <TableCell className="max-w-[16rem] truncate text-muted-foreground max-lg:hidden">
                                {nameOf(delivery.endpointId)}
                            </TableCell>
                            <TableCell className="whitespace-normal">
                                {delivery.status === 'success' ? (
                                    <span className="text-muted-foreground">{answered(delivery)}</span>
                                ) : (
                                    <StatusChip tone="red" title={delivery.error ?? undefined}>
                                        {answered(delivery)}
                                    </StatusChip>
                                )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground max-xl:hidden">
                                {delivery.durationMs === null ? '' : `${delivery.durationMs.toLocaleString()} ms`}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-muted-foreground max-lg:hidden">
                                <time
                                    dateTime={new Date(delivery.createdAt).toISOString()}
                                    title={formatDateForUser(delivery.createdAt, 'long') ?? undefined}
                                >
                                    {relativeTime(delivery.createdAt)}
                                </time>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    );
}

/** Mounted per opening, so a refused address does not greet the next one. */
function EndpointForm({
    options,
    onCreate,
    onCancel,
}: {
    options: string[];
    onCreate: (input: { url: string; description?: string; events: string[] }) => Promise<void>;
    onCancel: () => void;
}) {
    const [url, setUrl] = useState('');
    const [description, setDescription] = useState('');
    const [every, setEvery] = useState(true);
    const [chosen, setChosen] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);
        setSaving(true);
        try {
            await onCreate({
                url: url.trim(),
                ...(description.trim() && { description: description.trim() }),
                events: every ? ['*'] : chosen,
            });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'The endpoint was not created. Try again.');
            setSaving(false);
        }
    };

    return (
        <form onSubmit={submit} className="flex flex-1 flex-col gap-6">
            <SheetHeader>
                <SheetTitle>New endpoint</SheetTitle>
                <SheetDescription>
                    An address of yours that takes a JSON POST and answers within a few seconds.
                </SheetDescription>
            </SheetHeader>
            <FieldGroup>
                <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="webhook-url">Address</FieldLabel>
                    <Input
                        id="webhook-url"
                        type="url"
                        required
                        autoFocus
                        className="font-mono"
                        value={url}
                        spellCheck={false}
                        autoComplete="off"
                        aria-invalid={error ? true : undefined}
                        placeholder="https://example.com/hooks/ottabase"
                        onChange={(event) => setUrl(event.target.value)}
                    />
                    {error && <FieldError>{error}</FieldError>}
                </Field>
                <Field>
                    <FieldLabel htmlFor="webhook-description">What it is for</FieldLabel>
                    <Input
                        id="webhook-description"
                        value={description}
                        maxLength={200}
                        placeholder="Posts new orders to the workshop"
                        onChange={(event) => setDescription(event.target.value)}
                    />
                    <FieldDescription>Optional. It is the name you will see in this list.</FieldDescription>
                </Field>
                {options.length > 1 && (
                    <Field>
                        <FieldTitle>Which events</FieldTitle>
                        <ToggleGroup
                            type="single"
                            className="!w-fit"
                            aria-label="Which events"
                            value={every ? 'every' : 'some'}
                            onValueChange={(value) => value && setEvery(value === 'every')}
                        >
                            <ToggleGroupItem value="every">Every event</ToggleGroupItem>
                            <ToggleGroupItem value="some">Only some</ToggleGroupItem>
                        </ToggleGroup>
                        {!every && (
                            <div className="flex flex-col">
                                {options.map((event) => (
                                    <label
                                        key={event}
                                        className="flex min-h-9 cursor-pointer items-center gap-3 font-mono text-[0.8125rem]"
                                    >
                                        <Checkbox
                                            checked={chosen.includes(event)}
                                            onCheckedChange={(checked) =>
                                                setChosen((current) =>
                                                    checked === true
                                                        ? [...current, event]
                                                        : current.filter((value) => value !== event),
                                                )
                                            }
                                        />
                                        {event}
                                    </label>
                                ))}
                            </div>
                        )}
                        {!every && chosen.length === 0 && <FieldDescription>Choose at least one.</FieldDescription>}
                    </Field>
                )}
            </FieldGroup>
            <SheetFooter>
                <Button type="button" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving} disabled={!url.trim() || (!every && chosen.length === 0)}>
                    Create endpoint
                </Button>
            </SheetFooter>
        </form>
    );
}
