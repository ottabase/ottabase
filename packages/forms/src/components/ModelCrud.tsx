// ============================================================
// @ottabase/forms - ModelCrud Component
// ============================================================
// Complete CRUD interface: the list stays on the page, and a record
// (read, edited or new) opens in a sheet beside it.
// ============================================================

import { getStableQuerySignal } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    ConfirmDialog,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    toast,
} from '@ottabase/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useFlashIds } from '../hooks/useFlashIds';
import { getServerErrorData, useFormRequest } from '../hooks/useFormRequest';
import type { CrudViewMode, ModelCrudProps } from '../types';
import { humanize, singularize } from '../utils/fieldLayout';
import { ModelDetail, recordTitle } from './ModelDetail';
import { ModelForm } from './ModelForm';
import { ModelTable } from './ModelTable';
import { LoadFailed, RecordSkeleton } from './parts';

interface PaginationResult<T> {
    data: T[];
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
}

/**
 * ModelCrud - Complete CRUD interface for a model
 *
 * Features:
 * - List with pagination, sorting, search
 * - A record opens in a sheet over its list: read it, edit it, delete it, or make a new one
 * - The row you changed is tinted for a moment when the sheet closes
 * - Leaving a form with changes asks first, and so does every delete
 * - Integrated with TanStack Query for caching
 */
