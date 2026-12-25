// ============================================================
// @ottabase/forms - CrudHub create / edit page
// ============================================================
// ModelForm from the server descriptor, under a head that says which
// record this is and leads back to it. Save is dirty-gated. After a
// create the host is told to replace the URL with the edit page; the new
// row is primed in the query cache, so the edit form appears without a
// reload or a refetch flash. Leaving dirty asks first: through the host
// (onDirtyChange + a router blocker) or, without one, on Cancel only.
// ============================================================

import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import { getStableQuerySignal } from '@ottabase/ottaorm/client';
import { cn, ConfirmDialog, PageHeader, Skeleton, toast } from '@ottabase/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getServerErrorData, useFormRequest } from '../../hooks/useFormRequest';
import { ModelForm } from '../ModelForm';
import { LoadFailed, RecordSkeleton } from '../parts';
import { CrudHubParticulars, HubLink, RECORD_COLUMNS, relatedLabel } from './CrudHubDetail';
import { CRUDHUB_API, CRUDHUB_PATH, crudHubPaths, useCrudHubModelConfig, type CrudHubNavigate } from './useCrudHub';

export interface CrudHubFormProps {
    model: CrudHubModelDescriptor;
    /** Undefined = create. */
    id?: string;
    onNavigate: CrudHubNavigate;
    /** Where "Cancel" and a confirmed discard go. */
    backPath?: string;
    basePath?: string;
    apiBasePath?: string;
    className?: string;
    /**
     * The host guards navigation itself (a router blocker covering links, Back and reload). When
     * set, the built-in Cancel confirm is skipped, and the form reports clean right before its own
     * post-create navigation so the blocker lets it through.
     */
    onDirtyChange?: (dirty: boolean) => void;
    /** What the record is called, once it is here; "New category" for one that is not made yet. */
    onName?: (name: string | null) => void;
}

