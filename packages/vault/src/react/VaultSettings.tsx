'use client';

// ============================================================
// @ottabase/vault/react: the drop-in admin surface
// ============================================================
// TAILWIND SETUP CHECKLIST (this fails with NO ERROR): a consuming app's stylesheet must
// scan this package with `@source`, or these components render structurally correct and
// completely unstyled. otta-web's globals.css scans every package.
//
// It answers three questions in order: when was the last backup, can I put it back, and
// can I take one now. Then every backup, the nightly run, and the export of one tenant.
// ============================================================

import {
    Alert,
    AlertDescription,
    AlertTitle,
    Button,
    cn,
    ConfirmDialog,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Field,
    FieldDescription,
    FieldLabel,
    Input,
    LoadFailed,
    PageSection,
    SkeletonRows,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    Verdict,
} from '@ottabase/ui';
import { formatDateForUser, relativeTime } from '@ottabase/utils/timezone';
import { Archive, Check, Download, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
    DEFAULT_MAX_MANUAL_BACKUPS,
    DEFAULT_MIN_BACKUP_INTERVAL_MINUTES,
    DEFAULT_RETENTION_DAYS,
    DEFAULT_SCHEDULE,
    VAULT_BASE_PATH,
} from '../constants';
import type { BackupManifest } from '../types';
import { useVaultBackups } from './hooks';
import { backupVerdict, contents, dailyAt, formatBytes, plural, restoreReport } from './words';

const DAY = 86_400_000;

export interface VaultSettingsProps {
    /** Cron expression shown for the schedule. Match what the composition passes to `createVaultPackage`. */
    schedule?: string;
    /** Retention days shown for the schedule. Match the composition. */
    retentionDays?: number;
    /** Manual-backup limits shown beside the button. Match the composition. */
    maxManualBackups?: number;
    minBackupIntervalMinutes?: number;
    /** A link to where the nightly run is watched, such as the app's scheduled tasks. The words around it stay the same. */
    tasksLink?: ReactNode;
    /** URL of the operator export for one organization. Default `/api/vault/export?organizationId=…`. */
    exportHref?: (organizationId: string) => string;
}

