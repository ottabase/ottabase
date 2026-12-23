// ============================================================
// @ottabase/ui-datatable - DataTableColumnHeader
// ============================================================
// Column header with a small menu: sort ascending / descending
// (choosing the active one clears sorting) and hide column.
// ============================================================

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import type { Column } from '@tanstack/react-table';
import { clsx } from 'clsx';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, EyeOff } from 'lucide-react';
import { useState } from 'react';

interface DataTableColumnHeaderProps<TData, TValue> {
    column: Column<TData, TValue>;
    title: string;
    className?: string;
}

/**
 * Sortable column header. A click opens the menu; the current sort shows as an arrow in the
 * primary colour. Columns that can neither sort nor hide render as plain text.
 *
 * The menu is drawn outside the table (a portal, placed from the button and kept inside the
 * window), because the table's container clips and scrolls whatever is inside it.
 */
export function DataTableColumnHeader<TData, TValue>({
    column,
    title,
    className,
}: DataTableColumnHeaderProps<TData, TValue>) {
    const meta = column.columnDef.meta as Record<string, unknown> | undefined;
    const headerClassName = (meta?.headerClassName as string) ?? '';
    const canSort = column.getCanSort();
    const canHide = column.getCanHide();
    const [open, setOpen] = useState(false);

    // Both headers are inline-flex: the cell's text alignment places an inline box, so a right-aligned
    // header stays right.
    if (!canSort && !canHide) {
        return <div className={clsx('inline-flex items-center', headerClassName, className)}>{title}</div>;
    }

    const sorted = column.getIsSorted();
    // Choosing the active direction again clears the sort.
    const sort = (direction: 'asc' | 'desc') => {
        if (sorted === direction) column.clearSorting();
        else column.toggleSorting(direction === 'desc');
    };

    return (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className={clsx(
                        'group -ml-2 inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors duration-normal hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                        open && 'text-foreground',
                        headerClassName,
                        className,
                    )}
                >
                    {title}
                    {canSort &&
                        (sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-primary" />
                        ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-primary" />
                        ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40 transition-opacity duration-normal group-hover:opacity-70" />
                        ))}
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" className="min-w-[200px]">
                {canSort && (
                    <>
                        <DropdownMenuItem onSelect={() => sort('asc')}>
                            <ArrowUp />
                            <span className="flex-1">Ascending</span>
                            <span className="text-[0.6875rem] text-muted-foreground">smallest first</span>
                            {sorted === 'asc' && <Check className="!size-3.5 !text-primary" />}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => sort('desc')}>
                            <ArrowDown />
                            <span className="flex-1">Descending</span>
                            <span className="text-[0.6875rem] text-muted-foreground">largest first</span>
                            {sorted === 'desc' && <Check className="!size-3.5 !text-primary" />}
                        </DropdownMenuItem>
                    </>
                )}
                {canSort && canHide && <DropdownMenuSeparator />}
                {canHide && (
                    <DropdownMenuItem onSelect={() => column.toggleVisibility(false)}>
                        <EyeOff />
                        Hide column
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
