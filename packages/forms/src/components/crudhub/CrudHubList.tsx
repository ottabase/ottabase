// ============================================================
// @ottabase/forms - CrudHub list view
// ============================================================
// Server-paged table over /api/admin/crudhub/{model}: search on the
// model's search field, column menu, row actions (model actions,
// View, Edit, Copy ID, Delete), the rows on screen stay while the next
// ones load, 5..100 rows per page, remembered preferences per model.
// ============================================================

import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import { getStableQuerySignal } from '@ottabase/ottaorm/client';
import { Button, cn, ConfirmDialog, toast, useClipboard } from '@ottabase/ui';
import type {
    DataTableAction,
    DataTableBulkAction,
    DataTableColumnDef,
    DataTablePaginationState,
} from '@ottabase/ui-datatable';
import { useDataTable } from '@ottabase/ui-datatable';
import { actionsColumn, createColumns, DataTable, selectColumn } from '@ottabase/ui-datatable/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFlashIds } from '../../hooks/useFlashIds';
import { useFormRequest } from '../../hooks/useFormRequest';
import { fieldLabel, isSystemField } from '../../utils/fieldLayout';
import { LoadFailed } from '../parts';
import {
    CRUDHUB_API,
    CRUDHUB_PATH,
    crudHubPaths,
    fillRouteTokens,
    readRemembered,
    rowTitle,
    writeRemembered,
    type CrudHubNavigate,
    type RememberedListState,
} from './useCrudHub';
import { CrudHubCell } from './CrudHubCell';

export const CRUDHUB_PAGE_SIZES = [5, 10, 20, 50, 100];
type Row = Record<string, unknown> & { __actions?: string[] };

export interface CrudHubListState {
    page: number;
    search: string;
    perPage?: number;
    sort?: { column: string; direction: 'asc' | 'desc' } | null;
}

export interface CrudHubListProps {
    model: CrudHubModelDescriptor;
    /** URL-backed state: page and search always, sort/perPage when the URL carries them. */
    state: CrudHubListState;
    onStateChange: (patch: Partial<CrudHubListState>) => void;
    onNavigate: CrudHubNavigate;
    /** Server-side write permission, as the directory reported it. */
    canWrite?: boolean;
    /** `false` when the host shows its own way to make a record, in its page head for one. Default true. */
    newButton?: boolean;
    basePath?: string;
    apiBasePath?: string;
    className?: string;
}

/**
 * Effective page size and sort: the URL wins over remembered preferences, which win over the
 * model's defaults. `sort: null` is an explicit "no sort" and is honoured at every level.
 */
export function resolveListPrefs(
    state: Pick<CrudHubListState, 'perPage' | 'sort'>,
    remembered: RememberedListState,
    model: Pick<CrudHubModelDescriptor, 'defaultSort' | 'defaultSortDirection'>,
): { perPage: number; sort: { column: string; direction: 'asc' | 'desc' } | null } {
    const perPage = state.perPage ?? remembered.perPage ?? 10;
    const sort =
        state.sort !== undefined
            ? state.sort
            : remembered.sort !== undefined
              ? remembered.sort
              : model.defaultSort
                ? { column: model.defaultSort, direction: model.defaultSortDirection ?? 'asc' }
                : null;
    return { perPage, sort };
}

/**
 * What the caller may do from the hub. `readOnly` blocks generic create/edit/delete only; declared
 * actions and a custom `routes.edit` page stay available to anyone who may write.
 */
export function crudHubAbilities(model: Pick<CrudHubModelDescriptor, 'readOnly' | 'routes'>, canWrite: boolean) {
    const generic = canWrite && !model.readOnly;
    return {
        create: generic,
        remove: generic,
        edit: model.routes?.edit ? canWrite : generic,
        actions: canWrite,
    };
}

