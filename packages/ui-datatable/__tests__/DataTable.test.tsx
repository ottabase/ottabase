// ============================================================
// @ottabase/ui-datatable - Tests
// ============================================================
// Comprehensive tests for DataTable components and hooks
// ============================================================

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { actionsColumn, createColumns, selectColumn } from '../src/columns/createColumns';
import { DataTable } from '../src/components/DataTable';
import { useDataTable } from '../src/hooks/useDataTable';
import type { DataTableAction, DataTableColumnDef } from '../src/types';
import { formatCellValue } from '../src/utils/formatters';
import { truncateText } from '../src/utils/text';

// ── Test data ────────────────────────────────────────────────

interface TestItem {
    id: string;
    name: string;
    email: string;
    active: boolean;
    createdAt: string;
    [key: string]: unknown;
}

const TEST_DATA: TestItem[] = [
    { id: '1', name: 'Alice', email: 'alice@example.com', active: true, createdAt: '2026-01-15T00:00:00Z' },
    { id: '2', name: 'Bob', email: 'bob@example.com', active: false, createdAt: '2026-01-16T00:00:00Z' },
    { id: '3', name: 'Charlie', email: 'charlie@example.com', active: true, createdAt: '2026-01-17T00:00:00Z' },
    { id: '4', name: 'Diana', email: 'diana@example.com', active: false, createdAt: '2026-01-18T00:00:00Z' },
    { id: '5', name: 'Eve', email: 'eve@example.com', active: true, createdAt: '2026-01-19T00:00:00Z' },
];

const TEST_COLUMNS: DataTableColumnDef<TestItem>[] = [
    { key: 'name', header: 'Name', sortable: true },
    { key: 'email', header: 'Email' },
    { key: 'active', header: 'Active', format: 'boolean' },
    { key: 'createdAt', header: 'Created', format: 'date', sortable: true },
];

// ── Helper to render a table with hook ───────────────────────

function TestTable({
    data = TEST_DATA,
    columnDefs = TEST_COLUMNS,
    ...props
}: {
    data?: TestItem[];
    columnDefs?: DataTableColumnDef<TestItem>[];
    onRowClick?: (row: TestItem) => void;
    onCellClick?: (row: TestItem, columnId: string, value: unknown) => void;
    isLoading?: boolean;
    emptyMessage?: string;
}) {
    const columns = createColumns<TestItem>(columnDefs);

    const { table } = useDataTable<TestItem>({
        data,
        columns,
        enablePagination: true,
        initialPageSize: 10,
    });

    return <DataTable table={table} showPagination showColumnVisibility={false} {...props} />;
}

// ── createColumns ────────────────────────────────────────────

describe('createColumns', () => {
    it('creates column definitions from simple config', () => {
        const columns = createColumns<TestItem>([
            { key: 'name', header: 'Name', sortable: true },
            { key: 'email', header: 'Email' },
        ]);

        expect(columns).toHaveLength(2);
        expect(columns[0].id).toBe('name');
        expect(columns[0].enableSorting).toBe(true);
        expect(columns[1].id).toBe('email');
        expect(columns[1].enableSorting).toBe(false);
    });

    it('creates column with custom cell renderer', () => {
        const customCell = vi.fn(() => React.createElement('span', null, 'custom'));

        const columns = createColumns<TestItem>([
            {
                key: 'name',
                header: 'Name',
                cell: customCell,
            },
        ]);

        expect(columns[0].id).toBe('name');
        // Cell is a function wrapper, the custom cell will be called during render
        expect(typeof columns[0].cell).toBe('function');
    });

    it('supports format option', () => {
        const columns = createColumns<TestItem>([
            { key: 'active', header: 'Active', format: 'boolean' },
            { key: 'createdAt', header: 'Created', format: 'date' },
        ]);

        expect(columns).toHaveLength(2);
    });

    it('supports width, minWidth, maxWidth', () => {
        const columns = createColumns<TestItem>([
            { key: 'name', header: 'Name', width: 200, minWidth: 100, maxWidth: 400 },
        ]);

        expect(columns[0].size).toBe(200);
        expect(columns[0].minSize).toBe(100);
        expect(columns[0].maxSize).toBe(400);
    });

    it('passes align and className through meta', () => {
        const columns = createColumns<TestItem>([
            { key: 'name', header: 'Name', align: 'center', className: 'font-bold' },
        ]);

        const meta = columns[0].meta as Record<string, unknown>;
        expect(meta.align).toBe('center');
        expect(meta.className).toBe('font-bold');
    });
});