export function ModelCrud<T extends Record<string, unknown>>({
    config,
    initialMode = 'list',
    initialRecordId,
    onCreate,
    onUpdate,
    onDelete,
    header,
    className,
    apiBasePath = '/api/ottaorm',
    perPage = 10,
    selectable = false,
}: ModelCrudProps<T>) {
    const queryClient = useQueryClient();
    const primaryKey = config.primaryKey || 'id';
    const apiPath = config.apiPath || `${apiBasePath}/${config.entity}`;
    const request = useFormRequest();

    // View state
    const [viewMode, setViewMode] = useState<CrudViewMode>(initialMode);
    const [selectedRecordId, setSelectedRecordId] = useState<string | number | null>(initialRecordId ?? null);
    // Opened straight on a record, the list waits until that record is closed
    const [showList, setShowList] = useState(initialMode === 'list');
    const { flashIds, flash } = useFlashIds();
    // The row to tint once the sheet is out of its way
    const touchedRef = useRef<string | null>(null);
    const dirtyRef = useRef(false);
    const [askDiscard, setAskDiscard] = useState(false);
    const [saves, setSaves] = useState(0);

    // Pagination & sorting state
    const [page, setPage] = useState(1);
    const [sortField, setSortField] = useState<string | undefined>(config.defaultSort);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(config.defaultSortDirection || 'asc');
    const [searchQuery, setSearchQuery] = useState('');
    const canSearch = Object.values(config.fields).some((field) => field.searchable);

    // Delete confirmation state
    const [deleteConfirm, setDeleteConfirm] = useState<T | null>(null);

    // Server-side field validation errors (from create/update mutations)
    const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});

    const displayName = config.displayName || humanize(singularize(config.entity));
    const displayNamePlural = config.displayNamePlural || humanize(config.entity);

    // Build query key
    const listQueryKey = [config.entity, 'list', { page, perPage, sortField, sortDirection, searchQuery }];
    const detailQueryKey = [config.entity, 'detail', selectedRecordId];
    const recordPath = useCallback((id: string | number) => `${apiPath}/${encodeURIComponent(String(id))}`, [apiPath]);

    // Fetch list
    const listQuery = useQuery<PaginationResult<T>>({
        queryKey: listQueryKey,
        // Said on the page, and still reported
        meta: { errorPresentation: 'inline' },
        queryFn: async (context) => {
            const signal = await getStableQuerySignal(context);
            const params = new URLSearchParams();
            params.set('page', String(page));
            params.set('perPage', String(perPage));
            if (sortField) {
                params.set('orderBy', sortField);
                params.set('orderDirection', sortDirection);
            }
            if (searchQuery) {
                params.set('search', searchQuery);
            }

            const data = await request<Record<string, unknown> | T[]>(`${apiPath}?${params}`, { signal });

            // Handle both paginated and simple array responses
            if (Array.isArray(data)) {
                return {
                    data,
                    total: data.length,
                    page: 1,
                    perPage: data.length,
                    totalPages: 1,
                    hasNextPage: false,
                    hasPrevPage: false,
                };
            }

            // Handle wrapped response { users: [...] } or { data: [...], pagination?: {...} } (OttaORM standard)
            const responseData = data as Record<string, unknown>;
            const items = responseData[config.entity] || responseData.data || data;
            if (Array.isArray(items)) {
                const pagination = responseData.pagination as Partial<PaginationResult<T>> | undefined;
                const total = (responseData.total as number | undefined) ?? pagination?.total ?? items.length;
                const page = (responseData.page as number | undefined) ?? pagination?.page ?? 1;
                const perPage = (responseData.perPage as number | undefined) ?? pagination?.perPage ?? items.length;
                const totalPages =
                    (responseData.totalPages as number | undefined) ??
                    pagination?.totalPages ??
                    Math.max(1, Math.ceil(total / perPage));
                return {
                    data: items,
                    total,
                    page,
                    perPage,
                    totalPages,
                    hasNextPage: (responseData.hasNextPage as boolean | undefined) ?? page < totalPages,
                    hasPrevPage: (responseData.hasPrevPage as boolean | undefined) ?? page > 1,
                };
            }

            return data as unknown as PaginationResult<T>;
        },
        enabled: showList,
        // The next page or search replaces the rows when it arrives, not before
        placeholderData: keepPreviousData,
    });

    // Fetch single record
    const detailQuery = useQuery<T>({
        queryKey: detailQueryKey,
        // Said on the page, and still reported
        meta: { errorPresentation: 'inline' },
        queryFn: async (context) => {
            const signal = await getStableQuerySignal(context);
            if (selectedRecordId === null) {
                throw new Error('Cannot fetch a record without an ID');
            }

            const data = await request<Record<string, unknown> | T>(recordPath(selectedRecordId), { signal });
            // Handle wrapped response
            const singularEntity = singularize(config.entity);
            const responseData = data as Record<string, unknown>;
            return (responseData[singularEntity] || responseData.data || data) as T;
        },
        enabled: (viewMode === 'detail' || viewMode === 'edit') && selectedRecordId !== null,
    });

    // Helper: parse server field errors from API responses
    // Supports { errors: { field: "msg" } } and OttaORM { fieldErrors: { field: ["msg"] } }
    const parseServerErrors = (body: Record<string, unknown>) => {
        const fieldErrors = body.errors || body.fieldErrors;
        if (fieldErrors && typeof fieldErrors === 'object' && !Array.isArray(fieldErrors)) {
            const parsed: Record<string, string> = {};
            for (const [key, val] of Object.entries(fieldErrors as Record<string, unknown>)) {
                parsed[key] = Array.isArray(val) ? val[0] : String(val);
            }
            if (Object.keys(parsed).length > 0) {
                setServerFieldErrors(parsed);
                return parsed;
            }
        }
        return null;
    };

    // Create mutation
    const createMutation = useMutation<T, Error, Partial<T>>({
        meta: { errorPresentation: 'local' },
        mutationFn: async (data) => {
            setServerFieldErrors({});
            try {
                const result = await request<Record<string, unknown> | T>(apiPath, {
                    method: 'POST',
                    body: data,
                });
                const singularEntity = singularize(config.entity);
                return (result as Record<string, T>)[singularEntity] || (result as { data?: T }).data || (result as T);
            } catch (error) {
                parseServerErrors(getServerErrorData(error));
                throw error;
            }
        },
        onSuccess: (record) => {
            setServerFieldErrors({});
            queryClient.invalidateQueries({ queryKey: [config.entity] });
            dirtyRef.current = false;
            setViewMode('detail');
            setSelectedRecordId(record[primaryKey] as string | number);
            touchedRef.current = String(record[primaryKey]);
            toast.success(`${displayName} created`);
            onCreate?.(record);
        },
    });

    // Update mutation
    const updateMutation = useMutation<T, Error, Partial<T>>({
        meta: { errorPresentation: 'local' },
        mutationFn: async (data) => {
            setServerFieldErrors({});
            try {
                if (selectedRecordId === null) {
                    throw new Error('Cannot update a record without an ID');
                }

                const result = await request<Record<string, unknown> | T>(recordPath(selectedRecordId), {
                    method: 'PATCH',
                    body: data,
                });
                const singularEntity = singularize(config.entity);
                return (result as Record<string, T>)[singularEntity] || (result as { data?: T }).data || (result as T);
            } catch (error) {
                parseServerErrors(getServerErrorData(error));
                throw error;
            }
        },
        onSuccess: (record) => {
            setServerFieldErrors({});
            queryClient.invalidateQueries({ queryKey: [config.entity] });
            dirtyRef.current = false;
            setSaves((count) => count + 1);
            setViewMode('detail');
            touchedRef.current = String(record[primaryKey] ?? selectedRecordId);
            toast.success('Saved');
            onUpdate?.(record);
        },
    });

    // Delete mutation
    const deleteMutation = useMutation<void, Error, string | number>({
        meta: { errorPresentation: 'local' },
        mutationFn: async (id) => {
            await request<void>(recordPath(id), {
                method: 'DELETE',
            });
        },
        onSuccess: (_, id) => {
            queryClient.invalidateQueries({ queryKey: [config.entity] });
            setViewMode('list');
            setShowList(true);
            setSelectedRecordId(null);
            toast.success(`${displayName} deleted`);
            onDelete?.(id);
        },
        onError: (error) => toast.error(error.message || 'It was not deleted'),
    });

    // Handlers
    const handleView = useCallback(
        (record: T) => {
            setSelectedRecordId(record[primaryKey] as string | number);
            setViewMode('detail');
        },
        [primaryKey],
    );

    const handleEdit = useCallback(
        (record: T) => {
            setSelectedRecordId(record[primaryKey] as string | number);
            setViewMode('edit');
        },
        [primaryKey],
    );

    const handleDelete = useCallback((record: T) => {
        setDeleteConfirm(record);
    }, []);

    const confirmDelete = useCallback(() => {
        if (deleteConfirm) {
            deleteMutation.mutate(deleteConfirm[primaryKey] as string | number);
            setDeleteConfirm(null);
        }
    }, [deleteConfirm, primaryKey, deleteMutation]);

    const handleCreate = useCallback(() => {
        setSelectedRecordId(null);
        setServerFieldErrors({});
        setViewMode('create');
    }, []);

    const handleClose = useCallback(() => {
        dirtyRef.current = false;
        setAskDiscard(false);
        setServerFieldErrors({});
        setViewMode('list');
        setShowList(true);
        if (touchedRef.current) flash(touchedRef.current);
        touchedRef.current = null;
    }, [flash]);
    // Every way out of the sheet (its cross, Escape, a press outside, Cancel) comes through here
    const requestClose = useCallback(() => {
        if (dirtyRef.current) setAskDiscard(true);
        else handleClose();
    }, [handleClose]);
    const handleDirtyChange = useCallback((dirty: boolean) => {
        dirtyRef.current = dirty;
    }, []);

    const handleServerErrorClear = useCallback((field: string) => {
        setServerFieldErrors((current) => {
            if (!(field in current)) return current;
            const { [field]: _removed, ...remaining } = current;
            return remaining;
        });
    }, []);

    const handleSortChange = useCallback((field: string, direction: 'asc' | 'desc') => {
        setSortField(field);
        setSortDirection(direction);
        setPage(1);
    }, []);

    const handleSearch = useCallback((query: string) => {
        setSearchQuery(query);
        setPage(1);
    }, []);

    const isOpen = viewMode !== 'list';
    const record = selectedRecordId === null ? undefined : detailQuery.data;

    return (
        <div className={cn('flex flex-col gap-6', className)}>
            {header}

            {/* A list that did not load is not an empty list */}
            {showList &&
                (listQuery.error && !listQuery.data ? (
                    <LoadFailed
                        what={`The ${displayNamePlural.toLowerCase()}`}
                        error={listQuery.error}
                        onRetry={() => void listQuery.refetch()}
                    />
                ) : (
                    <ModelTable
                        config={config}
                        data={listQuery.data?.data}
                        isLoading={listQuery.isLoading}
                        isFetching={listQuery.isFetching && !listQuery.isLoading}
                        flashRowIds={flashIds}
                        total={listQuery.data?.total}
                        page={page}
                        perPage={perPage}
                        onPageChange={setPage}
                        onRowClick={handleView}
                        onView={handleView}
                        onEdit={handleEdit}
                        onDelete={handleDelete}
                        onCreate={handleCreate}
                        onSortChange={handleSortChange}
                        sortField={sortField}
                        sortDirection={sortDirection}
                        // Without a searchable field the server ignores the words and lists everything
                        onSearch={canSearch ? handleSearch : undefined}
                        selectable={selectable}
                    />
                ))}

            <Sheet open={isOpen} onOpenChange={(open) => !open && requestClose()}>
                <SheetContent className="gap-0 p-0 sm:max-w-[640px]">
                    <SheetHeader className="min-h-[3.5625rem] flex-row items-center gap-3 space-y-0 border-b py-3 pl-6 pr-14 text-left">
                        <div className="min-w-0 flex-1">
                            <SheetTitle className="truncate">
                                {viewMode === 'create'
                                    ? `New ${displayName.toLowerCase()}`
                                    : record
                                      ? recordTitle(record, config)
                                      : displayName}
                            </SheetTitle>
                            <SheetDescription className="sr-only">
                                {viewMode === 'create'
                                    ? `Fill in the form to add it to ${displayNamePlural.toLowerCase()}.`
                                    : `One of the ${displayNamePlural.toLowerCase()}.`}
                            </SheetDescription>
                        </div>
                        {viewMode === 'detail' && record && (
                            <>
                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Delete"
                                    onClick={() => setDeleteConfirm(record)}
                                >
                                    <Trash2 className="draw-line" />
                                </Button>
                                <Button size="sm" onClick={() => setViewMode('edit')}>
                                    <Pencil className="draw-line" />
                                    Edit
                                </Button>
                            </>
                        )}
                    </SheetHeader>
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-6">
                        {viewMode === 'create' ? (
                            <ModelForm
                                config={config}
                                mode="create"
                                hideHeader
                                onSubmit={async (data) => {
                                    await createMutation.mutateAsync(data);
                                }}
                                onCancel={requestClose}
                                isLoading={createMutation.isPending}
                                apiBasePath={apiBasePath}
                                serverErrors={serverFieldErrors}
                                onServerErrorClear={handleServerErrorClear}
                                onDirtyChange={handleDirtyChange}
                                submitLabel={`Create ${displayName.toLowerCase()}`}
                            />
                        ) : record && viewMode === 'edit' ? (
                            <ModelForm
                                config={config}
                                mode="edit"
                                hideHeader
                                className="pb-6"
                                initialData={record}
                                onSubmit={async (data) => {
                                    await updateMutation.mutateAsync(data);
                                }}
                                onCancel={requestClose}
                                isLoading={updateMutation.isPending}
                                apiBasePath={apiBasePath}
                                serverErrors={serverFieldErrors}
                                onServerErrorClear={handleServerErrorClear}
                                onDirtyChange={handleDirtyChange}
                                cleanKey={saves}
                            />
                        ) : record ? (
                            <ModelDetail config={config} data={record} hideHeader className="pb-6" />
                        ) : detailQuery.error ? (
                            <LoadFailed
                                what={`The ${displayName.toLowerCase()}`}
                                error={detailQuery.error}
                                onRetry={() => void detailQuery.refetch()}
                                retrying={detailQuery.isFetching}
                            />
                        ) : isOpen ? (
                            <RecordSkeleton />
                        ) : null}
                    </div>
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={askDiscard}
                onOpenChange={setAskDiscard}
                tone="unsaved-changes"
                onConfirm={handleClose}
            />
            <ConfirmDialog
                open={deleteConfirm !== null}
                onOpenChange={(open) => !open && setDeleteConfirm(null)}
                tone="destructive"
                title={`Delete this ${displayName.toLowerCase()}?`}
                description={
                    deleteConfirm ? `“${recordTitle(deleteConfirm, config)}” will be gone for good.` : undefined
                }
                confirmLabel="Delete"
                onConfirm={confirmDelete}
            />
        </div>
    );
}

export default ModelCrud;
