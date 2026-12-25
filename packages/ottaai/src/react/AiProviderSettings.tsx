'use client';

// ============================================================
// @ottabase/ottaai/react: the drop-in settings surface
// ============================================================
// What answers right now, first; then the saved keys; and a form that opens where it is
// needed: provider, paste, test, done. Built on `@ottabase/ui`, semantic tokens only.
//
// WHAT THIS DOES NOT SHIP, on purpose: education/spotlight, illustrations,
// benefit copy, feature marketing. Those are app product surface. It DOES ship
// the gate-class data the marketing copy keys off, so the blocking check and the
// copy read the same declaration.
// ============================================================

import {
    Alert,
    AlertDescription,
    Button,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    LoadFailed,
    Sheet,
    SheetContent,
    Skeleton,
    SkeletonRows,
    StatusChip,
    Tag,
    cn,
} from '@ottabase/ui';
import { relativeTime } from '@ottabase/utils/timezone';
import { KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildCustodyDisclosure } from '../disclosure';
import type { AiStatus } from '../resolver';
import type { CredentialView } from '../types';
import { ConnectionForm } from './ConnectionForm';
import { useAiCredentials, useAiProviders, useAiStatus, type ProviderOption } from './hooks';
import { describeKey, explainFailure, explainReason } from './words';

export interface AiProviderSettingsProps {
    /** Show the "organization key" scope option. Only meaningful under an org strategy. */
    allowOrgScope?: boolean;
    /** Copy overrides. `title={null}` leaves the heading to the page around it. */
    title?: string | null;
    description?: string;
    /** Names the proxy in the custody disclosure; pass `null` for direct-to-provider. */
    proxyName?: string | null;
    className?: string;
}

/** Every failure is shown where it happened, so the app's global notice stays quiet. */
const SAID_HERE = { meta: { errorPresentation: 'local' } };

/** The form that is open: a new connection, or the saved one being changed. */
type Subject = 'new' | string;

