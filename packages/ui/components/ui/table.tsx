import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/*
 * The one table pattern of Design System v1: a sticky head on the subtle fill
 * in small quiet text, 44px rows, hover on the subtle fill, a selected
 * row on the accent fill. Numbers right-aligned and tabular (`text-right`),
 * keys and versions mono (`font-mono text-xs`), the primary column a title
 * with a meta line under it.
 */
function Table({ className, ...props }: React.ComponentProps<'table'>) {
    return (
        <div data-slot="table-container" className="relative w-full overflow-x-auto">
            <table data-slot="table" className={cn('w-full caption-bottom text-sm', className)} {...props} />
        </div>
    );
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
    return (
        <thead
            data-slot="table-header"
            className={cn('sticky top-0 z-[1] bg-muted [&_tr]:border-b', className)}
            {...props}
        />
    );
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
    return <tbody data-slot="table-body" className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
    return (
        <tfoot
            data-slot="table-footer"
            className={cn('border-t bg-muted font-medium [&>tr]:last:border-b-0', className)}
            {...props}
        />
    );
}

/** `interactive`: the row opens something. A stroke is drawn down its leading edge under the pointer. */
function TableRow({ className, interactive, ...props }: React.ComponentProps<'tr'> & { interactive?: boolean }) {
    return (
        <tr
            data-slot="table-row"
            data-row={interactive ? 'interactive' : undefined}
            className={cn(
                interactive && 'cursor-pointer',
                'border-b transition duration-fast ease-theme hover:bg-muted/60 data-[state=selected]:bg-accent',
                className,
            )}
            {...props}
        />
    );
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                'h-9 whitespace-nowrap px-3 text-left align-middle text-xs font-medium text-muted-foreground first:pl-4 last:pr-4 [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
                className,
            )}
            {...props}
        />
    );
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
    return (
        <td
            data-slot="table-cell"
            className={cn(
                'h-11 whitespace-nowrap px-3 py-2 align-middle first:pl-4 last:pr-4 [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]',
                className,
            )}
            {...props}
        />
    );
}

function TableCaption({ className, ...props }: React.ComponentProps<'caption'>) {
    return (
        <caption data-slot="table-caption" className={cn('mt-4 text-sm text-muted-foreground', className)} {...props} />
    );
}

export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow };
