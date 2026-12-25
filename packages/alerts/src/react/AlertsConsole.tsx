'use client';

// ============================================================
// @ottabase/alerts/react: the console
// ============================================================
// TAILWIND SETUP CHECKLIST (this fails with NO ERROR): a consuming app's stylesheet must
// scan this package with `@source`, or these components render structurally correct and
// completely unstyled. otta-web's globals.css scans every package.
//
// Three parts: the last day at a glance, the channels (add, change, test, switch off), and
// the feed (every alert, where it went, and a retry for what failed).
// ============================================================

import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    cn,
    ConfirmDialog,
    CopyButton,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    LoadFailed,
    NativeSelect,
    NativeSelectOption,
    PageSection,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SkeletonRows,
    Stat,
    StatGroup,
    StatusChip,
    Switch,
    type Tone,
} from '@ottabase/ui';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { formatDateForUser, relativeTime } from '@ottabase/utils/timezone';
import { BellRing, Check, KeyRound, Pencil, Plus, RotateCcw, Trash2, X, Zap } from 'lucide-react';
import { useState } from 'react';
import type { AlertView, ChannelView, DeliveryStatus, Severity } from '../types';
import { ChannelForm, TYPE_ICON } from './ChannelForm';
import { useAlertActions, useAlertChannels, useAlertFeed, useAlertsSummary } from './hooks';
import { channelHealth, channelTakes, reasonOf, whereItWent } from './words';

const When = ({ at, className }: { at: number; className?: string }) => (
    <time
        dateTime={new Date(at).toISOString()}
        title={formatDateForUser(at, 'long') ?? undefined}
        className={className}
    >
        {relativeTime(at)}
    </time>
);

const SEVERITY_TONE: Record<Severity, Tone> = { info: 'neutral', warning: 'amber', critical: 'red' };
const SEVERITY_WORD: Record<Severity, string> = { info: 'Info', warning: 'Warning', critical: 'Critical' };
const SEVERITY_INK: Record<Severity, string> = {
    info: 'bg-faint-foreground',
    warning: 'bg-warning',
    critical: 'bg-destructive',
};
const DELIVERY_TONE: Partial<Record<DeliveryStatus, Tone>> = {
    pending: 'neutral',
    sending: 'neutral',
    failed: 'amber',
    dead: 'red',
    held: 'neutral',
    digest: 'neutral',
};
const DELIVERY_WORD: Record<DeliveryStatus, string> = {
    pending: 'Sending',
    sending: 'Sending',
    sent: 'Sent',
    digested: 'Sent in a summary',
    failed: 'Trying again',
    dead: 'Not sent',
    held: 'Over the hourly limit, waiting',
    digest: 'Waiting for the daily summary',
};

// ── Channels ─────────────────────────────────────────────────

function ChannelRow({ channel, onEdit, onRemove }: { channel: ChannelView; onEdit: () => void; onRemove: () => void }) {
    const { update, test } = useAlertActions();
    const [tested, setTested] = useState<{ ok: boolean; text: string } | null>(null);
    const Icon = TYPE_ICON[channel.type];
    const health = channelHealth(channel);

    const runTest = async () => {
        setTested(null);
        const result = await test.mutateAsync({ id: channel.id }).catch((error: Error) => {
            setTested({ ok: false, text: reasonOf(error.message) });
            return null;
        });
        if (result) {
            setTested(
                result.data.ok
                    ? { ok: true, text: `Sent. Look in ${channel.name}.` }
                    : { ok: false, text: reasonOf(result.data.error) },
            );
        }
    };

    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center self-start rounded-md border bg-background transition duration-normal ease-theme',
                    !channel.enabled && 'text-faint-foreground',
                )}
            >
                <Icon className="size-[1.125rem]" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5 text-sm leading-relaxed">
                <h3 className="flex flex-wrap items-baseline gap-x-2.5 font-medium">
                    {channel.name}
                    <span className="min-w-0 truncate font-mono text-xs font-normal text-muted-foreground">
                        {channel.hint}
                    </span>
                </h3>
                <p className="text-muted-foreground">{channelTakes(channel)}</p>
                <p
                    aria-live="polite"
                    className={cn(
                        'flex items-center gap-1.5 text-[0.8125rem]',
                        (tested ? !tested.ok : health.tone === 'red') && 'text-destructive-text',
                        !tested && health.tone !== 'red' && 'text-muted-foreground',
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
                        <>
                            {health.label}
                            {channel.fromEnv && '. Set by ALERTS_EMAIL_TO, so it is changed there'}
                        </>
                    )}
                </p>
            </div>
            <div className="flex items-center gap-1 max-sm:w-full max-sm:pl-14">
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void runTest()}
                    loading={test.isPending}
                    disabled={!channel.enabled}
                >
                    <Zap className="draw-line" />
                    Test
                </Button>
                {!channel.fromEnv && (
                    <>
                        <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label={`Change ${channel.name}`}>
                            <Pencil className="draw-line" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={onRemove} aria-label={`Remove ${channel.name}`}>
                            <Trash2 className="draw-line" />
                        </Button>
                        <Switch
                            className="ml-2 max-sm:ml-auto"
                            checked={channel.enabled}
                            aria-label={`Send alerts to ${channel.name}`}
                            disabled={update.isPending}
                            onCheckedChange={(enabled: boolean) => update.mutate({ id: channel.id, enabled })}
                        />
                    </>
                )}
            </div>
            {update.error && <p className="w-full pl-14 text-sm text-destructive-text">{update.error.message}</p>}
        </li>
    );
}

