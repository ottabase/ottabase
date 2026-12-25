// ============================================================
// @ottabase/ui-datatable - useDataTable Hook
// ============================================================
// Core hook that wraps TanStack Table with ergonomic defaults
// ============================================================

import type {
    ColumnFiltersState,
    PaginationState,
    RowSelectionState,
    SortingState,
    VisibilityState,
} from '@tanstack/react-table';
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from '@tanstack/react-table';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { UseDataTableOptions, UseDataTableReturn } from '../types';

/**
 * Core data table hook — wraps TanStack Table with sensible defaults
 * and bridges server-side vs client-side state management.
 *
 * @example
 * ```tsx
 * const { table, getSelectedRows } = useDataTable({
 *     data: todos,
 *     columns,
 *     enableRowSelection: true,
 *     sorting: { column: 'createdAt', direction: 'desc' },
 *     onSortingChange: (s) => setSort(s),
 * });
 * ```
 */
export function useDataTable<TData extends Record<string, unknown>>(
    options: UseDataTableOptions<TData>,
): UseDataTableReturn<TData> {
    const {
        data,
        columns,
        getRowId = (row) => String((row as Record<string, unknown>).id ?? ''),
        enableRowSelection = false,
        enableMultiRowSelection = true,
        enableColumnVisibility = true,

        // Server-side state
        sorting: serverSorting,
        onSortingChange: onServerSortingChange,
        pagination: serverPagination,
        onPaginationChange: onServerPaginationChange,
        manualSorting = false,
        manualPagination = false,
        manualFiltering = false,
        rowCount,

        // Client-side defaults
        initialSorting = [],
        initialColumnVisibility = {},
        initialPageSize = 10,
        enablePagination = true,
    } = options;

    // ── Internal state ───────────────────────────────────────

    const [clientSorting, setClientSorting] = useState<SortingState>(initialSorting);
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
    // Columns declared `visible: false` (createColumns meta) start hidden; explicit initialColumnVisibility wins
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
        const hidden: VisibilityState = {};
        for (const column of columns) {
            const id = (column as { id?: string }).id;
            if (id && (column.meta as { visible?: boolean } | undefined)?.visible === false) hidden[id] = false;
        }
        return { ...hidden, ...initialColumnVisibility };
    });
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [clientPagination, setClientPagination] = useState<PaginationState>({
        pageIndex: 0,
        pageSize: initialPageSize,
    });
    // A new order or filter starts at its first page. Same object back when nothing moved, so it never re-renders.
    const toFirstPage = useCallback(
        () => setClientPagination((page) => (page.pageIndex === 0 ? page : { ...page, pageIndex: 0 })),
        [],
    );

    // ── Sorting bridge ───────────────────────────────────────
    // Convert between our DataTableSortingState and TanStack's SortingState

    const sorting = useMemo<SortingState>(() => {
        if (manualSorting && serverSorting) {
            return [{ id: serverSorting.column, desc: serverSorting.direction === 'desc' }];
        }
        return clientSorting;
    }, [manualSorting, serverSorting, clientSorting]);

    const handleSortingChange = useCallback(
        (updater: SortingState | ((old: SortingState) => SortingState)) => {
            const newSorting = typeof updater === 'function' ? updater(sorting) : updater;

            if (manualSorting && onServerSortingChange) {
                if (newSorting.length === 0) {
                    onServerSortingChange(null);
                } else {
                    onServerSortingChange({
                        column: newSorting[0].id,
                        direction: newSorting[0].desc ? 'desc' : 'asc',
                    });
                }
            } else {
                setClientSorting(newSorting);
                toFirstPage();
            }
        },
        [manualSorting, onServerSortingChange, sorting, toFirstPage],
    );

    // ── Pagination bridge ────────────────────────────────────

    const paginationState = useMemo<PaginationState>(() => {
        if (manualPagination && serverPagination) {
            return {
                pageIndex: serverPagination.page - 1, // TanStack is 0-indexed
                pageSize: serverPagination.perPage,
            };
        }
        return clientPagination;
    }, [manualPagination, serverPagination, clientPagination]);

    const handlePaginationChange = useCallback(
        (updater: PaginationState | ((old: PaginationState) => PaginationState)) => {
            const newPagination = typeof updater === 'function' ? updater(paginationState) : updater;

            if (manualPagination) {
                if (!serverPagination) return;
                onServerPaginationChange?.({
                    page: newPagination.pageIndex + 1, // Convert back to 1-indexed
                    perPage: newPagination.pageSize,
                    total: serverPagination.total,
                });
            } else {
                setClientPagination(newPagination);
            }
        },
        [manualPagination, onServerPaginationChange, serverPagination, paginationState],
    );

    // ── Table instance ───────────────────────────────────────

    const table = useReactTable({
        data,
        columns,
        getRowId,
        state: {
            sorting,
            columnFilters,
            columnVisibility,
            rowSelection,
            ...(enablePagination || manualPagination ? { pagination: paginationState } : {}),
        },

        // Sorting
        onSortingChange: handleSortingChange as never,
        manualSorting,
        enableSorting: true,
        ...(manualSorting ? {} : { getSortedRowModel: getSortedRowModel() }),

        // Filtering
        onColumnFiltersChange: (updater) => {
            setColumnFilters(updater);
            toFirstPage();
        },
        manualFiltering,
        ...(manualFiltering ? {} : { getFilteredRowModel: getFilteredRowModel() }),

        // Pagination
        ...(enablePagination || manualPagination
            ? {
                  onPaginationChange: handlePaginationChange as never,
                  manualPagination,
                  // Deleting a row must not throw a person back to page one: the clamp below is enough
                  autoResetPageIndex: false,
                  ...(manualPagination ? {} : { getPaginationRowModel: getPaginationRowModel() }),
                  ...(manualPagination && rowCount ? { rowCount } : {}),
              }
            : {}),

        // Visibility
        onColumnVisibilityChange: setColumnVisibility,
        enableHiding: enableColumnVisibility,

        // Selection
        onRowSelectionChange: setRowSelection,
        enableRowSelection,
        enableMultiRowSelection,

        // Core
        getCoreRowModel: getCoreRowModel(),
    });

    // The rows shrank under the page being looked at (a delete, a search): step back to the last one that exists
    const lastPage = manualPagination || !enablePagination ? Infinity : Math.max(0, table.getPageCount() - 1);
    useEffect(() => {
        setClientPagination((page) => (page.pageIndex > lastPage ? { ...page, pageIndex: lastPage } : page));
    }, [lastPage]);

    // ── Selection helpers ────────────────────────────────────

    const getSelectedRows = useCallback(() => {
        return table.getSelectedRowModel().rows.map((row) => row.original);
    }, [table]);

    const clearSelection = useCallback(() => {
        setRowSelection({});
    }, []);

    // Counted from the rows that are here, the same ones getSelectedRows returns: with server paging, a pick left
    // behind on another page is not something an action could reach.
    const selectedCount = table.getSelectedRowModel().rows.length;
    const hasSelection = selectedCount > 0;

    return {
        table,
        sorting,
        columnFilters,
        columnVisibility,
        rowSelection,
        getSelectedRows,
        clearSelection,
        hasSelection,
        selectedCount,
    };
}
