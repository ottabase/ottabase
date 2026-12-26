// ============================================================
// @ottabase/ui-datatable - DataTablePagination
// ============================================================
// The kit's Pager, with rows per page and a way to jump
// ============================================================

import { Input, Pager, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from '@ottabase/ui';
import type { Table } from '@tanstack/react-table';
import { useEffect, useState } from 'react';
import type { DataTablePaginationState } from '../types';

interface DataTablePaginationProps<TData> {
    table: Table<TData>;
    /** Server-side pagination state (if provided, uses this instead of table state) */
    pagination?: DataTablePaginationState;
    /** Server-side pagination change handler */
    onPaginationChange?: (pagination: DataTablePaginationState) => void;
    /** Page size options */
    pageSizeOptions?: number[];
    /** Selected row count (for display) */
    selectedCount?: number;
    /** No rows yet: the controls keep their place, the numbers wait */
    isLoading?: boolean;
}

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100];

/** Any page by its number, the last one included: Previous and Next are a slow way through forty. */
function GoTo({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
    const [typed, setTyped] = useState(String(page));
    useEffect(() => setTyped(String(page)), [page]);
    const go = () => {
        const wanted = Math.min(totalPages, Math.max(1, parseInt(typed, 10) || page));
        setTyped(String(wanted));
        if (wanted !== page) onPage(wanted);
    };
    return (
        <label className="hidden items-center gap-2 whitespace-nowrap sm:flex">
            Go to
            <Input
                aria-label="Go to page"
                inputMode="numeric"
                value={typed}
                onChange={(event) => setTyped(event.target.value.replace(/\D/g, ''))}
                onFocus={(event) => event.target.select()}
                onBlur={go}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    go();
                }}
                className="h-(--control-sm) w-12 px-0 text-center tabular-nums text-foreground"
            />
        </label>
    );
}

/**
 * Where you are in the rows and the way on: the page, how many rows there are, rows per page, a page to jump to, and the
 * arrows. A list shorter than the smallest page size needs none of it, so it has no footer until rows are picked.
 *
 * Works with both client-side (table state) and server-side pagination.
 */
export function DataTablePagination<TData>({
    table,
    pagination,
    onPaginationChange,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    selectedCount = 0,
    isLoading = false,
}: DataTablePaginationProps<TData>) {
    // ── Determine pagination source ──────────────────────────
    const isServerSide = !!pagination;

    const currentPage = isServerSide ? pagination.page : table.getState().pagination.pageIndex + 1;
    const pageSize = isServerSide ? pagination.perPage : table.getState().pagination.pageSize;
    const totalRows = isServerSide ? pagination.total : table.getFilteredRowModel().rows.length;
    const totalPages = isServerSide ? Math.ceil(pagination.total / pagination.perPage) : table.getPageCount();

    // ── Handlers ─────────────────────────────────────────────

    const goToPage = (page: number) => {
        if (isServerSide && onPaginationChange) {
            onPaginationChange({ ...pagination!, page });
        } else {
            table.setPageIndex(page - 1);
        }
    };

    const setPageSize = (size: number) => {
        if (isServerSide && onPaginationChange) {
            onPaginationChange({ ...pagination!, perPage: size, page: 1 });
        } else {
            table.setPagination({ pageIndex: 0, pageSize: size });
        }
    };

    if (isLoading) {
        return (
            <div data-slot="data-table-pagination" className="flex h-(--control-sm) items-center">
                <Skeleton className="h-3 w-40" />
            </div>
        );
    }
    // An empty list has no pages; the empty state above says all there is to say
    if (totalRows === 0 && currentPage === 1) return null;

    const sizes = pageSizeOptions.includes(pageSize)
        ? pageSizeOptions
        : [...pageSizeOptions, pageSize].sort((a, b) => a - b);
    const onePage = totalPages <= 1 && currentPage === 1;
    const oneSize = onePage && totalRows <= sizes[0];

    return (
        <div data-slot="data-table-pagination">
            <Pager
                page={currentPage}
                totalPages={totalPages}
                total={totalRows}
                noun={totalRows === 1 ? 'row' : 'rows'}
                onPage={goToPage}
            >
                {/* Undefined, not an empty fragment: with nothing beside the count a single page needs no pager at all */}
                {oneSize && !selectedCount ? undefined : (
                    <>
                        {!oneSize && (
                            <label className="flex items-center gap-2">
                                <span className="hidden whitespace-nowrap sm:inline">Rows</span>
                                <Select value={String(pageSize)} onValueChange={(size) => setPageSize(Number(size))}>
                                    <SelectTrigger
                                        aria-label="Rows per page"
                                        className="h-(--control-sm) w-auto gap-1.5 px-2.5 text-foreground"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent align="start" className="min-w-0">
                                        {sizes.map((size) => (
                                            <SelectItem key={size} value={String(size)}>
                                                {size}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </label>
                        )}
                        {totalPages > 2 && <GoTo page={currentPage} totalPages={totalPages} onPage={goToPage} />}
                        {selectedCount > 0 && <span className="whitespace-nowrap">{selectedCount} selected</span>}
                    </>
                )}
            </Pager>
        </div>
    );
}