// ── selectColumn ─────────────────────────────────────────────

describe('selectColumn', () => {
    it('creates a selection column with id _select', () => {
        const col = selectColumn<TestItem>();
        expect(col.id).toBe('_select');
        expect(col.enableSorting).toBe(false);
        expect(col.enableHiding).toBe(false);
    });
});

// ── actionsColumn ────────────────────────────────────────────

describe('actionsColumn', () => {
    it('creates an actions column with id _actions', () => {
        const actions: DataTableAction<TestItem>[] = [
            { label: 'Edit', onClick: vi.fn() },
            { label: 'Delete', variant: 'destructive', onClick: vi.fn() },
        ];

        const col = actionsColumn<TestItem>(actions);
        expect(col.id).toBe('_actions');
        expect(col.enableSorting).toBe(false);
        expect(col.enableHiding).toBe(false);
    });

    it('puts its header at the right, where its buttons are', () => {
        const col = actionsColumn<TestItem>([{ label: 'Edit', onClick: vi.fn() }], { header: 'Actions' });
        function WithActions() {
            const { table } = useDataTable<TestItem>({ data: TEST_DATA.slice(0, 1), columns: [col] });
            return <DataTable table={table} />;
        }
        render(<WithActions />);
        expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveClass('text-right');
    });

    it('supports custom id and header', () => {
        const col = actionsColumn<TestItem>([], { id: 'my-actions', header: 'Actions' });
        expect(col.id).toBe('my-actions');
    });

    it('renders inline buttons for 1-2 actions', () => {
        const editFn = vi.fn();
        const deleteFn = vi.fn();

        function ActionsTable() {
            const cols = [
                ...createColumns<TestItem>([{ key: 'name', header: 'Name' }]),
                actionsColumn<TestItem>([
                    { label: 'Edit', onClick: editFn },
                    { label: 'Delete', variant: 'destructive', onClick: deleteFn },
                ]),
            ];
            const { table } = useDataTable<TestItem>({ data: TEST_DATA.slice(0, 1), columns: cols });
            return <DataTable table={table} showPagination={false} showColumnVisibility={false} />;
        }

        render(<ActionsTable />);

        const editBtn = screen.getByTitle('Edit');
        const deleteBtn = screen.getByTitle('Delete');
        expect(editBtn).toBeDefined();
        expect(deleteBtn).toBeDefined();

        fireEvent.click(editBtn);
        expect(editFn).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));

        fireEvent.click(deleteBtn);
        expect(deleteFn).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    });

    it('renders dropdown trigger for 3+ actions', () => {
        function DropdownTable() {
            const cols = [
                ...createColumns<TestItem>([{ key: 'name', header: 'Name' }]),
                actionsColumn<TestItem>([
                    { label: 'Edit', onClick: vi.fn() },
                    { label: 'View', onClick: vi.fn() },
                    { label: 'Delete', onClick: vi.fn() },
                ]),
            ];
            const { table } = useDataTable<TestItem>({ data: TEST_DATA.slice(0, 1), columns: cols });
            return <DataTable table={table} showPagination={false} showColumnVisibility={false} />;
        }

        render(<DropdownTable />);

        // Should show the "Row actions" trigger button instead of inline buttons
        const trigger = screen.getByLabelText('Row actions');
        expect(trigger).toBeDefined();

        // The kit's menu opens on pointer down
        fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });

        // All 3 actions should be visible in the dropdown
        expect(screen.getByText('Edit')).toBeDefined();
        expect(screen.getByText('View')).toBeDefined();
        expect(screen.getByText('Delete')).toBeDefined();
    });
});