interface ListResponse {
    data: Row[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

/**
 * The columns a list has, in order. The model's `listFields` when it names them; otherwise what a row is called comes
 * first and its id last, and who and where it belongs to starts hidden (the View menu brings it back).
 */
export function listColumns(
    model: Pick<CrudHubModelDescriptor, 'listFields' | 'fields' | 'titleField' | 'searchField' | 'primaryKey'>,
): Array<{ key: string; hidden: boolean }> {
    if (model.listFields) return model.listFields.map((key) => ({ key, hidden: false }));
    const lead = model.titleField ?? model.searchField;
    const rank = (key: string) => (key === lead ? 0 : key === model.primaryKey ? 2 : 1);
    return Object.entries(model.fields)
        .filter(([, field]) => field.tableConfig?.visible !== false)
        .sort(
            ([a, fa], [b, fb]) => rank(a) - rank(b) || (fa.tableConfig?.order ?? 999) - (fb.tableConfig?.order ?? 999),
        )
        .map(([key, field]) => ({
            key,
            hidden: isSystemField(key, field) && key !== model.primaryKey && key !== 'createdAt',
        }));
}

export function CrudHubList({
    model,
    state,
    onStateChange,
    onNavigate,
    canWrite = true,
    newButton = true,
    basePath = CRUDHUB_PATH,
    apiBasePath = CRUDHUB_API,
    className,
}: CrudHubListProps) {
    const request = useFormRequest();
    const queryClient = useQueryClient();
    const paths = crudHubPaths(model.entity, basePath);
    const apiPath = `${apiBasePath}/${encodeURIComponent(model.entity)}`;
    const pk = model.primaryKey;
    const can = crudHubAbilities(model, canWrite);

    // URL wins over storage, storage over model defaults.
    const remembered = useMemo(() => readRemembered(model.entity), [model.entity]);
    const { perPage, sort } = resolveListPrefs(state, remembered, model);

    const [searchInput, setSearchInput] = useState(state.search);
    useEffect(() => setSearchInput(state.search), [state.search]);
    // Debounced server search (400ms)
    useEffect(() => {
        if (searchInput === state.search) return;
        const t = setTimeout(() => onStateChange({ search: searchInput, page: 1 }), 400);
        return () => clearTimeout(t);
    }, [searchInput, state.search, onStateChange]);

    const { flashIds, flash } = useFlashIds();
    const { copy } = useClipboard();
    const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
    const [actionTarget, setActionTarget] = useState<{ key: string; rows: Row[] } | null>(null);

    // ── Data ────────────────────────────────────────────────
    const queryKey = ['crudhub', model.entity, 'list', { page: state.page, perPage, sort, search: state.search }];
    const list = useQuery<ListResponse>({
        queryKey,
        queryFn: async (context) => {
            const params = new URLSearchParams({ page: String(state.page), perPage: String(perPage) });
            if (sort) {
                params.set('orderBy', sort.column);
                params.set('orderDirection', sort.direction);
            }
            if (state.search) params.set('search', state.search);
            return request<ListResponse>(`${apiPath}?${params}`, { signal: await getStableQuerySignal(context) });
        },
        placeholderData: keepPreviousData,
        meta: { errorPresentation: 'local' },
    });
    const rows = list.data?.data ?? [];
    const total = list.data?.pagination.total ?? 0;
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crudhub', model.entity] });

    // ── Mutations ───────────────────────────────────────────
    const remove = useMutation({
        meta: { errorPresentation: 'local' },
        mutationFn: (id: string) => request(`${apiPath}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
        onSuccess: () => {
            toast.success(`${model.displayName} deleted`);
            invalidate();
        },
        onError: (error: Error) => toast.error(error.message || 'It was not deleted'),
    });

    const runAction = useMutation({
        meta: { errorPresentation: 'local' },
        mutationFn: async ({ key, rows: targets }: { key: string; rows: Row[] }) => {
            const results = await Promise.allSettled(
                targets.map((row) =>
                    request(`${apiPath}/${encodeURIComponent(String(row[pk]))}/actions/${key}`, { method: 'POST' }),
                ),
            );
            return {
                done: results.filter((r) => r.status === 'fulfilled').length,
                failed: results.length - results.filter((r) => r.status === 'fulfilled').length,
                targets,
            };
        },
        onSuccess: ({ done, failed, targets }, { key }) => {
            const title = model.actions.find((a) => a.key === key)?.title ?? key;
            if (targets.length === 1) {
                if (failed) toast.error(`${title}: it did not work`);
                else toast.success(`${title}: done`);
            } else {
                toast[failed ? 'warning' : 'success'](`${title}: ${done} done${failed ? `, ${failed} failed` : ''}`);
            }
            targets.forEach((row) => flash(String(row[pk])));
            invalidate();
        },
    });

    const copyId = useCallback(
        async (row: Row) => {
            const id = String(row[pk]);
            if (await copy(`${model.entity}:${id}`)) {
                toast.success(`Copied ${model.entity}:${id}`);
                flash(id);
            } else {
                toast.error('Clipboard is not available');
            }
        },
        [model.entity, pk, flash, copy],
    );

    const viewPath = (row: Row) =>
        (model.routes?.view && fillRouteTokens(model.routes.view, row)) || paths.view(String(row[pk]));
    const editPath = (row: Row) =>
        (model.routes?.edit && fillRouteTokens(model.routes.edit, row)) || paths.edit(String(row[pk]));

    const startAction = (key: string, targets: Row[]) => {
        const action = model.actions.find((a) => a.key === key);
        if (!action) return;
        if (action.confirm || action.destructive) setActionTarget({ key, rows: targets });
        else runAction.mutate({ key, rows: targets });
    };

    // ── Columns ─────────────────────────────────────────────
    const columns = useMemo(() => {
        // A model with no title field still has one column worth opening the record from
        const lead = model.titleField ?? model.searchField;
        const defs: DataTableColumnDef<Row>[] = listColumns(model).map(({ key, hidden }) => {
            const field = model.fields[key];
            const number = ['number', 'integer', 'float'].includes(field?.type ?? '');
            return {
                key,
                header: fieldLabel(key, field),
                sortable: field?.sortable ?? false,
                width: field?.tableConfig?.colWidth,
                align: number ? 'right' : undefined,
                visible: remembered.columns?.[key] ?? !hidden,
                cell: ({ row, value }) => (
                    <CrudHubCell
                        entity={model.entity}
                        fieldKey={key}
                        field={field}
                        value={value}
                        row={row}
                        titleHref={key === lead ? paths.view(String(row[pk])) : undefined}
                        editHref={key === lead && can.edit ? editPath(row) : undefined}
                        onNavigate={onNavigate}
                        onCopy={() => copyId(row)}
                    />
                ),
            };
        });

        const rowActions: DataTableAction<Row>[] = [
            ...model.actions.map((action) => ({
                label: action.title,
                icon: Play,
                variant: action.destructive ? ('destructive' as const) : ('default' as const),
                hidden: (row: Row) =>
                    !can.actions || (Array.isArray(row.__actions) && !row.__actions.includes(action.key)),
                onClick: (row: Row) => startAction(action.key, [row]),
            })),
            {
                label: model.routes?.view ? 'Open its page' : 'View',
                icon: Eye,
                separator: model.actions.length > 0,
                onClick: (row) => onNavigate(viewPath(row)),
            },
            { label: 'Edit', icon: Pencil, hidden: () => !can.edit, onClick: (row) => onNavigate(editPath(row)) },
            { label: 'Copy ID', icon: Copy, separator: true, onClick: (row) => void copyId(row) },
            {
                label: 'Delete',
                icon: Trash2,
                variant: 'destructive',
                separator: true,
                hidden: () => !can.remove,
                onClick: (row) => setDeleteTarget(row),
            },
        ];

        const cols = [
            ...(can.actions && model.actions.some((a) => a.bulk) ? [selectColumn<Row>()] : []),
            ...createColumns<Row>(defs),
            actionsColumn<Row>(rowActions, { header: '' }),
        ];
        return cols;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers are stable per model
    }, [model, can.actions, can.edit, can.remove, remembered.columns, onNavigate, copyId, pk]);

    const pagination = useMemo<DataTablePaginationState>(
        () => ({ page: state.page, perPage, total }),
        [state.page, perPage, total],
    );

    const { table, clearSelection } = useDataTable<Row>({
        data: rows,
        columns,
        getRowId: (row) => String(row[pk] ?? ''),
        enableRowSelection: can.actions && model.actions.some((a) => a.bulk),
        manualSorting: true,
        manualPagination: true,
        manualFiltering: true,
        sorting: sort,
        onSortingChange: (next) => {
            writeRemembered(model.entity, { sort: next });
            onStateChange({ sort: next, page: 1 });
        },
        pagination,
        onPaginationChange: (next) => {
            if (next.perPage !== perPage) writeRemembered(model.entity, { perPage: next.perPage });
            onStateChange({ page: next.page, perPage: next.perPage });
        },
        rowCount: total,
    });

    // Persist column visibility whenever it changes.
    const visibility = table.getState().columnVisibility;
    useEffect(() => {
        if (Object.keys(visibility).length > 0) writeRemembered(model.entity, { columns: visibility });
    }, [visibility, model.entity]);

    const bulkActions: DataTableBulkAction<Row>[] = model.actions
        .filter((a) => a.bulk)
        .map((a) => ({
            label: a.title,
            icon: Play,
            variant: a.destructive ? 'destructive' : 'outline',
            onClick: (selected) => {
                startAction(a.key, selected);
                clearSelection();
            },
        }));

    const searchable = Boolean(model.searchField);
    const plural = model.displayNamePlural.toLowerCase();
    const singular = model.displayName.toLowerCase();
    const newRecord = can.create ? (
        <Button onClick={() => onNavigate(paths.create)}>
            <Plus className="draw-line" />
            New {singular}
        </Button>
    ) : undefined;

    if (list.isError && !list.data) {
        return (
            <LoadFailed
                what={`The ${model.displayNamePlural.toLowerCase()}`}
                error={list.error}
                onRetry={() => void list.refetch()}
            />
        );
    }

    return (
        <div className={cn('flex min-w-0 flex-col gap-4', className)}>
            {list.isError && (
                <LoadFailed
                    what="The latest rows"
                    error={list.error}
                    retrying={list.isFetching}
                    onRetry={() => void list.refetch()}
                />
            )}
            <DataTable
                table={table}
                isLoading={list.isPending}
                isFetching={list.isFetching && !list.isPending}
                flashRowIds={flashIds}
                emptyMessage={state.search ? `No ${plural} match “${state.search}”` : `No ${plural} yet`}
                emptyDescription={state.search || !can.create ? undefined : `Add the first one and it shows up here.`}
                emptyAction={state.search ? undefined : newRecord}
                // The row and its name lead to the same place; a model's own page is in the row's menu
                onRowClick={(row) => onNavigate(paths.view(String(row[pk])))}
                showSearch={searchable}
                searchValue={searchable ? searchInput : undefined}
                onSearchChange={searchable ? setSearchInput : undefined}
                searchPlaceholder={
                    model.searchField
                        ? `Search by ${fieldLabel(model.searchField, model.fields[model.searchField]).toLowerCase()}`
                        : undefined
                }
                toolbarRight={newButton ? newRecord : undefined}
                compact={remembered.compact}
                onCompactChange={(compact) => writeRemembered(model.entity, { compact })}
                bulkActions={bulkActions.length ? bulkActions : undefined}
                pagination={pagination}
                onPaginationChange={(next) => {
                    if (next.perPage !== perPage) writeRemembered(model.entity, { perPage: next.perPage });
                    onStateChange({ page: next.page, perPage: next.perPage });
                }}
                pageSizeOptions={CRUDHUB_PAGE_SIZES}
                showPagination
            />

            <ConfirmDialog
                open={deleteTarget !== null}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                tone="destructive"
                title={`Delete this ${singular}?`}
                description={deleteTarget ? `“${rowTitle(model, deleteTarget)}” will be gone for good.` : undefined}
                confirmLabel="Delete"
                onConfirm={() => {
                    if (deleteTarget) remove.mutate(String(deleteTarget[pk]));
                    setDeleteTarget(null);
                }}
            />

            <ConfirmDialog
                open={actionTarget !== null}
                onOpenChange={(open) => !open && setActionTarget(null)}
                tone={model.actions.find((a) => a.key === actionTarget?.key)?.destructive ? 'destructive' : 'default'}
                title={model.actions.find((a) => a.key === actionTarget?.key)?.title}
                description={
                    model.actions.find((a) => a.key === actionTarget?.key)?.confirm ??
                    `This runs on ${actionTarget?.rows.length === 1 ? `one ${singular}` : `${actionTarget?.rows.length ?? 0} ${plural}`}.`
                }
                confirmLabel={model.actions.find((a) => a.key === actionTarget?.key)?.title ?? 'Run'}
                onConfirm={() => {
                    if (actionTarget) runAction.mutate(actionTarget);
                    setActionTarget(null);
                }}
            />
        </div>
    );
}
