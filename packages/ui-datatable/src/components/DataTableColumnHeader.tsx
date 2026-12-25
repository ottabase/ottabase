// ============================================================
// @ottabase/ui-datatable - DataTableColumnHeader
// ============================================================
// Column header with a small menu: sort ascending / descending
// (choosing the active one clears sorting) and hide column.
// ============================================================

import {
    cn,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import type { Column } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, EyeOff } from 'lucide-react';
import { useState } from 'react';

interface DataTableColumnHeaderProps<TData, TValue> {
    column: Column<TData, TValue>;
    title: string;
    className?: string;
}

/** What "ascending" means for this column, in the words a person would use. */
function directionHints(format: unknown): { asc: string; desc: string } {
    switch (format) {
        case 'date':
        case 'datetime':
            return { asc: 'Oldest first', desc: 'Newest first' };
        case 'currency':
        case 'percentage':
        case 'number':
            return { asc: 'Lowest first', desc: 'Highest first' };
        case 'boolean':
            return { asc: 'No first', desc: 'Yes first' };
        default:
            return { asc: 'A to Z', desc: 'Z to A' };
    }
}

/**
 * Sortable column header. A click opens the menu; the current sort shows as an arrow in the
 * primary colour that turns over when the direction does. Columns that can neither sort nor hide
 * render as plain text.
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
    const alignRight = meta?.align === 'right';
    const canSort = column.getCanSort();
    const canHide = column.getCanHide();
    const [open, setOpen] = useState(false);

    if (!canSort && !canHide) {
        return (
            <div className={cn('flex items-center', alignRight && 'justify-end', headerClassName, className)}>
                {title}
            </div>
        );
    }

    const sorted = column.getIsSorted();
    const hints = directionHints(meta?.format);
    // Choosing the active direction again clears the sort.
    const sort = (direction: 'asc' | 'desc') => {
        if (sorted === direction) column.clearSorting();
        else column.toggleSorting(direction === 'desc');
    };

    return (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
                {/* inline-flex: the cell's text alignment places an inline box, so a right-aligned header stays right. */}
                <button
                    type="button"
                    className={cn(
                        'group/head inline-flex h-7 items-center gap-1 rounded-sm px-2 transition duration-fast ease-theme hover:bg-secondary hover:text-foreground',
                        // The label lines up with the cells under it; the padding is only the target
                        alignRight ? '-mr-2 flex-row-reverse' : '-ml-2',
                        open && 'bg-secondary text-foreground',
                        headerClassName,
                        className,
                    )}
                >
                    {title}
                    {canSort &&
                        (sorted ? (
                            <ArrowUp
                                className={cn(
                                    'size-3.5 text-primary transition-transform duration-normal ease-theme',
                                    sorted === 'desc' && 'rotate-180',
                                )}
                            />
                        ) : (
                            <ChevronsUpDown className="size-3.5 text-faint-foreground transition duration-fast ease-theme group-hover/head:text-foreground" />
                        ))}
                </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align={alignRight ? 'end' : 'start'}>
                {canSort && (
                    <>
                        {(['asc', 'desc'] as const).map((direction) => (
                            <DropdownMenuItem key={direction} onSelect={() => sort(direction)}>
                                {direction === 'asc' ? <ArrowUp /> : <ArrowDown />}
                                <span className="flex-1">{direction === 'asc' ? 'Ascending' : 'Descending'}</span>
                                <span className="text-xs text-muted-foreground">{hints[direction]}</span>
                                {sorted === direction && <Check className="draw-in !text-primary" />}
                            </DropdownMenuItem>
                        ))}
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