// ── formatCellValue ──────────────────────────────────────────

describe('formatCellValue', () => {
    it('handles null/undefined values', () => {
        const result = formatCellValue(null, 'date');
        expect(result).toBeDefined();
    });

    it('formats currency values', () => {
        const result = formatCellValue(1234.56, 'currency');
        expect(result).toBe('$1,234.56');
    });

    it('formats currency in the configured currency', () => {
        expect(formatCellValue(1234.56, 'currency', { currency: 'EUR' })).toBe('€1,234.56');
    });

    it('sanitizes link href and image src', () => {
        const { container } = render(
            <>
                {formatCellValue('javascript:alert(1)', 'link')}
                {formatCellValue('javascript:alert(2)', 'image')}
            </>,
        );

        expect(container.querySelector('a')?.getAttribute('href')).toBe('#');
        expect(container.querySelector('img')?.getAttribute('src')).toBe('#');
    });

    it('formats percentage values', () => {
        const result = formatCellValue(75.5, 'percentage');
        expect(result).toBe('75.5%');
    });

    it('formats boolean true', () => {
        const result = formatCellValue(true, 'boolean');
        expect(result).toBeDefined();
    });

    it('formats boolean false', () => {
        const result = formatCellValue(false, 'boolean');
        expect(result).toBeDefined();
    });

    it('formats badge', () => {
        const result = formatCellValue('Active', 'badge');
        expect(result).toBeDefined();
    });
});

// ── truncateText ─────────────────────────────────────────────

describe('truncateText', () => {
    it('returns original text when shorter than maxLength', () => {
        expect(truncateText('Hello', 10)).toBe('Hello');
    });

    it('truncates text with ellipsis when longer than maxLength', () => {
        expect(truncateText('Hello World', 5)).toBe('Hello…');
    });

    it('handles exact length', () => {
        expect(truncateText('Hello', 5)).toBe('Hello');
    });
});

// ── useDataTable ─────────────────────────────────────────────

describe('useDataTable', () => {
    it('creates a table instance with data', () => {
        const columns = createColumns<TestItem>([{ key: 'name', header: 'Name' }]);

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
            }),
        );

        expect(result.current.table).toBeDefined();
        expect(result.current.table.getRowModel().rows).toHaveLength(TEST_DATA.length);
    });

    it('tracks row selection state', () => {
        const columns = [selectColumn<TestItem>(), ...createColumns<TestItem>([{ key: 'name', header: 'Name' }])];

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
                enableRowSelection: true,
            }),
        );

        expect(result.current.hasSelection).toBe(false);
        expect(result.current.selectedCount).toBe(0);

        act(() => {
            result.current.table.getRowModel().rows[0].toggleSelected(true);
        });

        expect(result.current.hasSelection).toBe(true);
        expect(result.current.selectedCount).toBe(1);
    });

    it('clears selection via clearSelection', () => {
        const columns = createColumns<TestItem>([{ key: 'name', header: 'Name' }]);

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
                enableRowSelection: true,
            }),
        );

        act(() => {
            result.current.table.getRowModel().rows[0].toggleSelected(true);
        });
        expect(result.current.selectedCount).toBe(1);

        act(() => {
            result.current.clearSelection();
        });
        expect(result.current.selectedCount).toBe(0);
    });

    it('handles manual sorting state', () => {
        const onSortingChange = vi.fn();
        const columns = createColumns<TestItem>([{ key: 'name', header: 'Name', sortable: true }]);

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
                manualSorting: true,
                sorting: { column: 'name', direction: 'asc' },
                onSortingChange,
            }),
        );

        // Sorting should reflect the server state
        expect(result.current.sorting).toEqual([{ id: 'name', desc: false }]);
    });

    it('supports initial column visibility', () => {
        const columns = createColumns<TestItem>([
            { key: 'name', header: 'Name' },
            { key: 'email', header: 'Email' },
        ]);

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
                initialColumnVisibility: { email: false },
            }),
        );

        expect(result.current.columnVisibility).toEqual({ email: false });
    });

    it('starts columns declared visible: false hidden but still hideable', () => {
        const columns = createColumns<TestItem>([
            { key: 'name', header: 'Name' },
            { key: 'email', header: 'Email', visible: false },
        ]);

        const { result } = renderHook(() => useDataTable<TestItem>({ data: TEST_DATA, columns }));

        expect(result.current.columnVisibility).toEqual({ email: false });
        expect(result.current.table.getColumn('email')?.getCanHide()).toBe(true);
    });

    it('supports client-side pagination', () => {
        const columns = createColumns<TestItem>([{ key: 'name', header: 'Name' }]);

        const { result } = renderHook(() =>
            useDataTable<TestItem>({
                data: TEST_DATA,
                columns,
                enablePagination: true,
                initialPageSize: 2,
            }),
        );

        // With page size 2, only 2 rows should show on the first page
        expect(result.current.table.getRowModel().rows.length).toBe(2);
    });
});

