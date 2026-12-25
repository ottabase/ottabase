// ============================================================
// @ottabase/ui-datatable - DataTable Component
// ============================================================
// Main table UI component rendering TanStack Table state
// Uses semantic HTML + the kit of @ottabase/ui
// ============================================================

import {
    Button,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon as EmptyMark,
    EmptyTitle,
    Progress,
    Skeleton,
} from '@ottabase/ui';
import { flexRender, type Column, type Row } from '@tanstack/react-table';
import { Inbox } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useRowFlash, useRowMotion } from '../hooks/useRowMotion';
import { useScrollEdges } from '../hooks/useScrollEdges';
import type { DataTableProps } from '../types';
import { DataTableColumnHeader } from './DataTableColumnHeader';
import { DataTablePagination } from './DataTablePagination';
import { DataTableToolbar } from './DataTableToolbar';

interface ColumnMeta {
    align?: 'left' | 'center' | 'right';
    className?: string;
    width?: number | string;
    pin?: 'right';
}

const metaOf = (column: Column<never, unknown>) => (column.columnDef.meta ?? {}) as ColumnMeta;

const SELECT_COLUMN = '_select';
/** Widths a loading cell's bar takes, so a skeleton reads as text and not as a grid. */
const BARS = ['72%', '54%', '83%', '46%', '64%'];

/**
 * DataTable — the primary table renderer.
 *
 * Renders header, body, toolbar, and pagination from a TanStack Table instance.
 * Designed to be composed with `useDataTable()` or `useServerTable()`.
 *
 * @example
 * ```tsx
 * const { table, ...rest } = useDataTable({ data, columns });
 *
 * return (
 *     <DataTable
 *         table={table}
 *         onRowClick={(row) => navigate(`/items/${row.id}`)}
 *         showPagination
 *     />
 * );
 * ```
 */
