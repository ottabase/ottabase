// ============================================================
// @ottabase/ui-datatable - DataTableToolbar
// ============================================================
// Search, filters, column visibility, and bulk action bar
// ============================================================

import { Button, RollingNumber, SearchField } from '@ottabase/ui';
import type { Table } from '@tanstack/react-table';
import { X } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DataTableBulkAction } from '../types';
import { DataTableViewOptions } from './DataTableViewOptions';

interface DataTableToolbarProps<TData> {
    table: Table<TData>;
    /** `false` leaves the search field out. */
    showSearch?: boolean;
    /** Controlled search value */
    searchValue?: string;
    /** Search change handler */
    onSearchChange?: (value: string) => void;
    /** Search placeholder */
    searchPlaceholder?: string;
    /** Whether to show column visibility toggle */
    showColumnVisibility?: boolean;
    /** Bulk actions (shown when rows selected) */
    bulkActions?: DataTableBulkAction<TData>[];
    /** Number of selected rows */
    selectedCount?: number;
    /** Get selected row data */
    getSelectedRows?: () => TData[];
    /** Clear row selection */
    clearSelection?: () => void;
    /** Extra controls on the right side */
    toolbarRight?: React.ReactNode;
    /** Extra controls on the left side */
    toolbarLeft?: React.ReactNode;
    /** Row height, offered in the View menu when a handler is given */
    compact?: boolean;
    onCompactChange?: (compact: boolean) => void;
}

/**
 * Toolbar for the DataTable: search and custom filters on the left, the View menu and custom
 * controls on the right. While rows are picked and there is something to do with them, a bar with
 * those actions takes its place, in the same space.
 */
export function DataTableToolbar<TData>({
    table,
    showSearch = true,
    searchValue: controlledSearch,
    onSearchChange,
    searchPlaceholder = 'Search',
    showColumnVisibility = true,
    bulkActions,
    selectedCount = 0,
    getSelectedRows,
    clearSelection,
    toolbarRight,
    toolbarLeft,
    compact,
    onCompactChange,
}: DataTableToolbarProps<TData>) {
    const [internalSearch, setInternalSearch] = useState('');

    // Use controlled or internal search state
    const globalFilter = table.getState().globalFilter as string | undefined;
    const searchValue = controlledSearch ?? (onSearchChange ? internalSearch : (globalFilter ?? internalSearch));
    const handleSearchChange = useCallback(
        (value: string) => {
            setInternalSearch(value);
            if (onSearchChange) {
                onSearchChange(value);
            } else {
                // Client-side global filter: a new search starts at its first page
                table.setGlobalFilter(value);
                table.setPageIndex(0);
            }
        },
        [onSearchChange, table],
    );

    // The bar leaves with the selection. If the keyboard was in it, it goes on at the box that picks every row.
    const shell = useRef<HTMLDivElement>(null);
    const bulk = Boolean(selectedCount > 0 && bulkActions && bulkActions.length > 0);
    const wasBulk = useRef(bulk);
    useEffect(() => {
        const left = wasBulk.current && !bulk;
        wasBulk.current = bulk;
        if (!left || document.activeElement !== document.body) return;
        shell.current
            ?.closest('[data-slot="data-table"]')
            ?.querySelector<HTMLElement>('thead [role="checkbox"]')
            ?.focus({ preventScroll: true });
    }, [bulk]);

    if (bulk) {
        return (
            // Four pixels taller each way than the row it replaces, so the table under it does not move
            <div
                data-slot="data-table-bulk"
                role="group"
                aria-label="Actions for the picked rows"
                className="-my-1 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-accent-line bg-accent py-1 pl-4 pr-1.5 text-accent-foreground duration-normal ease-theme animate-in fade-in-0 slide-in-from-bottom-1"
            >
                <span className="-order-2 text-sm font-medium sm:order-none" aria-live="polite">
                    <RollingNumber value={selectedCount} /> selected
                </span>
                <div className="flex w-full flex-wrap items-center gap-1.5 pb-1 sm:ml-auto sm:w-auto sm:pb-0">
                    {bulkActions?.map((action) => (
                        <Button
                            key={action.label}
                            type="button"
                            size="sm"
                            // Outline in place for a destructive one: solid red belongs to the confirm that follows
                            variant={action.variant === 'destructive' ? 'danger' : (action.variant ?? 'default')}
                            onClick={() => action.onClick(getSelectedRows?.() ?? [])}
                        >
                            {action.icon && <action.icon className="draw-line" />}
                            {action.label}
                        </Button>
                    ))}
                </div>
                {/* Beside the count on a phone, at the end of the bar on anything wider */}
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Clear selection"
                    className="-order-1 ml-auto text-accent-foreground hover:bg-card sm:order-last sm:-ml-1.5"
                    onClick={clearSelection}
                >
                    <X />
                </Button>
            </div>
        );
    }

    return (
        <div
            ref={shell}
            data-slot="data-table-toolbar"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
        >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                {showSearch && (
                    <SearchField
                        label={searchPlaceholder.replace(/(\.\.\.|…)$/, '')}
                        placeholder={searchPlaceholder}
                        value={searchValue}
                        onChange={handleSearchChange}
                        className="min-w-40 max-w-xs flex-1 sm:w-auto"
                    />
                )}
                {toolbarLeft}
            </div>

            <div className="flex items-center gap-2">
                {showColumnVisibility && (
                    <DataTableViewOptions table={table} compact={compact} onCompactChange={onCompactChange} />
                )}
                {toolbarRight}
            </div>
        </div>
    );
}