// ── DataTable Component ──────────────────────────────────────

describe('DataTable component', () => {
    it('renders table headers', () => {
        render(<TestTable />);

        expect(screen.getByText('Name')).toBeDefined();
        expect(screen.getByText('Email')).toBeDefined();
        expect(screen.getByText('Active')).toBeDefined();
        expect(screen.getByText('Created')).toBeDefined();
    });

    it('applies string column widths as CSS', () => {
        render(<TestTable columnDefs={[{ key: 'name', header: 'Name', width: '240px' }]} />);

        expect(screen.getByText('Name').closest('th')?.style.width).toBe('240px');
    });

    it.each([true, false])('lines each header up with its cells (sortable: %s)', (sortable) => {
        const alignments = [undefined, 'left', 'center', 'right'] as const;
        const columns = createColumns<TestItem>(
            alignments.map((align, i) => ({ key: 'name', id: `c${i}`, header: `H${i}`, sortable, align })),
        ).map((column, i) => ({ ...column, id: `c${i}`, enableHiding: sortable }));
        function Aligned() {
            const { table } = useDataTable<TestItem>({ data: TEST_DATA.slice(0, 1), columns });
            return <DataTable table={table} />;
        }
        render(<Aligned />);
        const headers = screen.getAllByRole('columnheader');
        // A `<th>` is centered unless told otherwise, so every one needs its own class.
        ['text-left', 'text-left', 'text-center', 'text-right'].forEach((expected, i) => {
            expect(headers[i]).toHaveClass(expected);
            // A block or flex box would fill the cell and ignore that class.
            expect(screen.getByText(`H${i}`)).toHaveClass('inline-flex');
        });
    });

    it('renders data rows', () => {
        render(<TestTable />);

        expect(screen.getByText('Alice')).toBeDefined();
        expect(screen.getByText('Bob')).toBeDefined();
        expect(screen.getByText('Charlie')).toBeDefined();
    });

    it('shows loading state', () => {
        render(<TestTable isLoading />);

        expect(screen.getByText('Loading…')).toBeDefined();
    });

    it('shows empty state', () => {
        render(<TestTable data={[]} emptyMessage="Nothing here" />);

        expect(screen.getByText('Nothing here')).toBeDefined();
    });

    it('calls onRowClick when row is clicked', () => {
        const onRowClick = vi.fn();
        render(<TestTable onRowClick={onRowClick} />);

        fireEvent.click(screen.getByText('Alice'));
        expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1', name: 'Alice' }));
    });

    it('calls onCellClick with row, columnId, and value', () => {
        const onCellClick = vi.fn();
        render(<TestTable onCellClick={onCellClick} />);

        fireEvent.click(screen.getByText('Alice'));
        expect(onCellClick).toHaveBeenCalledWith(expect.objectContaining({ id: '1', name: 'Alice' }), 'name', 'Alice');
    });

    it('onCellClick prevents onRowClick from firing', () => {
        const onRowClick = vi.fn();
        const onCellClick = vi.fn();
        render(<TestTable onRowClick={onRowClick} onCellClick={onCellClick} />);

        fireEvent.click(screen.getByText('Bob'));

        // onCellClick should fire
        expect(onCellClick).toHaveBeenCalledWith(expect.objectContaining({ id: '2', name: 'Bob' }), 'name', 'Bob');
        // onRowClick should NOT fire because onCellClick stops propagation
        expect(onRowClick).not.toHaveBeenCalled();
    });

    it('has a pager only when there is something to page through', () => {
        const { unmount } = render(<TestTable />);
        expect(screen.queryByLabelText('Next page')).toBeNull();
        unmount();

        render(<People />);

        expect(screen.getByLabelText('Previous page')).toBeDefined();
        expect(screen.getByLabelText('Next page')).toBeDefined();
        expect(screen.getByLabelText('Rows per page')).toBeDefined();
    });
});