function Channels({ sources }: { sources: string[] }) {
    const { data, isLoading, isFetching, error, refetch } = useAlertChannels();
    const { remove } = useAlertActions();
    const [form, setForm] = useState<{ open: boolean; channel: ChannelView | null }>({ open: false, channel: null });
    const [removing, setRemoving] = useState<ChannelView | null>(null);
    const [revealed, setRevealed] = useState<string | null>(null);
    const channels = data?.channels ?? [];
    const close = () => setForm((current) => ({ ...current, open: false }));
    const addButton = (
        <Button onClick={() => setForm({ open: true, channel: null })}>
            <Plus className="draw-line" />
            New channel
        </Button>
    );

    return (
        <PageSection
            title="Channels"
            description="Where alerts go. Each takes the ones you choose."
            actions={channels.length > 0 ? addButton : undefined}
        >
            <div className="flex flex-col gap-4">
                {revealed && (
                    <Alert>
                        <KeyRound />
                        <AlertTitle>Copy the signing secret now. It is not shown again.</AlertTitle>
                        <AlertDescription className="flex flex-col items-start gap-3">
                            <span>
                                Your receiver checks <code>X-Ottabase-Signature</code> with it, using{' '}
                                <code>verifySignatureHeader</code> from <code>@ottabase/utils/hmac-signature</code>.
                            </span>
                            <span
                                data-brand-scope="terminal"
                                className="flex max-w-full items-center gap-1 rounded-lg border bg-background py-0.5 pl-3 pr-1 font-mono text-[0.8125rem] text-foreground"
                            >
                                <span className="min-w-0 break-all">{revealed}</span>
                                <CopyButton value={revealed} label="the signing secret" />
                            </span>
                            <Button size="sm" variant="outline" onClick={() => setRevealed(null)}>
                                I have stored it
                            </Button>
                        </AlertDescription>
                    </Alert>
                )}

                {error ? (
                    <LoadFailed
                        what="The channels"
                        reason={error.message}
                        onRetry={() => void refetch()}
                        retrying={isFetching}
                    />
                ) : isLoading ? (
                    <SkeletonRows label="Loading the channels" rows={2} />
                ) : channels.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <BellRing />
                        </EmptyIcon>
                        <EmptyTitle>Alerts reach nobody yet</EmptyTitle>
                        <EmptyDescription>
                            They are written down here and nowhere else. Add Slack, email or another place to be told.
                        </EmptyDescription>
                        <EmptyContent>{addButton}</EmptyContent>
                    </Empty>
                ) : (
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {channels.map((channel) => (
                            <ChannelRow
                                key={channel.id}
                                channel={channel}
                                onEdit={() => setForm({ open: true, channel })}
                                onRemove={() => {
                                    remove.reset();
                                    setRemoving(channel);
                                }}
                            />
                        ))}
                    </ul>
                )}
                {remove.error && (
                    <p role="alert" className="text-sm text-destructive-text">
                        The channel was not removed. {remove.error.message}
                    </p>
                )}
            </div>

            <Sheet open={form.open} onOpenChange={(open) => !open && close()}>
                <SheetContent>
                    <ChannelForm
                        types={data?.types ?? []}
                        sources={sources}
                        editing={form.channel}
                        onCancel={close}
                        onSaved={(secret) => {
                            close();
                            // Kept on the page, not in the sheet: closing a sheet must not lose the only copy
                            if (secret) setRevealed(secret);
                        }}
                    />
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Remove ${removing?.name ?? 'this channel'}?`}
                description="It gets no more alerts, and its address is forgotten. To stop it for a while, switch it off instead."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Remove"
                onConfirm={() => {
                    if (removing) remove.mutate({ id: removing.id });
                    setRemoving(null);
                }}
            />
        </PageSection>
    );
}

// ── The feed ─────────────────────────────────────────────────

const DAY = 86_400_000;
/** The feed holds this many days; the line above it is as long. */
const KEPT_DAYS = 30;

/**
 * The loaded alerts as marks on one line, from a month ago to now. Pointing at a mark names it and pressing opens it;
 * the list below says the same in words, so the line is hidden from screen readers.
 */
function MonthLine({ alerts, onOpen }: { alerts: AlertView[]; onOpen: (alert: AlertView) => void }) {
    const [aimed, setAimed] = useState<AlertView | null>(null);
    const now = Date.now();
    const at = (alert: AlertView) =>
        Math.min(100, Math.max(0, 100 - ((now - alert.raisedAt) / (KEPT_DAYS * DAY)) * 100));
    return (
        <div aria-hidden="true" className="flex flex-col gap-1.5 max-sm:hidden" onPointerLeave={() => setAimed(null)}>
            <div className="relative h-9">
                <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                {alerts.map((alert) => (
                    <button
                        key={alert.id}
                        type="button"
                        tabIndex={-1}
                        onPointerEnter={() => setAimed(alert)}
                        onClick={() => onOpen(alert)}
                        style={{ left: `${at(alert)}%` }}
                        className="group/mark absolute inset-y-0 flex w-3 -translate-x-1/2 items-center justify-center"
                    >
                        <span
                            className={cn(
                                'w-[3px] rounded-full transition-[height] duration-fast ease-theme group-hover/mark:h-9',
                                alert.status === 'resolved' ? 'h-4 bg-success' : SEVERITY_INK[alert.severity],
                                alert.status !== 'resolved' && (alert.severity === 'info' ? 'h-3' : 'h-5'),
                            )}
                        />
                    </button>
                ))}
            </div>
            <div className="flex justify-between gap-6 text-xs text-muted-foreground">
                <span className="shrink-0">{KEPT_DAYS} days ago</span>
                {aimed && <span className="min-w-0 truncate text-foreground">{aimed.title}</span>}
                <span className="shrink-0">Now</span>
            </div>
        </div>
    );
}

function AlertRow({ alert, onOpen }: { alert: AlertView; onOpen: () => void }) {
    const resolved = alert.status === 'resolved';
    const went = whereItWent(alert.deliveries);
    return (
        <li>
            <button
                type="button"
                onClick={onOpen}
                className="grid min-h-12 w-full grid-cols-[5.75rem_minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-left text-sm transition duration-fast ease-theme hover:bg-muted max-sm:grid-cols-[minmax(0,1fr)_auto]"
            >
                <span className="flex max-sm:order-2">
                    <StatusChip tone={resolved ? 'green' : SEVERITY_TONE[alert.severity]}>
                        {resolved ? 'Resolved' : SEVERITY_WORD[alert.severity]}
                    </StatusChip>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 max-sm:order-1">
                    <span className="truncate font-medium max-sm:whitespace-normal">{alert.title}</span>
                    <span className="flex flex-wrap gap-x-4 text-[0.8125rem] text-muted-foreground">
                        <span className="font-mono text-xs leading-5">{alert.source}</span>
                        <span className={cn(went.bad && 'text-destructive-text')}>{went.text}</span>
                        {alert.heldBefore > 0 && (
                            <span>
                                {alert.heldBefore} {alert.heldBefore === 1 ? 'repeat' : 'repeats'} held back
                            </span>
                        )}
                    </span>
                </span>
                <When
                    at={alert.raisedAt}
                    className="whitespace-nowrap text-[0.8125rem] text-muted-foreground max-sm:order-3"
                />
            </button>
        </li>
    );
}

function AlertDetails({ alert }: { alert: AlertView }) {
    const { retry } = useAlertActions();
    const resolved = alert.status === 'resolved';
    return (
        <>
            <SheetHeader>
                <SheetTitle className="text-balance break-words">{alert.title}</SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-3">
                    <StatusChip tone={resolved ? 'green' : SEVERITY_TONE[alert.severity]}>
                        {resolved ? 'Resolved' : SEVERITY_WORD[alert.severity]}
                    </StatusChip>
                    <When at={alert.raisedAt} />
                </SheetDescription>
            </SheetHeader>

            {alert.body && (
                <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed">{alert.body}</p>
            )}
            {alert.url && (
                <Button variant="outline" className="self-start" asChild>
                    <a href={sanitizeUrl(alert.url)}>Open the source</a>
                </Button>
            )}

            <DataList className="gap-y-2">
                {alert.fields.map((field) => (
                    <DataListItem key={field.label}>
                        <DataListLabel>{field.label}</DataListLabel>
                        <DataListValue className="break-words">{field.value}</DataListValue>
                    </DataListItem>
                ))}
                <DataListItem>
                    <DataListLabel>Raised by</DataListLabel>
                    <DataListValue className="break-all font-mono text-[0.8125rem]">
                        {alert.source}:{alert.kind}
                    </DataListValue>
                </DataListItem>
                <DataListItem>
                    <DataListLabel>Raised at</DataListLabel>
                    <DataListValue>{formatDateForUser(alert.raisedAt, 'long')}</DataListValue>
                </DataListItem>
                {alert.heldBefore > 0 && (
                    <DataListItem>
                        <DataListLabel>Repeats</DataListLabel>
                        <DataListValue>{alert.heldBefore} held back before this one</DataListValue>
                    </DataListItem>
                )}
            </DataList>

            <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Where it went</h3>
                {alert.deliveries.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        No channel takes this kind, so it is only written here.
                    </p>
                ) : (
                    <ul className="flex flex-col divide-y rounded-lg border">
                        {alert.deliveries.map((delivery) => (
                            <li key={delivery.id} className="flex items-center gap-3 px-3.5 py-3 text-sm">
                                <span className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="flex flex-wrap items-center gap-2 font-medium">
                                        {delivery.channelName}
                                        {/* What arrived needs no colour: only the rest is news */}
                                        {DELIVERY_TONE[delivery.status] ? (
                                            <StatusChip tone={DELIVERY_TONE[delivery.status]}>
                                                {DELIVERY_WORD[delivery.status]}
                                            </StatusChip>
                                        ) : (
                                            <span className="font-normal text-muted-foreground">
                                                {DELIVERY_WORD[delivery.status]}
                                            </span>
                                        )}
                                    </span>
                                    <span className="block break-words text-[0.8125rem] text-muted-foreground first-letter:uppercase">
                                        {delivery.lastError && (
                                            <span className="text-destructive-text">
                                                {reasonOf(delivery.lastError)}{' '}
                                            </span>
                                        )}
                                        {delivery.attempts > 1 && `${delivery.attempts} tries. `}
                                        {delivery.sentAt && `${relativeTime(delivery.sentAt)}.`}
                                    </span>
                                </span>
                                {(delivery.status === 'failed' || delivery.status === 'dead') && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        loading={retry.isPending && retry.variables?.id === delivery.id}
                                        disabled={retry.isPending}
                                        aria-label={`Send to ${delivery.channelName} again`}
                                        onClick={() => retry.mutate({ id: delivery.id })}
                                    >
                                        <RotateCcw className="draw-line" />
                                        Send again
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                {retry.error && <p className="text-sm text-destructive-text">{retry.error.message}</p>}
            </section>
        </>
    );
}

function Feed({
    sources,
    severity,
    onSeverity,
}: {
    sources: string[];
    severity: Severity | '';
    onSeverity: (severity: Severity | '') => void;
}) {
    const [source, setSource] = useState('');
    const [openId, setOpenId] = useState<string | null>(null);
    // ponytail: "show more" raises the limit (to the route's ceiling of 200) instead of paging by cursor.
    const [limit, setLimit] = useState(50);
    const feed = useAlertFeed({ source: source || undefined, severity: severity || undefined, limit });
    const rows = feed.data ?? [];
    // Read from the list, so a retry updates the open sheet too
    const open = rows.find((alert) => alert.id === openId);
    const filtered = Boolean(source || severity);

    return (
        <PageSection
            title="What was raised"
            description={`The last ${KEPT_DAYS} days, newest first, and where each one went.`}
            actions={
                <div className="flex flex-wrap gap-2">
                    <NativeSelect
                        aria-label="Raised by"
                        value={source}
                        onChange={(event) => setSource(event.target.value)}
                    >
                        <NativeSelectOption value="">Raised by anything</NativeSelectOption>
                        {sources.map((name) => (
                            <NativeSelectOption key={name} value={name}>
                                {name}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <NativeSelect
                        aria-label="How serious"
                        value={severity}
                        onChange={(event) => onSeverity(event.target.value as Severity | '')}
                    >
                        <NativeSelectOption value="">Any severity</NativeSelectOption>
                        <NativeSelectOption value="critical">Critical</NativeSelectOption>
                        <NativeSelectOption value="warning">Warning</NativeSelectOption>
                        <NativeSelectOption value="info">Info</NativeSelectOption>
                    </NativeSelect>
                </div>
            }
        >
            {feed.error ? (
                <LoadFailed
                    what="The alerts"
                    reason={feed.error.message}
                    onRetry={() => void feed.refetch()}
                    retrying={feed.isFetching}
                />
            ) : feed.isLoading ? (
                <SkeletonRows label="Loading the alerts" rows={5} />
            ) : rows.length === 0 ? (
                <Empty tone={filtered ? undefined : 'green'}>
                    <EmptyIcon>
                        <BellRing />
                    </EmptyIcon>
                    <EmptyTitle>{filtered ? 'Nothing like that was raised' : 'All quiet'}</EmptyTitle>
                    <EmptyDescription>
                        {filtered
                            ? 'Choose another severity or another source.'
                            : 'Nothing was raised. Test a channel to see an alert arrive here.'}
                    </EmptyDescription>
                </Empty>
            ) : (
                <div className="flex flex-col gap-4">
                    <MonthLine alerts={rows} onOpen={(alert) => setOpenId(alert.id)} />
                    <ul className="flex flex-col divide-y overflow-hidden rounded-xl border">
                        {rows.map((alert) => (
                            <AlertRow key={alert.id} alert={alert} onOpen={() => setOpenId(alert.id)} />
                        ))}
                    </ul>
                    {rows.length >= limit && limit < 200 && (
                        <Button
                            variant="outline"
                            className="self-center"
                            loading={feed.isFetching}
                            onClick={() => setLimit((current) => Math.min(current + 50, 200))}
                        >
                            Show older ones
                        </Button>
                    )}
                </div>
            )}

            <Sheet open={open !== undefined} onOpenChange={(next) => !next && setOpenId(null)}>
                <SheetContent>{open && <AlertDetails alert={open} />}</SheetContent>
            </Sheet>
        </PageSection>
    );
}

// ── The console ──────────────────────────────────────────────

export function AlertsConsole() {
    const summary = useAlertsSummary();
    const [severity, setSeverity] = useState<Severity | ''>('');
    const last = summary.data?.last24h;
    const count = (value: number | undefined) =>
        value === undefined ? <span className="text-faint-foreground">–</span> : value.toLocaleString();
    const pick = (next: Severity) => setSeverity((current) => (current === next ? '' : next));

    return (
        <div className="flex flex-col gap-8">
            <StatGroup>
                <Stat
                    label="Critical"
                    value={count(last?.critical)}
                    foot="Last 24 hours"
                    tone={last?.critical ? 'red' : undefined}
                    pressed={severity === 'critical'}
                    onClick={() => pick('critical')}
                />
                <Stat
                    label="Warnings"
                    value={count(last?.warning)}
                    foot="Last 24 hours"
                    tone={last?.warning ? 'amber' : undefined}
                    pressed={severity === 'warning'}
                    onClick={() => pick('warning')}
                />
                <Stat
                    label="Info"
                    value={count(last?.info)}
                    foot="Last 24 hours"
                    pressed={severity === 'info'}
                    onClick={() => pick('info')}
                />
                <Stat label="Waiting" value={count(summary.data?.waiting)} foot="For a summary or a limit" />
                <Stat
                    label="Not sent"
                    // The fifth of five: alone in its row on a phone, so it takes the whole of it
                    className="max-sm:col-span-2"
                    value={count(summary.data?.dead24h)}
                    foot="Gave up, last 24 hours"
                    tone={summary.data?.dead24h ? 'red' : undefined}
                />
            </StatGroup>
            <Channels sources={summary.data?.sources ?? []} />
            <Feed sources={summary.data?.sources ?? []} severity={severity} onSeverity={setSeverity} />
        </div>
    );
}