export function CrudHubForm({
    model,
    id,
    onNavigate,
    backPath,
    basePath = CRUDHUB_PATH,
    apiBasePath = CRUDHUB_API,
    className,
    onDirtyChange,
    onName,
}: CrudHubFormProps) {
    const request = useFormRequest();
    const queryClient = useQueryClient();
    const paths = crudHubPaths(model.entity, basePath);
    const fullConfig = useCrudHubModelConfig(model, apiBasePath)!;
    const apiPath = `${apiBasePath}/${encodeURIComponent(model.entity)}`;
    const pk = model.primaryKey;
    const singular = model.displayName.toLowerCase();
    // The id stands beside the form with the rest of what the system keeps, so it is not a field in it
    const config = useMemo(() => {
        const idField = fullConfig.fields[pk];
        if (!idField || idField.editable !== false) return fullConfig;
        return {
            ...fullConfig,
            fields: {
                ...fullConfig.fields,
                [pk]: { ...idField, formConfig: { ...idField.formConfig, visible: false } },
            },
        };
    }, [fullConfig, pk]);

    // After a create the component keeps rendering the same form in edit mode for the new id.
    const [recordId, setRecordId] = useState<string | undefined>(id);
    useEffect(() => setRecordId(id), [id]);
    const [cleanKey, setCleanKey] = useState(0);
    const [dirty, setDirty] = useState(false);
    const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
    const [leaveTo, setLeaveTo] = useState<string | null>(null);
    const createdRef = useRef<Record<string, unknown> | null>(null);

    const record = useQuery<Record<string, unknown>>({
        queryKey: ['crudhub', model.entity, 'detail', recordId],
        queryFn: async (context) =>
            request(`${apiPath}/${encodeURIComponent(recordId!)}`, { signal: await getStableQuerySignal(context) }),
        enabled: Boolean(recordId) && !createdRef.current,
        meta: { errorPresentation: 'local' },
    });

    const parseErrors = (error: unknown) => {
        const body = getServerErrorData(error);
        const fieldErrors = (body.errors || body.fieldErrors) as Record<string, unknown> | undefined;
        if (fieldErrors && typeof fieldErrors === 'object') {
            const parsed: Record<string, string> = {};
            for (const [k, v] of Object.entries(fieldErrors)) parsed[k] = Array.isArray(v) ? String(v[0]) : String(v);
            setServerErrors(parsed);
        }
    };

    const save = useMutation<Record<string, unknown>, Error, Record<string, unknown>>({
        meta: { errorPresentation: 'local' },
        mutationFn: async (data) => {
            setServerErrors({});
            try {
                return recordId
                    ? await request(`${apiPath}/${encodeURIComponent(recordId)}`, { method: 'PATCH', body: data })
                    : await request(apiPath, { method: 'POST', body: data });
            } catch (error) {
                parseErrors(error);
                throw error;
            }
        },
        onSuccess: (saved) => {
            queryClient.invalidateQueries({ queryKey: ['crudhub', model.entity] });
            setCleanKey((k) => k + 1);
            if (!recordId) {
                const newId = String(saved[pk]);
                createdRef.current = saved;
                setRecordId(newId);
                queryClient.setQueryData(['crudhub', model.entity, 'detail', newId], saved);
                // Silent URL switch to the edit page; further saves are updates.
                onDirtyChange?.(false);
                onNavigate(paths.edit(newId), { replace: true });
                toast.success(`${model.displayName} created`, { description: 'Keep editing, or go back to the list.' });
            } else {
                toast.success('Saved');
            }
        },
    });

    const guardedNavigate = useCallback(
        (path: string) => {
            if (dirty && !onDirtyChange) setLeaveTo(path);
            else onNavigate(path);
        },
        [dirty, onDirtyChange, onNavigate],
    );

    const target = backPath ?? (recordId ? paths.view(recordId) : paths.list);
    const initialData = recordId ? (createdRef.current ?? record.data) : undefined;

    const name = initialData ? relatedLabel(initialData, model) : '';
    const called = recordId ? name || null : `New ${singular}`;
    useEffect(() => onName?.(called), [called, onName]);
    const head = (
        <PageHeader
            title={recordId ? `Edit ${singular}` : `New ${singular}`}
            description={
                recordId ? (
                    <HubLink href={paths.view(recordId)} onNavigate={guardedNavigate}>
                        {name || recordId}
                    </HubLink>
                ) : (
                    model.description
                )
            }
        />
    );

    // A form is ready to type in: the first thing asked has the caret
    const formRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!recordId) formRef.current?.querySelector<HTMLElement>('input:not([type=hidden]), textarea')?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the page opens
    }, []);

    if (recordId && !initialData) {
        return (
            <div className={cn('flex flex-col gap-8', className)}>
                {record.isPending ? (
                    <>
                        <div className="flex flex-col gap-3">
                            <Skeleton className="h-8 w-56 max-w-full" />
                            <Skeleton className="h-4 w-40" />
                        </div>
                        <RecordSkeleton rows={5} />
                    </>
                ) : (
                    <>
                        {head}
                        <LoadFailed
                            what={`The ${singular}`}
                            error={record.error}
                            retrying={record.isFetching}
                            fallback="It may have been deleted, or the link is wrong."
                            onRetry={() => void record.refetch()}
                        />
                    </>
                )}
            </div>
        );
    }

    return (
        <div className={cn('flex flex-col gap-8', className)}>
            {head}
            <div ref={formRef} className={recordId ? RECORD_COLUMNS : 'max-w-2xl'}>
                <div className="min-w-0 max-w-2xl border-t pt-8">
                    <ModelForm
                        // Remount when switching from create to edit so initial values take effect.
                        key={recordId ?? 'new'}
                        config={config}
                        mode={recordId ? 'edit' : 'create'}
                        initialData={initialData}
                        apiBasePath={apiBasePath}
                        onSubmit={async (data) => {
                            await save.mutateAsync(data as Record<string, unknown>);
                        }}
                        onCancel={() => guardedNavigate(target)}
                        isLoading={save.isPending}
                        serverErrors={serverErrors}
                        onServerErrorClear={(field) =>
                            setServerErrors((prev) => {
                                const { [field]: _omit, ...rest } = prev;
                                return rest;
                            })
                        }
                        onDirtyChange={(next) => {
                            setDirty(next);
                            onDirtyChange?.(next);
                        }}
                        submitLabel={recordId ? 'Save changes' : `Create ${singular}`}
                        hideHeader
                        cleanKey={cleanKey}
                    />
                </div>
                {recordId && initialData && <CrudHubParticulars model={model} row={initialData} />}
            </div>
            <ConfirmDialog
                open={leaveTo !== null}
                onOpenChange={(open) => !open && setLeaveTo(null)}
                tone="unsaved-changes"
                onConfirm={() => {
                    const path = leaveTo;
                    setLeaveTo(null);
                    if (path) onNavigate(path);
                }}
            />
        </div>
    );
}