// ── Paging, picking and the keyboard ─────────────────────────

const PEOPLE = Array.from({ length: 12 }, (_, i) => ({
    id: String(i + 1),
    name: `Person ${String(i + 1).padStart(2, '0')}`,
    email: `p${i + 1}@example.com`,
    active: true,
    createdAt: '2026-01-15T00:00:00Z',
}));
const NAMES = createColumns<TestItem>([{ key: 'name', header: 'Name', sortable: true }]);
const PICKABLE = [selectColumn<TestItem>(), ...NAMES];

function People({
    onBulk,
    onRowClick,
    data = PEOPLE,
}: {
    onBulk?: (rows: TestItem[]) => void;
    onRowClick?: (row: TestItem) => void;
    data?: TestItem[];
}) {
    const { table } = useDataTable<TestItem>({ data, columns: PICKABLE, enableRowSelection: true, initialPageSize: 5 });
    return (
        <DataTable
            table={table}
            onRowClick={onRowClick}
            bulkActions={onBulk ? [{ label: 'Archive', onClick: onBulk }] : undefined}
        />
    );
}
const goTo = (page: string) => {
    const field = screen.getByRole('textbox', { name: 'Go to page' });
    fireEvent.change(field, { target: { value: page } });
    fireEvent.keyDown(field, { key: 'Enter' });
};
const shownNames = () => screen.getAllByText(/^Person \d+$/).map((el) => el.textContent);
const row = (name: string) => screen.getByText(name).closest('tr')!;

describe('client-side paging', () => {
    it('moves between pages and stops at the last one', () => {
        render(<People />);
        expect(shownNames()[0]).toBe('Person 01');
        fireEvent.click(screen.getByLabelText('Next page'));
        expect(shownNames()[0]).toBe('Person 06');
        fireEvent.click(screen.getByLabelText('Next page'));
        expect(shownNames()).toEqual(['Person 11', 'Person 12']);
        expect(screen.getByLabelText('Next page')).toBeDisabled();
    });

    it('says where you are, and goes to any page by its number', () => {
        render(<People />);
        expect(screen.getByText('Page 1 of 3, 12 rows')).toBeDefined();
        goTo('3');
        expect(shownNames()).toEqual(['Person 11', 'Person 12']);
        // Past the end is the last page, and nothing typed is where you are
        goTo('40');
        expect(screen.getByText('Page 3 of 3, 12 rows')).toBeDefined();
        goTo('');
        expect(screen.getByRole('textbox', { name: 'Go to page' })).toHaveValue('3');
    });

    it('steps back when the page being looked at is gone', () => {
        const { rerender } = render(<People />);
        goTo('3');
        rerender(<People data={PEOPLE.slice(0, 10)} />);
        expect(shownNames()).toEqual(['Person 06', 'Person 07', 'Person 08', 'Person 09', 'Person 10']);
    });

    it('a search starts at its first page', () => {
        render(<People />);
        fireEvent.click(screen.getByLabelText('Next page'));
        fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'Person 0' } });
        expect(shownNames()[0]).toBe('Person 01');
    });
});