export function AiProviderSettings({
    allowOrgScope = false,
    title = 'AI providers',
    description = 'Connect your own provider key. Your key pays for your usage, and unlocks the premium models.',
    proxyName = 'Cloudflare AI Gateway',
    className,
}: AiProviderSettingsProps) {
    const providersQuery = useAiProviders(SAID_HERE);
    const statusQuery = useAiStatus(SAID_HERE);
    const credentials = useAiCredentials(SAID_HERE);

    const [open, setOpen] = useState(false);
    // Kept while the sheet slides away, so it does not empty on its way out
    const [subject, setSubject] = useState<Subject>('new');
    const [pendingDelete, setPendingDelete] = useState<CredentialView | null>(null);
    const [listError, setListError] = useState<string | null>(null);

    const custody = useMemo(() => buildCustodyDisclosure({ proxyName }), [proxyName]);
    const queries = [providersQuery, statusQuery, credentials];

    // A DORMANT DEPLOYMENT still mounts this component: the consuming app gates on a
    // BUILD-TIME client flag, which cannot see whether the server has a keyring. The routes
    // answer 501 NOT_CONFIGURED, and a card whose only button leads to a guaranteed failure
    // is worse than no card. Rendering nothing is also what the toggle's docs promise
    // ("dormant until the secret is set"), so this is the last hop of that contract.
    if (queries.some((query) => (query.error as { status?: number } | null)?.status === 501)) return null;

    const providers = providersQuery.data ?? [];
    const rows = credentials.data ?? [];
    const failed = queries.find((query) => query.error && !query.data);

    // AND-ed with SERVER TRUTH: under a user-first strategy the management filter keys on
    // userId, so an org-scoped row would vanish from this very list the moment it is
    // saved. The server refuses the write too; this only hides an option that cannot work.
    const edited = rows.find((row) => row.id === subject);
    const orgScopeAvailable = allowOrgScope && statusQuery.data?.orgScopeManageable === true;

    const openForm = (next: Subject) => {
        credentials.test.reset();
        setListError(null);
        setSubject(next);
        setOpen(true);
    };

    /** The switches of a row report here: a click that did nothing must say so. */
    const attempt = async (work: Promise<unknown>) => {
        setListError(null);
        try {
            await work;
        } catch (error) {
            setListError(error instanceof Error ? error.message : 'That did not work. Try again in a moment.');
        }
    };

    const form = (editing: CredentialView | null) => (
        <ConnectionForm
            key={editing?.id ?? 'new'}
            editing={editing}
            providers={providers}
            credentials={credentials}
            orgScopeAvailable={orgScopeAvailable}
            proxyName={proxyName}
            custody={custody}
            onDone={() => setOpen(false)}
        />
    );
    const connect = (
        <Button onClick={() => openForm('new')} disabled={providersQuery.isLoading}>
            <Plus className="draw-line" />
            Connect a provider
        </Button>
    );

    return (
        <section className={cn('flex flex-col gap-6', className)} aria-label={title ?? 'AI providers'}>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                    {title && <h2 className="text-lg font-semibold leading-snug tracking-[-0.025em]">{title}</h2>}
                    {title && description && (
                        <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
                    )}
                    <InUse status={statusQuery.data} loading={statusQuery.isLoading} providers={providers} />
                </div>
                {rows.length > 0 && connect}
            </div>

            {listError && (
                <Alert variant="destructive">
                    <AlertDescription>{listError}</AlertDescription>
                </Alert>
            )}

            {failed ? (
                <LoadFailed
                    what="The connections"
                    reason={failed.error?.message}
                    onRetry={() => queries.forEach((q) => void q.refetch())}
                />
            ) : credentials.isLoading ? (
                <SkeletonRows label="Loading saved connections" rows={2} />
            ) : rows.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <KeyRound />
                    </EmptyIcon>
                    <EmptyTitle>No key of your own yet</EmptyTitle>
                    <EmptyDescription>
                        Pick a provider, paste its key, test it. It takes a minute, and nobody can read the key
                        afterwards.
                    </EmptyDescription>
                    <EmptyContent>{connect}</EmptyContent>
                </Empty>
            ) : (
                <ul className="divide-y overflow-hidden rounded-xl border">
                    {rows.map((row) => (
                        <ConnectionRow
                            key={row.id}
                            row={row}
                            provider={providers.find((entry) => entry.id === row.provider)?.displayName ?? row.provider}
                            siblings={rows.some(
                                (other) => other.id !== row.id && other.organizationId === row.organizationId,
                            )}
                            busy={credentials.update.isPending || credentials.activate.isPending}
                            onEdit={() => openForm(row.id)}
                            onPause={() =>
                                attempt(credentials.update.mutateAsync({ id: row.id, data: { enabled: !row.enabled } }))
                            }
                            onActivate={() => attempt(credentials.activate.mutateAsync(row.id))}
                            onDelete={() => setPendingDelete(row)}
                        />
                    ))}
                </ul>
            )}

            <Sheet open={open} onOpenChange={setOpen}>
                <SheetContent>{form(edited ?? null)}</SheetContent>
            </Sheet>

            <ConfirmDialog
                open={pendingDelete !== null}
                onOpenChange={(next) => !next && setPendingDelete(null)}
                title={`Delete ${pendingDelete?.label || pendingDelete?.provider || 'this connection'}?`}
                description="The stored key is gone for good, and whatever ran on it stops or falls back to the included model. To connect again you need a new key from the provider."
                tone="destructive"
                cancelLabel="Cancel"
                confirmLabel="Delete key"
                onConfirm={() => {
                    if (pendingDelete) void attempt(credentials.remove.mutateAsync(pendingDelete.id));
                    setPendingDelete(null);
                }}
            />
        </section>
    );
}

