// ============================================================
// @ottabase/forms - CrudHub record page
// ============================================================
// What the record is called and what can be done to it, then what it
// holds. What the system keeps about it stands to the side.
// ============================================================

import type { CrudHubModelDescriptor, CrudHubRelation } from '@ottabase/ottaorm';
import { getStableQuerySignal } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    ConfirmDialog,
    CopyButton,
    PageHeader,
    PageSection,
    Skeleton,
    toast,
    useClipboard,
} from '@ottabase/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Play, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useFormRequest } from '../../hooks/useFormRequest';
import { fieldLabel, humanize, isSystemField } from '../../utils/fieldLayout';
import { LoadFailed, RecordFact, RecordFacts, RecordSkeleton } from '../parts';
import { CrudHubCell } from './CrudHubCell';
import { crudHubAbilities } from './CrudHubList';
import { CRUDHUB_API, CRUDHUB_PATH, crudHubPaths, fillRouteTokens, type CrudHubNavigate } from './useCrudHub';

export interface CrudHubDetailProps {
    model: CrudHubModelDescriptor;
    id: string;
    onNavigate: CrudHubNavigate;
    canWrite?: boolean;
    /** Every hub model the caller may open, so related rows can link to their own details page. */
    models?: CrudHubModelDescriptor[];
    /** What the record is called, once it is here: for the host's own trail or window title. */
    onName?: (name: string | null) => void;
    basePath?: string;
    apiBasePath?: string;
    className?: string;
}

/** The field a row is called by, and what it says: its model's title field, else name, title, slug, content, id. */
export function recordName(
    item: Record<string, unknown>,
    related?: CrudHubModelDescriptor,
): { key: string; text: string } | null {
    const candidates = [
        related?.titleField,
        related?.searchField,
        'name',
        'title',
        'slug',
        'content',
        related?.primaryKey ?? 'id',
    ];
    for (const key of candidates) {
        const value = key ? item[key] : undefined;
        if (key && value !== null && value !== undefined && value !== '') return { key, text: String(value) };
    }
    return null;
}

/** The text a related row shows, short enough for a line of them. */
export function relatedLabel(item: Record<string, unknown>, related?: CrudHubModelDescriptor): string {
    const text = recordName(item, related)?.text ?? '\u2014';
    return text.length > 60 ? `${text.slice(0, 57)}\u2026` : text;
}

const isUnset = (value: unknown) => value === null || value === undefined;

export function HubLink({
    href,
    onNavigate,
    className,
    children,
}: {
    href: string;
    onNavigate: CrudHubNavigate;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <a
            href={href}
            onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onNavigate(href);
            }}
            className={cn('link-line font-medium text-accent-foreground', className)}
        >
            {children}
        </a>
    );
}

/** The record's own particulars, on its page and beside its form: the same strip in the same place. */
export function CrudHubParticulars({ model, row }: { model: CrudHubModelDescriptor; row: Record<string, unknown> }) {
    const id = String(row[model.primaryKey] ?? '');
    const keys = [...new Set([...Object.keys(model.fields), ...Object.keys(row)])].filter(
        (key) =>
            key !== model.primaryKey &&
            isSystemField(key, model.fields[key]) &&
            row[key] !== null &&
            row[key] !== undefined,
    );
    return (
        <aside aria-label="About this record" className="text-sm">
            <dl className="m-0 flex flex-col gap-4 lg:sticky lg:top-24">
                <div>
                    <dt className="text-xs text-muted-foreground">
                        {fieldLabel(model.primaryKey, model.fields[model.primaryKey])}
                    </dt>
                    <dd className="m-0 mt-0.5 flex items-start gap-1">
                        <span className="min-w-0 break-all font-mono text-[0.8125rem] leading-5">{id}</span>
                        <CopyButton
                            value={`${model.entity}:${id}`}
                            label={`${model.entity}:${id}`}
                            className="-my-1.5 shrink-0"
                        />
                    </dd>
                </div>
                {keys.map((key) => (
                    <div key={key}>
                        <dt className="text-xs text-muted-foreground">{fieldLabel(key, model.fields[key])}</dt>
                        <dd className="m-0 mt-0.5 break-words">
                            <CrudHubCell
                                entity={model.entity}
                                fieldKey={key}
                                field={model.fields[key]}
                                value={row[key]}
                                row={row}
                                mode="details"
                            />
                        </dd>
                    </div>
                ))}
            </dl>
        </aside>
    );
}

/** The page of one record: what it holds on the left, its particulars on the right. The form uses the same two columns. */
export const RECORD_COLUMNS = 'grid items-start gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_14rem]';

