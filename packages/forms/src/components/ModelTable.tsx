// ============================================================
// @ottabase/forms - ModelTable Component
// ============================================================
// Auto-generated list/table view powered by @ottabase/ui-datatable
// Converts OttaORM model metadata into DataTable columns automatically
// ============================================================

import type {
    DataTableAction,
    DataTableColumnDef,
    DataTablePaginationState,
    DataTableSortingState,
} from '@ottabase/ui-datatable';
import { Button, useDebouncedValue } from '@ottabase/ui';
import { useDataTable } from '@ottabase/ui-datatable';
import { actionsColumn, createColumns, DataTable, selectColumn } from '@ottabase/ui-datatable/react';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModelTableProps } from '../types';
import { fieldLabel, humanize, singularize, type FieldEntry } from '../utils/fieldLayout';
import { CrudHubCell } from './crudhub/CrudHubCell';

/**
 * ModelTable — auto-generated table/list view for model records.
 *
 * Built on `@ottabase/ui-datatable`. Converts OttaORM model field metadata into
 * DataTable column definitions, providing sorting, pagination, row selection,
 * search, and row actions out of the box.
 */
export function ModelTable<T extends Record<string, unknown>>({
    config,
    data = [],
    isLoading = false,
    isFetching = false,
    flashRowIds,
    total,
    page = 1,
    perPage = 10,
    onPageChange,
    onRowClick,
    onView,
    onEdit,
    onDelete,
    onCreate,
    onSortChange,
    sortField,
    sortDirection = 'asc',
    onSearch,
    searchPlaceholder,
    selectable = false,
    onSelectionChange,
    className,
    emptyMessage,
}: ModelTableProps<T>) {
    const [searchQuery, setSearchQuery] = useState('');
    // One request for a word, not one for each of its letters
    const settledQuery = useDebouncedValue(searchQuery, 300);
    const lastQuery = useRef('');
    useEffect(() => {
        if (settledQuery === lastQuery.current) return;
        lastQuery.current = settledQuery;
        onSearch?.(settledQuery);
    }, [settledQuery, onSearch]);

    const primaryKey = config.primaryKey || 'id';
    const displayName = config.displayName || humanize(singularize(config.entity));
    const displayNamePlural = config.displayNamePlural || config.entity;

    // ── Convert model fields to DataTable column defs ────────

    const dataColumns = useMemo(() => {
        const fields: FieldEntry[] = [];

        for (const [key, field] of Object.entries(config.fields)) {
            if (field.tableConfig?.visible === false) continue;
            fields.push({ key, field, order: field.tableConfig?.order ?? 999 });
        }

        fields.sort((a, b) => a.order - b.order);

        return createColumns<T>(
            fields.map(({ key, field }) => {
                const col: DataTableColumnDef<T> = {
                    key: key as string & keyof T,
                    header: fieldLabel(key, field),
                    sortable: field.sortable ?? false,
                    filterable: field.filterable ?? false,
                    width: field.tableConfig?.colWidth,
                    align: field.type === 'number' ? 'right' : undefined,
                    // The id is one press away under View; the name of the thing is what a list is read by
                    visible: key !== primaryKey || fields.length === 1,
                };

                // A format only the table knows how to draw stays with it; every other value looks as it does in CrudHub
                const format = field.tableConfig?.format;
                if (format === 'currency') {
                    col.format = format;
                } else {
                    col.cell = ({ row, value }) => (
                        <CrudHubCell
                            entity={config.entity}
                            fieldKey={key}
                            field={field}
                            value={value}
                            row={row}
                            onCopy={(text) => void navigator.clipboard?.writeText(text)}
                        />
                    );
                }

                return col;
            }),
        );
    }, [config.entity, config.fields, primaryKey]);

    // ── Build row actions column ─────────────────────────────

    const hasActions = !!(onView || onEdit || onDelete);

    const actionsDef = useMemo(() => {
        if (!hasActions) return null;

        const actions: DataTableAction<T>[] = [];
        if (onView) actions.push({ label: 'View', icon: Eye, onClick: (row) => onView(row) });
        if (onEdit) actions.push({ label: 'Edit', icon: Pencil, onClick: (row) => onEdit(row) });
        if (onDelete) {
            actions.push({
                label: 'Delete',
                icon: Trash2,
                variant: 'destructive',
                separator: true,
                onClick: (row) => onDelete(row),
            });
        }

        return actionsColumn<T>(actions, { header: 'Actions' });
    }, [hasActions, onView, onEdit, onDelete]);

    // ── Assemble final columns ───────────────────────────────

    const columns = useMemo(() => {
        const cols = [...(selectable ? [selectColumn<T>()] : []), ...dataColumns];
        if (actionsDef) cols.push(actionsDef);
        return cols;
    }, [selectable, dataColumns, actionsDef]);

    // ── Sorting state bridge ─────────────────────────────────

    const sorting = useMemo<DataTableSortingState | null>(
        () => (sortField ? { column: sortField, direction: sortDirection } : null),
        [sortField, sortDirection],
    );

    const handleSortingChange = useCallback(
        (newSorting: DataTableSortingState | null) => {
            if (!onSortChange || !newSorting) return;
            onSortChange(newSorting.column, newSorting.direction);
        },
        [onSortChange],
    );

    // ── Pagination state bridge ──────────────────────────────

    const pagination = useMemo<DataTablePaginationState>(
        () => ({ page, perPage, total: total ?? data.length }),
        [page, perPage, total, data.length],
    );

    const handlePaginationChange = useCallback(
        (newPagination: DataTablePaginationState) => {
            onPageChange?.(newPagination.page);
        },
        [onPageChange],
    );

    // ── useDataTable hook ────────────────────────────────────

    const { table, rowSelection } = useDataTable<T>({
        data,
        columns,
        getRowId: (row) => String(row[primaryKey] ?? ''),
        enableRowSelection: selectable,
        manualSorting: true,
        manualPagination: true,
        sorting,
        onSortingChange: handleSortingChange,
        pagination,
        onPaginationChange: handlePaginationChange,
        rowCount: total,
    });

    const pickedIds = useMemo(() => Object.keys(rowSelection).filter((id) => rowSelection[id]), [rowSelection]);
    const lastPicked = useRef('');
    useEffect(() => {
        const signature = pickedIds.join('|');
        if (signature === lastPicked.current) return;
        lastPicked.current = signature;
        onSelectionChange?.(pickedIds);
    }, [pickedIds, onSelectionChange]);

    // ── Render ───────────────────────────────────────────────

    const plural = displayNamePlural.toLowerCase();
    return (
        <div className={className}>
            <DataTable
                table={table}
                onRowClick={onRowClick}
                isLoading={isLoading}
                isFetching={isFetching}
                flashRowIds={flashRowIds}
                emptyMessage={
                    emptyMessage || (settledQuery ? `No ${plural} match “${settledQuery}”` : `No ${plural} yet`)
                }
                emptyAction={
                    onCreate && !settledQuery ? (
                        <Button variant="outline" onClick={onCreate}>
                            <Plus />
                            New {displayName.toLowerCase()}
                        </Button>
                    ) : undefined
                }
                showSearch={Boolean(onSearch)}
                searchValue={onSearch ? searchQuery : undefined}
                onSearchChange={onSearch ? setSearchQuery : undefined}
                searchPlaceholder={searchPlaceholder || `Search ${plural}`}
                showColumnVisibility
                toolbarRight={
                    onCreate && (
                        <Button onClick={onCreate}>
                            <Plus className="draw-line" />
                            New {displayName.toLowerCase()}
                        </Button>
                    )
                }
                pagination={pagination}
                onPaginationChange={handlePaginationChange}
                showPagination={!!(onPageChange && total !== undefined && total > perPage)}
            />
        </div>
    );
}

export default ModelTable;