/**
 * WHAT IS ACTUALLY IN USE: the only honest answer, read from the resolver and not from the list below. It is also why
 * a row of that list never says "In use".
 */
function InUse({
    status,
    loading,
    providers,
}: {
    status: AiStatus | undefined;
    loading: boolean;
    providers: ProviderOption[];
}) {
    if (loading) {
        return (
            <div aria-busy="true" className="mt-2">
                <span className="sr-only">Loading what is in use</span>
                <Skeleton className="h-[22px] w-64 rounded-full" />
            </div>
        );
    }
    if (!status) return null;
    const name = providers.find((entry) => entry.id === status.provider)?.displayName ?? status.provider;
    const model = status.model?.replace(/^[^/]+\//, '');
    return (
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-muted-foreground">
            {status.source === 'byok' ? (
                <StatusChip tone="green">Your key</StatusChip>
            ) : status.source === 'platform' ? (
                <StatusChip>Included model</StatusChip>
            ) : (
                <StatusChip tone="amber">Nothing answers yet</StatusChip>
            )}
            {name && (
                <span>
                    {name}
                    {model && (
                        <>
                            , <span className="font-mono text-[0.8125rem] text-foreground">{model}</span>
                        </>
                    )}
                </span>
            )}
            {/* THE SECOND REASON IS WHY THIS QUESTION IS ANSWERABLE AT ALL: without `tenantReason`,
                `auto` flattens every distinct cause into PLATFORM_FALLBACK and "why am I not on my own
                key?" is unanswerable. */}
            {status.source !== 'byok' && status.tenantReason && <span>{explainReason(status.tenantReason)}</span>}
        </div>
    );
}

function ConnectionRow({
    row,
    provider,
    siblings,
    busy,
    onEdit,
    onPause,
    onActivate,
    onDelete,
}: {
    row: CredentialView;
    provider: string;
    /** There is another key at the same level, so which one goes first is a question. */
    siblings: boolean;
    busy: boolean;
    onEdit: () => void;
    onPause: () => void;
    onActivate: () => void;
    onDelete: () => void;
}) {
    const name = row.label || provider;
    return (
        <li>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5 pl-5 pr-3">
                <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={cn('font-medium', !row.enabled && 'text-muted-foreground')}>{name}</span>
                        {!row.enabled && <StatusChip tone="amber">Paused</StatusChip>}
                        {row.scope !== 'user' && <Tag>Everyone in this workspace</Tag>}
                        {/* "Goes first", never "In use": `isActive` is a tie-break among siblings at the SAME
                            level, not what the resolver obeys. Alone, there is no tie to break. */}
                        {siblings && row.isActive && <Tag>Goes first</Tag>}
                    </div>
                    <p className="text-sm text-muted-foreground">
                        {row.label ? `${provider}, ` : ''}
                        {row.model && (
                            <>
                                <span className="font-mono text-[0.8125rem]">{row.model}</span>,{' '}
                            </>
                        )}
                        {describeKey(row)}
                        {row.lastUsedAt ? `, used ${relativeTime(new Date(row.lastUsedAt))}` : ', not used yet'}
                    </p>
                    {row.lastErrorCode && (
                        <p className="max-w-[62ch] text-sm text-destructive-text">
                            {row.consecutiveFailures > 1
                                ? `The last ${row.consecutiveFailures} calls failed. `
                                : 'The last call failed. '}
                            {explainFailure(row.lastErrorCode, { provider, model: row.model })}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-0.5 max-sm:-ml-3">
                    {siblings && !row.isActive && (
                        <Button variant="ghost" size="sm" onClick={onActivate} disabled={busy}>
                            Put first
                        </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={onPause} disabled={busy}>
                        {row.enabled ? 'Pause' : 'Resume'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={onEdit}>
                        <Pencil className="draw-line" />
                        Edit
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={`Delete ${name}`}>
                        <Trash2 className="draw-line" />
                    </Button>
                </div>
            </div>
        </li>
    );
}
