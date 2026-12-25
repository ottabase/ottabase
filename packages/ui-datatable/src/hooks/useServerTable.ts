// ============================================================
// @ottabase/ui-datatable - useServerTable Hook
// ============================================================
// Server-side data table integrating with OttaORM CRUD API
// ============================================================

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
    DataTablePaginationState,
    DataTableSortingState,
    UseServerTableOptions,
    UseServerTableReturn,
} from '../types';
import { useDataTable } from './useDataTable';

/** A page of `GET /api/ottaorm/:entity` */
interface PageResponse<T> {
    data: T[];
    pagination: { total: number };
}

/**
 * Server-side data table hook that integrates with OttaORM's paginated API.
 *
 * Handles fetching, pagination, sorting, and search against the standard
 * `/api/ottaorm/{entity}` endpoints. Every request goes through `fetcher`, so the app's
 * own client keeps its sign-in, its organization and its errors.
 *
 * @example
 * ```tsx
 * const { table, isLoading, isFetching, pagination, searchQuery, setSearchQuery } = useServerTable<TodoType>({
 *     entityName: 'todos',
 *     columns,
 *     fetcher: useApiClient(), // '@ottabase/ottaorm/client'
 *     perPage: 20,
 *     defaultSort: 'createdAt',
 *     defaultSortDirection: 'desc',
 * });
 *
 * return (
 *     <DataTable
 *         table={table}
 *         isLoading={isLoading}
 *         isFetching={isFetching}
 *         pagination={pagination}
 *         searchValue={searchQuery}
 *         onSearchChange={setSearchQuery}
 *     />
 * );
 * ```
 */
export function useServerTable<TData extends Record<string, unknown>>(
    options: UseServerTableOptions<TData>,
): UseServerTableReturn<TData> {
    const {
        entityName,
        columns,
        fetcher,
        perPage = 10,
        defaultSort,
        defaultSortDirection = 'asc',
        enableRowSelection = false,
        initialColumnVisibility = {},
        getRowId,
        apiPath = `/api/ottaorm/${entityName}`,
    } = options;

    // ── Server state ─────────────────────────────────────────

    const [pagination, setPagination] = useState<DataTablePaginationState>({
        page: 1,
        perPage,
        total: 0,
    });

    const [serverSorting, setServerSorting] = useState<DataTableSortingState | null>(
        defaultSort ? { column: defaultSort, direction: defaultSortDirection } : null,
    );

    const [searchQuery, setSearchQueryState] = useState('');

    // ── Build the question ───────────────────────────────────

    const url = useMemo(() => {
        // Not limit/offset: the route counts the whole list only for a page
        const params = new URLSearchParams({ page: String(pagination.page), perPage: String(pagination.perPage) });

        if (serverSorting) {
            params.set('orderBy', serverSorting.column);
            params.set('orderDirection', serverSorting.direction);
        }

        if (searchQuery) {
            params.set('search', searchQuery);
        }

        return `${apiPath}?${params}`;
    }, [apiPath, pagination.page, pagination.perPage, serverSorting, searchQuery]);

    // ── Data fetching ────────────────────────────────────────

    const {
        data: response,
        isLoading,
        isFetching,
        isPlaceholderData,
        error,
        refetch,
    } = useQuery({
        // Under the entity's name, so what the model hooks invalidate after a write is asked again here too
        queryKey: [entityName, 'list', 'table', url],
        queryFn: async (context) => {
            // Read the signal a moment later: StrictMode's trial mount is over by then and cancels nothing
            await Promise.resolve();
            return fetcher(url, { signal: context.signal }) as Promise<PageResponse<TData>>;
        },
        // The next page replaces the rows and the total when it arrives, not before
        placeholderData: keepPreviousData,
    });

    // ── Derived data ─────────────────────────────────────────

    const data = useMemo(() => response?.data ?? [], [response]);
    const total = response?.pagination.total ?? 0;

    // The rows of the last page can go away (deleted, or by someone else): step back to the page that is last now
    const answered = response !== undefined && !isPlaceholderData;
    const lastPage = Math.max(1, Math.ceil(total / pagination.perPage));
    useEffect(() => {
        if (answered && pagination.page > lastPage) setPagination((prev) => ({ ...prev, page: lastPage }));
    }, [answered, pagination.page, lastPage]);

    // Keep total synced with server response
    const currentPagination = useMemo(() => ({ ...pagination, total }), [pagination, total]);

    // ── Pagination handler ───────────────────────────────────

    const handlePaginationChange = useCallback((newPagination: DataTablePaginationState) => {
        setPagination(newPagination);
    }, []);

    // ── Search and sort handlers ─────────────────────────────
    // Another answer starts at its first page

    const setSearchQuery = useCallback((query: string) => {
        setSearchQueryState(query);
        setPagination((prev) => ({ ...prev, page: 1 }));
    }, []);

    const handleSortingChange = useCallback((sorting: DataTableSortingState | null) => {
        setServerSorting(sorting);
        setPagination((prev) => ({ ...prev, page: 1 }));
    }, []);

    // ── Wire up the core hook ────────────────────────────────

    const tableResult = useDataTable<TData>({
        data,
        columns,
        getRowId,
        enableRowSelection,
        enableColumnVisibility: true,
        initialColumnVisibility,
        manualSorting: true,
        manualPagination: true,
        manualFiltering: true,
        sorting: serverSorting,
        onSortingChange: handleSortingChange,
        pagination: currentPagination,
        onPaginationChange: handlePaginationChange,
        rowCount: total,
    });

    return {
        ...tableResult,
        isLoading,
        isFetching,
        error: error as Error | null,
        refetch,
        searchQuery,
        setSearchQuery,
        pagination: currentPagination,
        serverSorting,
    };
}