export function DataTable<TData extends Record<string, unknown>>({
    table,
    onRowClick,
    onCellClick,
    isLoading = false,
    isFetching = false,
    flashRowIds,
    emptyMessage = 'No results found.',
    emptyDescription,
    emptyAction,
    emptyIcon: EmptyIcon = Inbox,
    showColumnVisibility = true,
    showSearch = true,
    searchValue,
    onSearchChange,
    searchPlaceholder,
    bulkActions,
    toolbarRight,
    toolbarLeft,
    className,
    pagination,
    onPaginationChange,
    pageSizeOptions,
    showPagination = true,
    compact = false,
    onCompactChange,
    pinFirstColumn = true,
    striped = false,
    bordered = false,
    maxHeight,
    stickyHeader = maxHeight !== undefined,
}: DataTableProps<TData>) {
    const headerGroups = table.getHeaderGroups();
    const rows = table.getRowModel().rows;
    const columns = table.getVisibleLeafColumns();
    const totalColumns = columns.length || 1;
    const refetching = isFetching && !isLoading && rows.length > 0;

    // The View menu changes it; the prop is where it starts, and wins again when the host changes it
    const [dense, setDense] = useState(compact);
    useEffect(() => setDense(compact), [compact]);

    // Helpers to retrieve selected rows & clear selection
    const selectedRows = table.getSelectedRowModel().rows;
    const getSelectedRows = () => selectedRows.map((r) => r.original);
    const clearSelection = () => table.resetRowSelection();

    const scrollerRef = useRef<HTMLDivElement>(null);
    const bodyRef = useRef<HTMLTableSectionElement>(null);
    useScrollEdges(scrollerRef);
    useRowMotion(bodyRef, `${dense}|${rows.map((row) => row.id).join('|')}`);
    useRowFlash(bodyRef, flashRowIds);

    // Rows a person can act on take the keyboard: one tab stop for the list, arrows between the rows
    const focusable = Boolean(onRowClick) || Boolean(table.options.enableRowSelection);
    const [focusedId, setFocusedId] = useState<string | null>(null);
    const tabStop = rows.some((row) => row.id === focusedId) ? focusedId : rows[0]?.id;

    const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, row: Row<TData>) => {
        // Only the row itself: a button or a link inside it keeps its own keys
        if (event.target !== event.currentTarget) return;
        const all = [...(bodyRef.current?.querySelectorAll<HTMLTableRowElement>(':scope > tr[data-row-id]') ?? [])];
        const at = all.indexOf(event.currentTarget);
        const goTo: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 };
        if (event.key in goTo) {
            event.preventDefault();
            all[goTo[event.key]]?.focus();
        } else if (event.key === 'Enter' && onRowClick) {
            event.preventDefault();
            onRowClick(row.original);
        } else if (event.key === ' ' && row.getCanSelect() && table.options.enableRowSelection) {
            event.preventDefault();
            row.toggleSelected();
        }
    };

    const onRowPress = (event: MouseEvent<HTMLTableRowElement>, row: Row<TData>) => {
        // Dragging across a cell to copy it is not opening the row
        const picked = window.getSelection?.();
        if (picked && !picked.isCollapsed && event.currentTarget.contains(picked.anchorNode)) return;
        onRowClick?.(row.original);
    };

    // Show toolbar if we have search, bulk actions, custom slots, or column visibility
    const searchable = showSearch && (onSearchChange !== undefined || searchValue === undefined);
    const showToolbar =
        searchable ||
        bulkActions !== undefined ||
        toolbarRight !== undefined ||
        toolbarLeft !== undefined ||
        showColumnVisibility;

    // ── Cells ────────────────────────────────────────────────
    const hasSelect = columns[0]?.id === SELECT_COLUMN;
    const pinnedAt = pinFirstColumn ? (hasSelect ? 1 : 0) : -1;

    /** What a header cell and a body cell of one column share: spacing, alignment, and staying put while others scroll. */
    const cellClass = (column: Column<TData, unknown>, index: number, height: string) => {
        const meta = metaOf(column as unknown as Column<never, unknown>);
        return cn(
            height,
            dense ? 'px-2.5' : 'px-3',
            'border-b text-left align-middle first:pl-4 last:pr-4',
            meta.align === 'center' && 'text-center',
            meta.align === 'right' && 'text-right',
            column.id === SELECT_COLUMN && 'w-10 min-w-10 pr-2',
            bordered && 'border-r last:border-r-0',
            index <= pinnedAt && '!sticky z-[1]',
            index === pinnedAt &&
                'transition-shadow duration-fast ease-theme group-data-[scrolled]/scroll:shadow-[1px_0_0_hsl(var(--border)),10px_0_14px_-10px_rgb(0_0_0/0.22)]',
            // The way to act on a row stays in reach on a wide table; on a phone the width is worth more
            meta.pin === 'right' &&
                index === columns.length - 1 &&
                'w-px transition-shadow duration-fast ease-theme sm:!sticky sm:right-0 sm:z-[1] sm:group-data-[more]/scroll:shadow-[-1px_0_0_hsl(var(--border)),-10px_0_14px_-10px_rgb(0_0_0/0.22)]',
        );
    };
    const leftOf = (index: number) => (index > pinnedAt ? undefined : index === 0 ? 0 : '2.5rem');

    const isSearching = Boolean(searchValue ?? table.getState().globalFilter);
    const clearSearch = () => (onSearchChange ? onSearchChange('') : table.setGlobalFilter(''));

    return (
        <div
            data-slot="data-table"
            className={cn('flex min-w-0 flex-col gap-3', className)}
            onKeyDown={(event) => {
                // Escape lets go of the picked rows, unless a menu or a field had a use for it first
                if (event.key === 'Escape' && !event.defaultPrevented && selectedRows.length > 0) clearSelection();
            }}
        >
            {/* Toolbar */}
            {showToolbar && (
                <DataTableToolbar
                    table={table}
                    showSearch={searchable}
                    searchValue={searchValue}
                    onSearchChange={onSearchChange}
                    searchPlaceholder={searchPlaceholder}
                    showColumnVisibility={showColumnVisibility}
                    bulkActions={bulkActions}
                    selectedCount={selectedRows.length}
                    getSelectedRows={getSelectedRows}
                    clearSelection={clearSelection}
                    toolbarRight={toolbarRight}
                    toolbarLeft={toolbarLeft}
                    compact={dense}
                    onCompactChange={(next) => {
                        setDense(next);
                        onCompactChange?.(next);
                    }}
                />
            )}

            {/* Table container */}
            <div
                data-slot="data-table-frame"
                className="relative overflow-hidden rounded-xl border bg-card"
                aria-busy={isFetching || isLoading || undefined}
            >
                {refetching && (
                    <>
                        <Progress
                            value={null}
                            aria-hidden="true"
                            className="absolute inset-x-0 top-0 z-[4] h-0.5 rounded-none bg-transparent"
                        />
                        <span role="status" className="sr-only">
                            Loading…
                        </span>
                    </>
                )}
                <div
                    ref={scrollerRef}
                    className="group/scroll overflow-x-auto [container-type:inline-size]"
                    style={
                        maxHeight
                            ? {
                                  maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
                                  overflowY: 'auto',
                              }
                            : undefined
                    }
                >
                    {/* Separate borders: a collapsed one stays behind when its cell sticks */}
                    <table
                        className={cn(
                            'w-full caption-bottom border-separate border-spacing-0',
                            dense ? 'text-[0.8125rem]' : 'text-sm',
                        )}
                    >
                        {/* Header */}
                        <thead className={cn(stickyHeader && 'sticky top-0 z-[3]')}>
                            {headerGroups.map((headerGroup) => (
                                <tr key={headerGroup.id}>
                                    {headerGroup.headers.map((header, index) => {
                                        const { column } = header;
                                        const meta = metaOf(column as unknown as Column<never, unknown>);
                                        const sorted = column.getIsSorted();

                                        return (
                                            <th
                                                key={header.id}
                                                scope="col"
                                                aria-sort={
                                                    !column.getCanSort()
                                                        ? undefined
                                                        : sorted === 'asc'
                                                          ? 'ascending'
                                                          : sorted === 'desc'
                                                            ? 'descending'
                                                            : 'none'
                                                }
                                                data-sorted={sorted || undefined}
                                                className={cn(
                                                    'relative whitespace-nowrap bg-muted text-xs font-medium text-muted-foreground',
                                                    cellClass(column, index, dense ? 'h-8' : 'h-9'),
                                                    // The line under the column that decides the order: drawn in, run out
                                                    'after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-right after:scale-x-0 after:bg-primary after:transition-transform after:duration-slow after:ease-theme data-[sorted]:text-foreground data-[sorted]:after:origin-left data-[sorted]:after:scale-x-100',
                                                )}
                                                style={{
                                                    left: leftOf(index),
                                                    width:
                                                        typeof meta.width === 'string'
                                                            ? meta.width
                                                            : header.getSize() !== 150
                                                              ? header.getSize()
                                                              : undefined,
                                                    minWidth: column.columnDef.minSize,
                                                    maxWidth: column.columnDef.maxSize,
                                                }}
                                            >
                                                {header.isPlaceholder ? null : typeof column.columnDef.header ===
                                                  'function' ? (
                                                    flexRender(column.columnDef.header, header.getContext())
                                                ) : (
                                                    <DataTableColumnHeader
                                                        column={column}
                                                        title={column.columnDef.header ?? column.id}
                                                    />
                                                )}
                                            </th>
                                        );
                                    })}
                                </tr>
                            ))}
                        </thead>

                        {/* Body */}
                        <tbody
                            ref={bodyRef}
                            className={cn(
                                'transition-opacity duration-normal ease-theme [&>tr:last-child>td]:border-b-0',
                                refetching && 'opacity-60',
                            )}
                        >
                            {isLoading ? (
                                Array.from({ length: 6 }, (_, row) => (
                                    <tr key={row}>
                                        {columns.map((column, index) => (
                                            <td
                                                key={column.id}
                                                className={cellClass(column, index, dense ? 'h-9' : 'h-11')}
                                            >
                                                {row === 0 && index === 0 && <span className="sr-only">Loading…</span>}
                                                {column.getCanHide() || index === pinnedAt ? (
                                                    <Skeleton
                                                        className="inline-block h-3 align-middle"
                                                        style={{ width: BARS[(row + index * 2) % BARS.length] }}
                                                    />
                                                ) : null}
                                            </td>
                                        ))}
                                    </tr>
                                ))
                            ) : rows.length === 0 ? (
                                <tr>
                                    <td colSpan={totalColumns} className="p-0">
                                        {/* As wide as the frame and stuck to it, so it stays centred over a wide table */}
                                        <div className="sticky left-0 w-[100cqw]">
                                            <Empty variant="plain">
                                                <EmptyMark>
                                                    <EmptyIcon />
                                                </EmptyMark>
                                                <EmptyTitle>{emptyMessage}</EmptyTitle>
                                                {emptyDescription && (
                                                    <EmptyDescription>{emptyDescription}</EmptyDescription>
                                                )}
                                                {emptyAction ? (
                                                    <EmptyContent>{emptyAction}</EmptyContent>
                                                ) : isSearching ? (
                                                    <EmptyContent>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={clearSearch}
                                                        >
                                                            Clear search
                                                        </Button>
                                                    </EmptyContent>
                                                ) : null}
                                            </Empty>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row, rowIdx) => {
                                    const isSelected = row.getIsSelected();
                                    const flashing = flashRowIds?.has(row.id) ?? false;

                                    return (
                                        <tr
                                            key={row.id}
                                            data-row-id={row.id}
                                            data-row={onRowClick ? 'interactive' : undefined}
                                            data-state={isSelected ? 'selected' : undefined}
                                            data-flash={flashing ? 'true' : undefined}
                                            tabIndex={focusable ? (row.id === tabStop ? 0 : -1) : undefined}
                                            onFocus={(e) => e.target === e.currentTarget && setFocusedId(row.id)}
                                            onKeyDown={focusable ? (e) => onRowKeyDown(e, row) : undefined}
                                            onClick={onRowClick ? (e) => onRowPress(e, row) : undefined}
                                            className={cn(
                                                'group/row focus-visible:outline-offset-[-2px]',
                                                // One opaque colour per state, worn by every cell: a pinned cell covers what
                                                // scrolls under it and still matches its row
                                                isSelected
                                                    ? '[--row:hsl(var(--accent))]'
                                                    : cn(
                                                          striped && rowIdx % 2 === 1
                                                              ? '[--row:color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--card)))]'
                                                              : '[--row:hsl(var(--card))]',
                                                          'hover:[--row:color-mix(in_srgb,hsl(var(--muted))_60%,hsl(var(--card)))]',
                                                      ),
                                                flashing &&
                                                    'motion-reduce:[--row:color-mix(in_srgb,hsl(var(--primary))_15%,hsl(var(--card)))]',
                                                onRowClick && 'cursor-pointer',
                                            )}
                                        >
                                            {row.getVisibleCells().map((cell, index) => (
                                                <td
                                                    key={cell.id}
                                                    className={cn(
                                                        'bg-[var(--row)] py-1.5 transition-colors duration-fast ease-theme',
                                                        cellClass(cell.column, index, dense ? 'h-9' : 'h-11'),
                                                        cell.column.getCanHide() && 'max-w-[24rem] truncate',
                                                        index === pinnedAt && 'max-sm:max-w-[11rem]',
                                                        metaOf(cell.column as unknown as Column<never, unknown>)
                                                            .className,
                                                    )}
                                                    style={{ left: leftOf(index) }}
                                                    onClick={
                                                        onCellClick
                                                            ? (e) => {
                                                                  e.stopPropagation();
                                                                  onCellClick(
                                                                      row.original,
                                                                      cell.column.id,
                                                                      cell.getValue(),
                                                                  );
                                                              }
                                                            : undefined
                                                    }
                                                >
                                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Pagination */}
            {showPagination && (
                <DataTablePagination
                    table={table}
                    pagination={pagination}
                    onPaginationChange={onPaginationChange}
                    pageSizeOptions={pageSizeOptions}
                    selectedCount={selectedRows.length}
                    isLoading={isLoading}
                />
            )}
        </div>
    );
}