describe('picking rows', () => {
    it('renders the select-all box in the header, and it picks the page', () => {
        render(<People onBulk={vi.fn()} />);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
        expect(screen.getByRole('group', { name: 'Actions for the picked rows' })).toHaveTextContent('5 selected');
    });

    it('shows a dash when only some rows are picked', () => {
        render(<People />);
        fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[1]);
        expect(screen.getByRole('checkbox', { name: 'Select all' })).toHaveAttribute('data-state', 'indeterminate');
    });

    it('shift-click picks everything between two boxes', () => {
        const onBulk = vi.fn();
        render(<People onBulk={onBulk} />);
        const boxes = screen.getAllByRole('checkbox', { name: 'Select row' });
        fireEvent.click(boxes[0]);
        fireEvent.click(boxes[3], { shiftKey: true });
        fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
        expect(onBulk.mock.calls[0][0].map((r: TestItem) => r.id)).toEqual(['1', '2', '3', '4']);
    });

    it('the bar takes the place of the search field, and Escape brings it back', () => {
        render(<People onBulk={vi.fn()} />);
        fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
        expect(screen.queryByRole('textbox', { name: 'Search' })).toBeNull();
        fireEvent.keyDown(row('Person 01'), { key: 'Escape' });
        expect(screen.getByRole('textbox', { name: 'Search' })).toBeInTheDocument();
    });

    it('counts only rows an action would get: a pick left on another server page is not one of them', () => {
        const { result, rerender } = renderHook(
            ({ page }: { page: number }) =>
                useDataTable<TestItem>({
                    data: PEOPLE.slice((page - 1) * 5, page * 5),
                    columns: PICKABLE,
                    enableRowSelection: true,
                    manualPagination: true,
                    pagination: { page, perPage: 5, total: 12 },
                }),
            { initialProps: { page: 1 } },
        );
        act(() => result.current.table.getRowModel().rows[0].toggleSelected(true));
        expect(result.current.selectedCount).toBe(1);
        rerender({ page: 2 });
        expect(result.current.selectedCount).toBe(result.current.getSelectedRows().length);
        expect(result.current.hasSelection).toBe(false);
    });
});

describe('keyboard and sort state', () => {
    it('one tab stop for the rows, arrows between them, Enter opens and Space picks', () => {
        const onRowClick = vi.fn();
        render(<People onRowClick={onRowClick} />);
        expect(row('Person 01').tabIndex).toBe(0);
        expect(row('Person 02').tabIndex).toBe(-1);

        act(() => row('Person 01').focus());
        fireEvent.keyDown(row('Person 01'), { key: 'ArrowDown' });
        expect(document.activeElement).toBe(row('Person 02'));
        expect(row('Person 02').tabIndex).toBe(0);

        fireEvent.keyDown(row('Person 02'), { key: 'Enter' });
        expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: '2' }));
        fireEvent.keyDown(row('Person 02'), { key: ' ' });
        expect(row('Person 02')).toHaveAttribute('data-state', 'selected');
    });

    it('keeps the keys of a control inside the row for that control', () => {
        const onRowClick = vi.fn();
        render(<People onRowClick={onRowClick} />);
        fireEvent.keyDown(screen.getAllByRole('checkbox', { name: 'Select row' })[0], { key: 'Enter' });
        expect(onRowClick).not.toHaveBeenCalled();
    });

    it('says the sort on the header cell', () => {
        function Sorted() {
            const { table } = useDataTable<TestItem>({
                data: PEOPLE,
                columns: NAMES,
                initialSorting: [{ id: 'name', desc: true }],
            });
            return <DataTable table={table} />;
        }
        render(<Sorted />);
        expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'descending');
        expect(shownNames()[0]).toBe('Person 12');
    });
});
