// ============================================================
// @ottabase/ui-datatable - DataTableViewOptions
// ============================================================
// How the table is shown: which columns, how tall the rows are
// ============================================================

import {
    Button,
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import type { Table } from '@tanstack/react-table';
import { SlidersHorizontal } from 'lucide-react';

interface DataTableViewOptionsProps<TData> {
    table: Table<TData>;
    /** Compact rows, and what to do when the person changes it. Without a handler the choice is not offered. */
    compact?: boolean;
    onCompactChange?: (compact: boolean) => void;
}

/**
 * The View menu: a checkbox per hideable column and one for compact rows. It stays open while
 * boxes are ticked, and its button says how many columns are out of sight.
 */
export function DataTableViewOptions<TData>({
    table,
    compact = false,
    onCompactChange,
}: DataTableViewOptionsProps<TData>) {
    const hideableColumns = table.getAllColumns().filter((column) => column.getCanHide());
    const hidden = hideableColumns.filter((column) => !column.getIsVisible()).length;

    if (hideableColumns.length === 0) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" className="px-3">
                    <SlidersHorizontal className="draw-line text-muted-foreground" />
                    View
                    {hidden > 0 && <span className="font-normal text-muted-foreground">{hidden} hidden</span>}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto"
            >
                <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                {hideableColumns.map((column) => (
                    <DropdownMenuCheckboxItem
                        key={column.id}
                        checked={column.getIsVisible()}
                        onCheckedChange={(checked) => column.toggleVisibility(checked)}
                        // Several at a time: the menu closes when the person is done, not after each
                        onSelect={(event) => event.preventDefault()}
                    >
                        <span className="truncate">
                            {typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id}
                        </span>
                    </DropdownMenuCheckboxItem>
                ))}
                {hidden > 0 && (
                    <DropdownMenuItem
                        inset
                        className="text-muted-foreground"
                        onSelect={(event) => {
                            event.preventDefault();
                            table.toggleAllColumnsVisible(true);
                        }}
                    >
                        Show all
                    </DropdownMenuItem>
                )}
                {onCompactChange && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuCheckboxItem
                            checked={compact}
                            onCheckedChange={onCompactChange}
                            onSelect={(event) => event.preventDefault()}
                        >
                            Compact rows
                        </DropdownMenuCheckboxItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
