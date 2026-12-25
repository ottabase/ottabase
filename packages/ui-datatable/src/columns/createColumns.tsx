// ============================================================
// @ottabase/ui-datatable - Column Definition Helpers
// ============================================================
// Declarative column creation from simple config objects
// ============================================================

import {
    Button,
    Checkbox,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import type { CellContext, ColumnDef, Row, Table } from '@tanstack/react-table';
import { MoreHorizontal } from 'lucide-react';
import React from 'react';
import type { DataTableAction, DataTableColumnDef } from '../types';
import { EmptyCell, formatCellValue } from '../utils/formatters';
import { truncateText } from '../utils/text';

/**
 * Create TanStack Table column definitions from a simplified config array.
 *
 * @example
 * ```tsx
 * const columns = createColumns<TodoType>([
 *     { key: 'title', header: 'Title', sortable: true },
 *     { key: 'completed', header: 'Done', format: 'boolean' },
 *     { key: 'createdAt', header: 'Created', format: 'datetime', sortable: true },
 * ]);
 * ```
 */
export function createColumns<TData extends Record<string, unknown>>(
    defs: DataTableColumnDef<TData>[],
): ColumnDef<TData, unknown>[] {
    return defs.map((def) => {
        const column: ColumnDef<TData, unknown> = {
            // Use the key as accessor
            accessorKey: def.key as string,
            id: def.key as string,

            // Header
            header: def.header,

            // Cell rendering
            cell: (info: CellContext<TData, unknown>) => {
                const value = info.getValue();
                const row = info.row.original;

                // Custom cell renderer takes priority
                if (def.cell) {
                    return def.cell({ row, value: value as TData[keyof TData] });
                }

                // Named format
                if (def.format) {
                    return formatCellValue(value, def.format, { currency: def.currency });
                }

                // Default string rendering
                if (value === null || value === undefined || value === '') return <EmptyCell />;

                // Truncate long strings
                const str = String(value);
                if (def.truncate || def.maxLength) {
                    const maxLen = def.maxLength ?? 80;
                    return truncateText(str, maxLen);
                }

                return str;
            },

            // Sorting
            enableSorting: def.sortable ?? false,

            // Size
            size: typeof def.width === 'number' ? def.width : undefined,
            minSize: def.minWidth,
            maxSize: def.maxWidth,

            // Meta for our components
            meta: {
                // Numbers line up on their last digit
                align: def.align ?? (def.format === 'currency' || def.format === 'percentage' ? 'right' : undefined),
                className: def.className,
                headerClassName: def.headerClassName,
                filterable: def.filterable,
                // The header menu words its two directions by it ("Newest first")
                format: def.format,
                // String widths are applied by DataTable as CSS; TanStack `size` is numeric only
                width: def.width,
                // Read by useDataTable to seed initial column visibility
                visible: def.visible,
            },
        };

        return column;
    });
}

// Where a shift-click range starts: the last box a person ticked in this table
const anchors = new WeakMap<object, string>();

function toggleRange<TData>(table: Table<TData>, row: Row<TData>, checked: boolean, shift: boolean) {
    const rows = table.getRowModel().rows;
    const from = shift ? rows.findIndex((r) => r.id === anchors.get(table)) : -1;
    const to = rows.findIndex((r) => r.id === row.id);
    if (from >= 0 && to >= 0 && from !== to) {
        const [start, end] = from < to ? [from, to] : [to, from];
        table.setRowSelection((selection) => {
            const next = { ...selection };
            for (const r of rows.slice(start, end + 1)) {
                if (!r.getCanSelect()) continue;
                if (checked) next[r.id] = true;
                else delete next[r.id];
            }
            return next;
        });
    } else {
        row.toggleSelected(checked);
    }
    anchors.set(table, row.id);
}

/** A 32px target around the 16px box, so a near miss ticks the row instead of opening it. */
function CheckTarget({ children }: { children: React.ReactNode }) {
    return (
        <label
            className="-m-2 flex size-8 cursor-pointer items-center justify-center"
            onClick={(e) => e.stopPropagation()}
        >
            {children}
        </label>
    );
}

/**
 * Create a selection checkbox column (place first in columns array). Shift-click picks everything
 * between two boxes.
 *
 * @example
 * ```tsx
 * const columns = [selectColumn<TodoType>(), ...createColumns<TodoType>([...])];
 * ```
 */
export function selectColumn<TData>(): ColumnDef<TData, unknown> {
    return {
        id: '_select',
        header: ({ table }) => (
            <CheckTarget>
                <Checkbox
                    aria-label="Select all"
                    checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
                    onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
                />
            </CheckTarget>
        ),
        cell: ({ row, table }) => {
            let shift = false;
            return (
                <CheckTarget>
                    <Checkbox
                        aria-label="Select row"
                        checked={row.getIsSelected()}
                        disabled={!row.getCanSelect()}
                        // Runs before onCheckedChange, which gets no event of its own
                        onClick={(e) => {
                            shift = e.shiftKey;
                            e.stopPropagation();
                        }}
                        onCheckedChange={(checked) => toggleRange(table, row, checked === true, shift)}
                    />
                </CheckTarget>
            );
        },
        enableSorting: false,
        enableHiding: false,
        size: 40,
    };
}

/**
 * Create a row actions column (place last in columns array).
 *
 * One or two actions are quiet buttons in the row (an icon alone when the action has one, named for
 * screen readers and in its tooltip); three or more go behind one menu.
 *
 * @example
 * ```tsx
 * const columns = [
 *     ...createColumns<TodoType>([...]),
 *     actionsColumn<TodoType>([
 *         { label: 'Edit', onClick: (row) => openEdit(row) },
 *         { label: 'Delete', variant: 'destructive', onClick: (row) => remove(row.id) },
 *     ]),
 * ];
 * ```
 */
export function actionsColumn<TData>(
    actions: DataTableAction<TData>[],
    options?: {
        /** Column header, read by screen readers only (defaults to "Actions") */
        header?: string;
        /** Column ID (defaults to '_actions') */
        id?: string;
    },
): ColumnDef<TData, unknown> {
    return {
        id: options?.id ?? '_actions',
        header: () => <span className="sr-only">{options?.header || 'Actions'}</span>,
        enableSorting: false,
        enableHiding: false,
        size: 60,
        meta: { align: 'right', pin: 'right' },
        cell: ({ row }) => {
            const data = row.original;
            const visibleActions = actions.filter((a) => !a.hidden?.(data));

            if (visibleActions.length === 0) return null;

            return (
                <div className="-my-1 flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                    {visibleActions.length <= 2 ? (
                        visibleActions.map((action) => (
                            <Button
                                key={action.label}
                                type="button"
                                variant="ghost"
                                size={action.icon ? 'icon-sm' : 'sm'}
                                title={action.label}
                                aria-label={action.icon ? action.label : undefined}
                                disabled={action.disabled?.(data)}
                                onClick={() => action.onClick(data)}
                                className={
                                    action.variant === 'destructive'
                                        ? 'text-muted-foreground hover:bg-destructive-soft hover:text-destructive-text'
                                        : 'text-muted-foreground'
                                }
                            >
                                {action.icon ? <action.icon className="draw-line" /> : action.label}
                            </Button>
                        ))
                    ) : (
                        <ActionsMenu actions={visibleActions} data={data} />
                    )}
                </div>
            );
        },
    };
}

function ActionsMenu<TData>({ actions, data }: { actions: DataTableAction<TData>[]; data: TData }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Row actions"
                    title="Row actions"
                    className="text-muted-foreground data-[state=open]:bg-secondary data-[state=open]:text-foreground"
                >
                    <MoreHorizontal />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[11rem]">
                {actions.map((action, i) => (
                    <React.Fragment key={action.label}>
                        {action.separator && i > 0 && <DropdownMenuSeparator />}
                        <DropdownMenuItem
                            variant={action.variant}
                            disabled={action.disabled?.(data)}
                            onSelect={() => action.onClick(data)}
                        >
                            {action.icon && <action.icon />}
                            {action.label}
                        </DropdownMenuItem>
                    </React.Fragment>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