/** Backups, restore and delete, the nightly schedule, and tenant export. */
export function VaultSettings({
    schedule = DEFAULT_SCHEDULE,
    retentionDays = DEFAULT_RETENTION_DAYS,
    maxManualBackups = DEFAULT_MAX_MANUAL_BACKUPS,
    minBackupIntervalMinutes = DEFAULT_MIN_BACKUP_INTERVAL_MINUTES,
    tasksLink = "the app's scheduled tasks",
    exportHref = (organizationId) => `${VAULT_BASE_PATH}/export?organizationId=${encodeURIComponent(organizationId)}`,
}: VaultSettingsProps) {
    const { backups, isLoading, isFetching, error, refetch, create, restore, remove } = useVaultBackups();
    const [organizationId, setOrganizationId] = useState('');
    const [deleting, setDeleting] = useState<BackupManifest | null>(null);
    const [restoring, setRestoring] = useState<BackupManifest | null>(null);
    const [report, setReport] = useState<ReturnType<typeof restoreReport> | null>(null);
    const busy = create.isPending || restore.isPending || remove.isPending;
    // A refused restore is told in its dialog while that is open
    const failure = create.error ?? (restoring ? null : restore.error) ?? remove.error;
    // Each action clears the others' errors, so a refusal from one click does not outlive the next.
    const clear = () => {
        create.reset();
        restore.reset();
        remove.reset();
        setReport(null);
    };

    const newest = [...backups].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const last = newest[0];
    const manual = backups.filter((manifest) => manifest.trigger === 'manual').length;
    const daily = dailyAt(schedule);
    const tenant = organizationId.trim();

    const startRestore = (manifest: BackupManifest) => {
        clear();
        setRestoring(manifest);
    };
    const putBack = async (manifest: BackupManifest) => {
        // Refused, the dialog stays with the ID in it and says why: a second press is all it takes
        const outcome = await restore.mutateAsync({ id: manifest.id, confirm: manifest.id }).catch(() => null);
        if (!outcome) return;
        setRestoring(null);
        setReport(restoreReport(outcome.data));
    };

    return (
        <div className="flex flex-col gap-8">
            {error ? (
                <LoadFailed
                    what="The backups"
                    reason={error.message}
                    onRetry={() => void refetch()}
                    retrying={isFetching}
                />
            ) : (
                <Verdict
                    aria-label="The last backup"
                    loading={isLoading}
                    {...backupVerdict(last?.createdAt)}
                    description={
                        isLoading ? (
                            'A copy of every table, in a private bucket of your own.'
                        ) : last ? (
                            `It holds ${plural(contents(last).rows, 'row')} from ${plural(contents(last).tables, 'table')}, and can be put back in one step.`
                        ) : (
                            <>Run one now. If the nightly run failed, {tasksLink} says why.</>
                        )
                    }
                    actions={
                        <div className="flex flex-col items-start gap-2 sm:items-end">
                            <Button
                                loading={create.isPending}
                                disabled={busy || isLoading}
                                onClick={() => {
                                    clear();
                                    create.mutate({ label: 'manual' });
                                }}
                            >
                                <Archive className="draw-line" />
                                Run a backup now
                            </Button>
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {isLoading ? 'Up to' : `${manual} of`} {maxManualBackups} by hand
                                {minBackupIntervalMinutes > 0 && `, ${minBackupIntervalMinutes} minutes apart`}
                            </span>
                        </div>
                    }
                >
                    <KeptLine backups={newest} days={retentionDays} onPick={startRestore} />
                </Verdict>
            )}

            <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
                {failure && (
                    <Alert variant="destructive">
                        <TriangleAlert />
                        <AlertTitle>
                            {create.error
                                ? 'No backup was made'
                                : restore.error
                                  ? 'The restore did not finish'
                                  : 'The backup was not deleted'}
                        </AlertTitle>
                        <AlertDescription>{failure.message}</AlertDescription>
                    </Alert>
                )}
                {report && (
                    <Alert variant={report.left.length > 0 ? 'warning' : 'success'}>
                        {report.left.length > 0 ? <TriangleAlert /> : <Check className="draw-in" />}
                        <AlertTitle>{report.done}</AlertTitle>
                        {report.left.length > 0 && (
                            <AlertDescription>
                                <ul className="flex flex-col gap-1">
                                    {report.left.map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                            </AlertDescription>
                        )}
                    </Alert>
                )}
            </div>

            {/* With none, the first line of the page has said so */}
            {(isLoading || newest.length > 0) && (
                <PageSection title="Backups" description="Newest first. Each is whole on its own.">
                    {isLoading ? (
                        <SkeletonRows label="Loading the backups" rows={3} />
                    ) : (
                        <div className="overflow-hidden rounded-xl border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Taken</TableHead>
                                        <TableHead className="max-lg:hidden">Holds</TableHead>
                                        <TableHead className="text-right max-sm:hidden">Size</TableHead>
                                        <TableHead>
                                            <span className="sr-only">Actions</span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {newest.map((manifest) => (
                                        <BackupRow
                                            key={manifest.id}
                                            manifest={manifest}
                                            busy={busy}
                                            onRestore={() => startRestore(manifest)}
                                            onDelete={() => setDeleting(manifest)}
                                        />
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </PageSection>
            )}

            <PageSection
                split
                title="Every night"
                description={<>A scheduled task does this without you. Pause it or run it from {tasksLink}.</>}
            >
                <p className="max-w-[62ch] text-pretty text-[0.9375rem] leading-relaxed">
                    {daily ?? (
                        <>
                            On the schedule <code className="font-mono text-[0.875em]">{schedule}</code> (UTC)
                        </>
                    )}
                    , every table is copied. Backups older than {plural(retentionDays, 'day')} are then deleted, except
                    the newest, which always stays. When the newest is more than two days old, the health check fails.
                </p>
            </PageSection>

            <PageSection
                split
                title="One organization's data"
                description="Everything the database holds for one of them, as a file: for a request, or a move."
            >
                <Field>
                    <FieldLabel htmlFor="vault-organization">Organization ID</FieldLabel>
                    <div className="flex flex-wrap gap-2">
                        <Input
                            id="vault-organization"
                            className="min-w-0 flex-1 basis-64 font-mono"
                            value={organizationId}
                            spellCheck={false}
                            autoComplete="off"
                            onChange={(event) => setOrganizationId(event.target.value)}
                        />
                        {/* A link cannot be disabled, so there is no link until there is an ID */}
                        {tenant ? (
                            <Button asChild variant="outline">
                                <a href={exportHref(tenant)} download>
                                    <Download className="draw-line" />
                                    Download
                                </a>
                            </Button>
                        ) : (
                            <Button type="button" variant="outline" disabled>
                                <Download />
                                Download
                            </Button>
                        )}
                    </div>
                    <FieldDescription>One line of JSON for each row, with the table it came from.</FieldDescription>
                </Field>
            </PageSection>

            <Dialog
                open={restoring !== null}
                onOpenChange={(open) => !open && !restore.isPending && setRestoring(null)}
            >
                <DialogContent>
                    {restoring && (
                        <RestoreForm
                            key={restoring.id}
                            manifest={restoring}
                            busy={restore.isPending}
                            error={restore.error?.message}
                            onCancel={() => setRestoring(null)}
                            onRestore={() => void putBack(restoring)}
                        />
                    )}
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Delete this backup?"
                description={
                    <>
                        Backup <strong className="break-all font-mono">{deleting?.id}</strong> and every file in it are
                        removed from the bucket. It cannot be restored afterwards.
                    </>
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete the backup"
                onConfirm={() => {
                    if (deleting) {
                        clear();
                        remove.mutate(deleting.id);
                    }
                    setDeleting(null);
                }}
            />
        </div>
    );
}

function BackupRow({
    manifest,
    busy,
    onRestore,
    onDelete,
}: {
    manifest: BackupManifest;
    busy: boolean;
    onRestore: () => void;
    onDelete: () => void;
}) {
    const held = contents(manifest);
    const at = Date.parse(manifest.createdAt);
    return (
        <TableRow>
            <TableCell className="whitespace-normal py-3">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                    <time
                        dateTime={manifest.createdAt}
                        title={formatDateForUser(at, 'long') ?? undefined}
                        className="inline-block first-letter:uppercase"
                    >
                        {relativeTime(at)}
                    </time>
                    <Tag>{manifest.trigger === 'manual' ? 'By hand' : 'Nightly'}</Tag>
                    {/* The two labels the button and the schedule give say what the first tag already does */}
                    {manifest.label && !['manual', 'nightly', 'scheduled'].includes(manifest.label) && (
                        <Tag>{manifest.label}</Tag>
                    )}
                </span>
                <span className="break-all font-mono text-xs text-muted-foreground">{manifest.id}</span>
            </TableCell>
            <TableCell className="tabular-nums text-muted-foreground max-lg:hidden">
                {plural(held.rows, 'row')} in {plural(held.tables, 'table')}
                {held.files !== null && (
                    <span className="block">
                        {plural(held.files, 'file')}, {formatBytes(held.fileBytes)}
                    </span>
                )}
            </TableCell>
            <TableCell
                className="text-right tabular-nums max-sm:hidden"
                title={`Took ${manifest.durationMs.toLocaleString()} ms`}
            >
                {formatBytes(held.bytes)}
            </TableCell>
            <TableCell className="w-px">
                <span className="flex items-center justify-end gap-1">
                    <Button size="sm" variant="outline" disabled={busy} onClick={onRestore}>
                        <RotateCcw className="draw-line" />
                        Restore
                    </Button>
                    <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Delete the backup ${manifest.id}`}
                        onClick={onDelete}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                </span>
            </TableCell>
        </TableRow>
    );
}

/**
 * How far back you can go: a line as long as backups are kept, with a mark for each, taller when made by hand. Pointing
 * at a mark says when it is from and pressing it opens the restore. The table says the same, so screen readers skip it.
 */
function KeptLine({
    backups,
    days,
    onPick,
}: {
    backups: BackupManifest[];
    days: number;
    onPick: (manifest: BackupManifest) => void;
}) {
    const [aimed, setAimed] = useState<BackupManifest | null>(null);
    const now = Date.now();
    return (
        <div aria-hidden="true" className="flex flex-col gap-1.5" onPointerLeave={() => setAimed(null)}>
            <div className="relative h-10">
                <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-input" />
                {backups.map((manifest) => {
                    const age = (now - Date.parse(manifest.createdAt)) / (days * DAY);
                    return (
                        <button
                            key={manifest.id}
                            type="button"
                            tabIndex={-1}
                            onPointerEnter={() => setAimed(manifest)}
                            onClick={() => onPick(manifest)}
                            style={{ left: `${Math.min(100, Math.max(0, 100 - age * 100))}%` }}
                            className="group/mark absolute inset-y-0 flex w-3 -translate-x-1/2 items-center justify-center"
                        >
                            <span
                                className={cn(
                                    'w-[3px] rounded-full bg-foreground transition-[height] duration-fast ease-theme group-hover/mark:h-10',
                                    manifest.trigger === 'manual' ? 'h-7' : 'h-4',
                                )}
                            />
                        </button>
                    );
                })}
            </div>
            <div className="flex justify-between gap-6 text-xs text-muted-foreground">
                <span className="shrink-0">{days} days ago</span>
                {aimed && (
                    <span className="truncate text-foreground">
                        {formatDateForUser(Date.parse(aimed.createdAt), 'datetime')},{' '}
                        {formatBytes(contents(aimed).bytes)}
                    </span>
                )}
                <span className="shrink-0">Now</span>
            </div>
        </div>
    );
}

/** Replaces live data, so the button works only once the backup's own ID is typed out in full. */
function RestoreForm({
    manifest,
    busy,
    error,
    onCancel,
    onRestore,
}: {
    manifest: BackupManifest;
    busy: boolean;
    /** Why the last try was refused. */
    error?: string;
    onCancel: () => void;
    onRestore: () => void;
}) {
    const [typed, setTyped] = useState('');
    const matches = typed === manifest.id;
    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
                event.preventDefault();
                if (matches && !busy) onRestore();
            }}
        >
            <DialogHeader>
                <DialogTitle className="text-balance">
                    Go back to {formatDateForUser(Date.parse(manifest.createdAt), 'datetime')}?
                </DialogTitle>
                <DialogDescription className="text-pretty">
                    Every row in {plural(manifest.tables.length, 'table')} is replaced with the backup's
                    {manifest.objects && ', and files that changed since go back to what they were'}. Whatever was saved
                    since is lost, and this cannot be undone. If you may want today back, cancel and run a backup first.
                </DialogDescription>
            </DialogHeader>
            <Field>
                <FieldLabel htmlFor="vault-confirm">Type the ID of this backup</FieldLabel>
                <Input
                    id="vault-confirm"
                    className="font-mono"
                    value={typed}
                    autoComplete="off"
                    spellCheck={false}
                    disabled={busy}
                    onChange={(event) => setTyped(event.target.value)}
                />
                <FieldDescription className="break-all font-mono text-xs">{manifest.id}</FieldDescription>
            </Field>
            {error && !busy && (
                <Alert variant="destructive">
                    <TriangleAlert />
                    <AlertTitle>The restore did not finish</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
            <DialogFooter className="gap-2">
                <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
                    Cancel
                </Button>
                <Button type="submit" variant="destructive" loading={busy} disabled={!matches}>
                    Replace the live data
                </Button>
            </DialogFooter>
        </form>
    );
}
