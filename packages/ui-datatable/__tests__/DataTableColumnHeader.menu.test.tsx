// ============================================================
// @ottabase/ui-datatable - Column header menu placement
// ============================================================
// Issue #235: the header menu was drawn inside the table's
// overflow wrappers, so a short table cut it off. It must sit
// outside them and still sort, hide and close as before.
// ============================================================

import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createColumns } from '../src/columns/createColumns';
import { DataTable } from '../src/components/DataTable';
import { useDataTable } from '../src/hooks/useDataTable';
import type { DataTableColumnDef, DataTableProps } from '../src/types';

interface Item {
    id: string;
    name: string;
    createdAt: string;
    [key: string]: unknown;
}

const ROWS: Item[] = [
    { id: '1', name: 'Bob', createdAt: '2026-01-02' },
    { id: '2', name: 'Alice', createdAt: '2026-01-01' },
    { id: '3', name: 'Cara', createdAt: '2026-01-03' },
];

const COLUMNS: DataTableColumnDef<Item>[] = [
    { key: 'name', header: 'Name', sortable: true },
    { key: 'createdAt', header: 'Created', sortable: true },
];

type TableProps = Omit<DataTableProps<Item>, 'table'> & { data?: Item[] };

function MenuTable({ data = ROWS, ...props }: TableProps) {
    const { table } = useDataTable<Item>({ data, columns: createColumns<Item>(COLUMNS) });
    return <DataTable table={table} showPagination={false} showColumnVisibility={false} {...props} />;
}

// A real mouse gesture: the outside-click logic listens on pointerdown.
function press(element: Element) {
    fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' });
    fireEvent.mouseDown(element, { button: 0 });
    fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' });
    fireEvent.mouseUp(element, { button: 0 });
    fireEvent.click(element, { button: 0 });
}

function trigger(title: string) {
    return screen.getByRole('button', { name: title });
}

function openMenu(title: string) {
    const button = trigger(title);
    button.focus();
    press(button);
    return screen.getByRole('menu');
}

function chooseItem(name: RegExp) {
    press(screen.getByRole('menuitem', { name }));
}

function firstRowText(container: HTMLElement) {
    return container.querySelector('tbody tr')?.textContent ?? '';
}

// Lets listeners that attach on the next tick settle.
async function tick() {
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

describe('DataTableColumnHeader menu placement', () => {
    it.each<[string, TableProps]>([
        ['one row', { data: ROWS.slice(0, 1) }],
        ['no rows', { data: [] }],
        ['two rows with maxHeight and stickyHeader', { data: ROWS.slice(0, 2), maxHeight: 120, stickyHeader: true }],
    ])('should draw the open menu outside every wrapper between the table and the DataTable root (%s)', (_, props) => {
        const { container } = render(<MenuTable {...props} />);
        const root = container.firstElementChild;
        const table = screen.getByRole('table');

        // The wrappers that clip (overflow hidden, overflow-x auto, maxHeight scroll)
        const wrappers: HTMLElement[] = [];
        for (let el = table.parentElement; el && el !== root; el = el.parentElement) wrappers.push(el);
        expect(wrappers.length).toBeGreaterThan(0);

        const menu = openMenu('Created');

        expect(document.body.contains(menu)).toBe(true);
        expect(wrappers.filter((wrapper) => wrapper.contains(menu)).map((wrapper) => wrapper.className)).toEqual([]);
    });
});

describe('DataTableColumnHeader menu behaviour', () => {
    it('should sort ascending, then descending, from the menu', () => {
        const { container } = render(<MenuTable />);

        openMenu('Name');
        chooseItem(/Ascending/);
        expect(screen.queryByRole('menu')).toBeNull();
        expect(firstRowText(container)).toContain('Alice');

        openMenu('Name');
        chooseItem(/Descending/);
        expect(screen.queryByRole('menu')).toBeNull();
        expect(firstRowText(container)).toContain('Cara');
    });

    it('should hide the column from the menu', () => {
        render(<MenuTable />);

        openMenu('Created');
        chooseItem(/Hide column/);

        expect(screen.queryByRole('menu')).toBeNull();
        expect(screen.queryByRole('columnheader', { name: /Created/ })).toBeNull();
        expect(screen.getByRole('columnheader', { name: /Name/ })).toBeDefined();
    });

    it('should close on Escape and leave focus on the header button', async () => {
        render(<MenuTable data={ROWS.slice(0, 1)} />);
        const button = trigger('Created');

        openMenu('Created');
        await tick();
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        await tick();

        expect(screen.queryByRole('menu')).toBeNull();
        expect(document.activeElement).toBe(button);
    });

    it('should close on a pointer down outside the menu', async () => {
        render(<MenuTable data={ROWS.slice(0, 1)} />);

        openMenu('Created');
        await tick();
        fireEvent.pointerDown(document.body, { button: 0, pointerType: 'mouse' });
        fireEvent.mouseDown(document.body, { button: 0 });
        await tick();

        expect(screen.queryByRole('menu')).toBeNull();
    });

    it('should leave a right-aligned header where its cell puts it', () => {
        // The cell aligns with text-align, which places inline boxes only: the trigger is the cell's
        // direct child, so it must be one.
        const columns: DataTableColumnDef<Item>[] = [{ key: 'name', header: 'Name', sortable: true, align: 'right' }];
        function RightAligned() {
            const { table } = useDataTable<Item>({ data: ROWS, columns: createColumns<Item>(columns) });
            return <DataTable table={table} showPagination={false} showColumnVisibility={false} />;
        }
        render(<RightAligned />);

        const button = trigger('Name');
        expect(button.parentElement?.tagName).toBe('TH');
        expect(button.parentElement?.className).toContain('text-right');
        expect(button.className.split(/\s+/)).toContain('inline-flex');
        expect(button.className.split(/\s+/)).not.toContain('flex');
    });
});