export function CrudHubDetail({
    model,
    id,
    onNavigate,
    canWrite = true,
    models,
    onName,
    basePath = CRUDHUB_PATH,
    apiBasePath = CRUDHUB_API,
    className,
}: CrudHubDetailProps) {
    const request = useFormRequest();
    const queryClient = useQueryClient();
    const paths = crudHubPaths(model.entity, basePath);
    const apiPath = `${apiBasePath}/${encodeURIComponent(model.entity)}/${encodeURIComponent(id)}`;
    const can = crudHubAbilities(model, canWrite);
    const [confirm, setConfirm] = useState<'delete' | string | null>(null);
    const clipboard = useClipboard();
    const singular = model.displayName.toLowerCase();

    const record = useQuery<Record<string, unknown>>({
        queryKey: ['crudhub', model.entity, 'detail', id],
        queryFn: async (context) => request(apiPath, { signal: await getStableQuerySignal(context) }),
        meta: { errorPresentation: 'local' },
    });

    const remove = useMutation({
        meta: { errorPresentation: 'local' },
        mutationFn: () => request(apiPath, { method: 'DELETE' }),
        onSuccess: () => {
            toast.success(`${model.displayName} deleted`);
            queryClient.invalidateQueries({ queryKey: ['crudhub', model.entity] });
            onNavigate(paths.list, { replace: true });
        },
        onError: (error: Error) => toast.error(error.message || 'It was not deleted'),
    });

    const runAction = useMutation({
        meta: { errorPresentation: 'local' },
        mutationFn: (key: string) => request(`${apiPath}/actions/${key}`, { method: 'POST' }),
        onSuccess: (_, key) => {
            toast.success(`${model.actions.find((a) => a.key === key)?.title ?? key}: done`);
            queryClient.invalidateQueries({ queryKey: ['crudhub', model.entity] });
        },
        onError: (error: Error) => toast.error(error.message || 'It did not work'),
    });

    const called = record.data ? (recordName(record.data, model)?.text ?? id) : null;
    useEffect(() => onName?.(called), [called, onName]);

    if (record.isPending) {
        return (
            <div className={cn('flex flex-col gap-8', className)}>
                <div className="flex flex-col gap-3">
                    <Skeleton className="h-8 w-72 max-w-full" />
                    <Skeleton className="h-4 w-40" />
                </div>
                <RecordSkeleton rows={Math.min(Object.keys(model.fields).length, 8)} />
            </div>
        );
    }
    if (record.isError || !record.data) {
        const gone = (record.error as (Error & { status?: number }) | null)?.status === 404;
        return (
            <div className={cn('flex flex-col gap-8', className)}>
                <PageHeader
                    title={gone ? `This ${singular} is gone` : model.displayName}
                    description={
                        gone ? (
                            <>
                                Nothing in{' '}
                                <HubLink href={paths.list} onNavigate={onNavigate}>
                                    {model.displayNamePlural}
                                </HubLink>{' '}
                                has the ID <span className="font-mono text-[0.8125rem] text-foreground">{id}</span>. It
                                was deleted, or the link is wrong.
                            </>
                        ) : undefined
                    }
                />
                {!gone && (
                    <LoadFailed
                        what={`The ${singular}`}
                        error={record.error}
                        retrying={record.isFetching}
                        onRetry={() => void record.refetch()}
                    />
                )}
            </div>
        );
    }

    const row = record.data;
    const editPath = (model.routes?.edit && fillRouteTokens(model.routes.edit, row)) || paths.edit(id);
    const relations = Array.isArray(row.__relations) ? (row.__relations as CrudHubRelation[]) : [];
    const related = relations.filter((relation) => relation.items.length > 0);
    const unrelated = relations
        .filter((relation) => relation.items.length === 0)
        .map((relation) => humanize(relation.name).toLowerCase());
    const name = recordName(row, model);
    const title = name?.text ?? id;
    // A title of two lines says all of it; a longer one is cut, and the field below has the rest
    const wholeTitle = title.length <= 120;
    // The title stands over the record already; what the system keeps stands beside it
    const fieldKeys = [
        ...Object.keys(model.fields)
            .filter((key) => !isSystemField(key, model.fields[key]) && !(wholeTitle && key === name?.key))
            .sort(
                (a, b) =>
                    (model.fields[a].tableConfig?.order ?? model.fields[a].formConfig?.order ?? 999) -
                    (model.fields[b].tableConfig?.order ?? model.fields[b].formConfig?.order ?? 999),
            ),
        ...Object.keys(row).filter((k) => !(k in model.fields) && !k.startsWith('__') && !isSystemField(k, undefined)),
    ];
    const unset = fieldKeys.filter((key) => isUnset(row[key])).map((key) => fieldLabel(key, model.fields[key]));
    // The server lists the actions whose conditions this row meets, when it knows
    const actions = can.actions
        ? model.actions.filter((action) => !Array.isArray(row.__actions) || row.__actions.includes(action.key))
        : [];
    const pickedAction = model.actions.find((a) => a.key === confirm);
    const copyId = async () => {
        if (await clipboard.copy(`${model.entity}:${id}`)) toast.success(`Copied ${model.entity}:${id}`);
        else toast.error('Clipboard is not available');
    };

    return (
        <div className={cn('flex flex-col gap-8', className)}>
            <PageHeader
                className="flex-nowrap items-start max-md:flex-wrap"
                title={<span className="line-clamp-2 min-w-0 max-w-[36ch] text-balance break-words">{title}</span>}
                actions={
                    actions.length > 0 || can.edit || can.remove ? (
                        <>
                            {can.remove && (
                                <Button
                                    variant="ghost"
                                    onClick={() => setConfirm('delete')}
                                    className="text-destructive-text hover:text-destructive-text"
                                >
                                    <Trash2 className="draw-line" />
                                    Delete
                                </Button>
                            )}
                            {actions.map((action) => (
                                <Button
                                    key={action.key}
                                    variant="outline"
                                    loading={runAction.isPending && runAction.variables === action.key}
                                    onClick={() =>
                                        action.confirm || action.destructive
                                            ? setConfirm(action.key)
                                            : runAction.mutate(action.key)
                                    }
                                >
                                    <Play className="draw-line" />
                                    {action.title}
                                </Button>
                            ))}
                            {can.edit && (
                                <Button className="max-md:order-first" onClick={() => onNavigate(editPath)}>
                                    <Pencil className="draw-line" />
                                    Edit
                                </Button>
                            )}
                        </>
                    ) : undefined
                }
            />

            <div className={RECORD_COLUMNS}>
                <div className="flex min-w-0 flex-col gap-10">
                    <RecordFacts className="border-t pt-5">
                        {fieldKeys
                            .filter((key) => !isUnset(row[key]))
                            .map((key) => (
                                <RecordFact
                                    key={key}
                                    label={fieldLabel(key, model.fields[key])}
                                    hint={model.fields[key]?.uiConfig?.description}
                                >
                                    <CrudHubCell
                                        entity={model.entity}
                                        fieldKey={key}
                                        field={model.fields[key]}
                                        value={row[key]}
                                        row={row}
                                        mode="details"
                                        onCopy={copyId}
                                    />
                                </RecordFact>
                            ))}
                        {/* A dozen lines of null hide the three that say something: they share one line, by name */}
                        {unset.length > 0 && (
                            <RecordFact label="Not set">
                                <span className="text-muted-foreground">{unset.join(', ')}</span>
                            </RecordFact>
                        )}
                    </RecordFacts>

                    {relations.length > 0 && (
                        <PageSection title="Related">
                            <RecordFacts>
                                {related.map((relation) => {
                                    const kind = models?.find((m) => m.entity === relation.entity);
                                    return (
                                        <RecordFact key={relation.name} label={humanize(relation.name)}>
                                            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                                                {relation.items.map((item, index) => {
                                                    const itemId = item[kind?.primaryKey ?? 'id'];
                                                    const label = relatedLabel(item, kind);
                                                    return (
                                                        <li key={index} className="max-w-full truncate">
                                                            {kind && itemId !== null && itemId !== undefined ? (
                                                                <HubLink
                                                                    href={crudHubPaths(kind.entity, basePath).view(
                                                                        String(itemId),
                                                                    )}
                                                                    onNavigate={onNavigate}
                                                                >
                                                                    {label}
                                                                </HubLink>
                                                            ) : (
                                                                label
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                                {relation.truncated && (
                                                    <li className="text-xs text-muted-foreground">
                                                        The first {relation.items.length} are shown.
                                                    </li>
                                                )}
                                            </ul>
                                        </RecordFact>
                                    );
                                })}
                                {unrelated.length > 0 && (
                                    <p className="border-t py-3 text-sm text-muted-foreground first:border-t-0 first:pt-0">
                                        Nothing for {unrelated.join(', ')}.
                                    </p>
                                )}
                            </RecordFacts>
                        </PageSection>
                    )}
                </div>
                <CrudHubParticulars model={model} row={row} />
            </div>

            <ConfirmDialog
                open={confirm === 'delete'}
                onOpenChange={(open) => !open && setConfirm(null)}
                tone="destructive"
                title={`Delete this ${singular}?`}
                description={`“${title}” will be gone for good.`}
                confirmLabel="Delete"
                onConfirm={() => {
                    setConfirm(null);
                    remove.mutate();
                }}
            />
            <ConfirmDialog
                open={confirm !== null && confirm !== 'delete'}
                onOpenChange={(open) => !open && setConfirm(null)}
                tone={pickedAction?.destructive ? 'destructive' : 'default'}
                title={pickedAction?.title}
                description={pickedAction?.confirm ?? `This runs on “${title}”.`}
                confirmLabel={pickedAction?.title ?? 'Run'}
                onConfirm={() => {
                    if (confirm && confirm !== 'delete') runAction.mutate(confirm);
                    setConfirm(null);
                }}
            />
        </div>
    );
}
