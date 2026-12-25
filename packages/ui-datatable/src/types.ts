// ============================================================
// @ottabase/ui-datatable - Type Definitions
// ============================================================
// Core types for the advanced data table system
// ============================================================

import type {
    ColumnDef,
    ColumnFiltersState,
    RowSelectionState,
    SortingState,
    Table,
    VisibilityState,
} from '@tanstack/react-table';
import type React from 'react';

// ── Sorting ──────────────────────────────────────────────────

export interface DataTableSortingState {
    /** Column ID to sort by */
    column: string;
    /** Sort direction */
    direction: 'asc' | 'desc';
}

// ── Pagination ───────────────────────────────────────────────

export interface DataTablePaginationState {
    /** Current page (1-indexed) */
    page: number;
    /** Items per page */
    perPage: number;
    /** Total number of items (from server) */
    total: number;
}

// ── Row Actions ──────────────────────────────────────────────

export interface DataTableAction<TData> {
    /** Action label */
    label: string;
    /** Icon component (optional) */
    icon?: React.ElementType;
    /** Click handler receives the row data */
    onClick: (row: TData) => void;
    /** Visual variant */
    variant?: 'default' | 'destructive';
    /** Whether to show a separator before this action */
    separator?: boolean;
    /** Conditionally hide the action */
    hidden?: (row: TData) => boolean;
    /** Conditionally disable the action */
    disabled?: (row: TData) => boolean;
}

// ── Bulk Actions ─────────────────────────────────────────────

export interface DataTableBulkAction<TData> {
    /** Action label */
    label: string;
    /** Icon component (optional) */
    icon?: React.ElementType;
    /** Click handler receives all selected rows */
    onClick: (rows: TData[]) => void;
    /** Visual variant */
    variant?: 'default' | 'destructive' | 'outline';
}

// ── Column Definition Helper ─────────────────────────────────

export interface DataTableColumnDef<TData> {
    /** Column accessor key (matches a field on TData) */
    key: string & keyof TData;
    /** Column header label */
    header: string;
    /** Whether column is sortable */
    sortable?: boolean;
    /** Whether column is filterable */
    filterable?: boolean;
    /** Custom cell renderer */
    cell?: (props: { row: TData; value: TData[keyof TData] }) => React.ReactNode;
    /** Cell value formatter (string output — use `cell` for JSX) */
    format?: 'date' | 'datetime' | 'boolean' | 'currency' | 'percentage' | 'image' | 'link' | 'badge';
    /** ISO 4217 currency code for `format: 'currency'` (default `'USD'`) */
    currency?: string;
    /** Column width: a number is px, a string is any CSS width (`'200px'`, `'20%'`) */
    width?: number | string;
    /** Min width */
    minWidth?: number;
    /** Max width */
    maxWidth?: number;
    /** `false` hides the column initially; it stays in the visibility toggle so users can show it */
    visible?: boolean;
    /** Additional className for cells */
    className?: string;
    /** Additional className for header */
    headerClassName?: string;
    /** Column alignment */
    align?: 'left' | 'center' | 'right';
    /** Whether to enable text truncation */
    truncate?: boolean;
    /** Max text length before truncation */
    maxLength?: number;
}

// ── useDataTable Options ─────────────────────────────────────

export interface UseDataTableOptions<TData> {
    /** Data array */
    data: TData[];
    /** TanStack Table column definitions (raw) or our simplified defs */
    columns: ColumnDef<TData, unknown>[];
    /** Row ID accessor (defaults to 'id') */
    getRowId?: (row: TData) => string;
    /** Enable row selection */
    enableRowSelection?: boolean;
    /** Enable multi-row selection (defaults to true when selection enabled) */
    enableMultiRowSelection?: boolean;
    /** Enable column visibility toggling */
    enableColumnVisibility?: boolean;

    // ── Server-side state (controlled) ───────────────────────
    /** Server-side sorting state */
    sorting?: DataTableSortingState | null;
    /** Callback when sort changes */
    onSortingChange?: (sorting: DataTableSortingState | null) => void;
    /** Server-side pagination state */
    pagination?: DataTablePaginationState;
    /** Callback when page changes */
    onPaginationChange?: (pagination: DataTablePaginationState) => void;
    /** Whether sorting/pagination/filtering is server-driven */
    manualSorting?: boolean;
    /** Whether pagination is server-driven */
    manualPagination?: boolean;
    /** Whether filtering is server-driven */
    manualFiltering?: boolean;
    /** Total row count (for server-side pagination) */
    rowCount?: number;

    // ── Client-side defaults ─────────────────────────────────
    /** Initial sorting state (client-side) */
    initialSorting?: SortingState;
    /** Initial column visibility */
    initialColumnVisibility?: VisibilityState;
    /** Initial page size (for client-side pagination) */
    initialPageSize?: number;
    /** Enable client-side pagination */
    enablePagination?: boolean;
}

// ── useDataTable Return ──────────────────────────────────────

export interface UseDataTableReturn<TData> {
    /** TanStack Table instance */
    table: Table<TData>;
    /** Current sorting state (TanStack format) */
    sorting: SortingState;
    /** Current column filters */
    columnFilters: ColumnFiltersState;
    /** Current column visibility */
    columnVisibility: VisibilityState;
    /** Current row selection */
    rowSelection: RowSelectionState;
    /** Get selected row data */
    getSelectedRows: () => TData[];
    /** Clear all selections */
    clearSelection: () => void;
    /** Check if any rows are selected */
    hasSelection: boolean;
    /** Number of selected rows */
    selectedCount: number;
}

// ── DataTable Component Props ────────────────────────────────

export interface DataTableProps<TData> {
    /** TanStack Table instance (from useDataTable) */
    table: Table<TData>;
    /** Row click handler */
    onRowClick?: (row: TData) => void;
    /** Cell click handler — receives row data, column ID, and cell value */
    onCellClick?: (row: TData, columnId: string, value: unknown) => void;
    /** Loading state: no rows yet, show the skeleton */
    isLoading?: boolean;
    /**
     * Refetching with rows already on screen: the old rows stay put and go quiet while a line runs
     * along the top edge, so nothing jumps between pages. Pair with TanStack Query's `isFetching`
     * and `placeholderData: keepPreviousData`.
     */
    isFetching?: boolean;
    /** Empty state message */
    emptyMessage?: string;
    /** A second line for the empty state: what to do next. */
    emptyDescription?: React.ReactNode;
    /** The way out of the empty state (a button). With a search running, "Clear search" is offered when this is unset. */
    emptyAction?: React.ReactNode;
    /** Row ids to flash briefly (a fading primary tint), e.g. after a copy or a settled action. */
    flashRowIds?: ReadonlySet<string>;
    /** Empty state icon */
    emptyIcon?: React.ElementType;
    /** Whether to show column visibility toggle */
    showColumnVisibility?: boolean;
    /** `false` leaves the search field out of the toolbar. Default true. */
    showSearch?: boolean;
    /** Search value (controlled) */
    searchValue?: string;
    /** Search change handler */
    onSearchChange?: (value: string) => void;
    /** Search placeholder */
    searchPlaceholder?: string;
    /** Bulk actions (shown when rows selected) */
    bulkActions?: DataTableBulkAction<TData>[];
    /** Toolbar right slot (extra controls) */
    toolbarRight?: React.ReactNode;
    /** Toolbar left slot */
    toolbarLeft?: React.ReactNode;
    /** Additional className */
    className?: string;
    /** Pagination state for server-side pagination display */
    pagination?: DataTablePaginationState;
    /** On pagination change for server-side */
    onPaginationChange?: (pagination: DataTablePaginationState) => void;
    /** Page size options */
    pageSizeOptions?: number[];
    /** Show pagination */
    showPagination?: boolean;
    /** Compact rows. The person can change it from the View menu; this is where it starts. */
    compact?: boolean;
    /** Called when the person changes the row height, to remember it. */
    onCompactChange?: (compact: boolean) => void;
    /**
     * Keep the first data column (and the select column before it) in place while the table scrolls
     * sideways. Default true: it changes nothing until the table is wider than its frame.
     */
    pinFirstColumn?: boolean;
    /** Striped rows */
    striped?: boolean;
    /** Bordered cells */
    bordered?: boolean;
    /** Keep the header in view while the body scrolls inside `maxHeight`. Default: on whenever `maxHeight` is set. */
    stickyHeader?: boolean;
    /** Max height of the scrolling body */
    maxHeight?: string | number;
}

// ── Server Table Options ─────────────────────────────────────

/**
 * Options for useServerTable
 */
export interface UseServerTableOptions<TData> {
    /** Entity name for OttaORM (e.g. 'todos') */
    entityName: string;
    /** TanStack Table column definitions */
    columns: ColumnDef<TData, unknown>[];
    /**
     * Asks the API and answers with the parsed body, or throws. Pass the app's client: `useApiClient()` from
     * `@ottabase/ottaorm/client`.
     */
    fetcher: (url: string, options: { signal?: AbortSignal }) => Promise<unknown>;
    /** Items per page (default: 10) */
    perPage?: number;
    /** Default sort column */
    defaultSort?: string;
    /** Default sort direction */
    defaultSortDirection?: 'asc' | 'desc';
    /** Enable row selection */
    enableRowSelection?: boolean;
    /** Initial column visibility */
    initialColumnVisibility?: VisibilityState;
    /** Row ID accessor */
    getRowId?: (row: TData) => string;
    /** The list's address (default: `/api/ottaorm/{entityName}`) */
    apiPath?: string;
}

export interface UseServerTableReturn<TData> extends UseDataTableReturn<TData> {
    /** The first rows are on their way */
    isLoading: boolean;
    /** Rows are on their way, the first or the next */
    isFetching: boolean;
    /** Error state */
    error: Error | null;
    /** Refetch data */
    refetch: () => void;
    /** Current search query */
    searchQuery: string;
    /** Change search */
    setSearchQuery: (query: string) => void;
    /** Server pagination state */
    pagination: DataTablePaginationState;
    /** Server sorting state */
    serverSorting: DataTableSortingState | null;
}
