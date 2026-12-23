import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/* A placeholder where content will be: the subtle fill with a shimmer sweeping across it. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="skeleton"
            className={cn(
                'rounded-sm bg-[linear-gradient(90deg,hsl(var(--muted))_0%,hsl(var(--secondary))_50%,hsl(var(--muted))_100%)] bg-[length:200%_100%] motion-safe:animate-shimmer',
                className,
            )}
            {...props}
        />
    );
}

export interface SkeletonRowsProps extends React.HTMLAttributes<HTMLDivElement> {
    /** What is on its way, for a screen reader: "Loading people". */
    label: string;
    rows?: number;
    /** A second, shorter line under the first, as in a row with a name and an address. */
    lines?: 1 | 2;
}

/** Uneven on purpose: real rows are, and an even stack of bars reads as a broken table. */
const WIDTHS = ['w-2/5', 'w-1/4', 'w-1/3', 'w-1/2', 'w-1/4', 'w-2/5'];

/** The rows a list is about to have: the same frame and hairlines, with a bar where each word will be. */
function SkeletonRows({ label, rows = 6, lines = 2, className, ...props }: SkeletonRowsProps) {
    return (
        <div
            data-slot="skeleton-rows"
            role="status"
            aria-busy="true"
            className={cn('divide-y overflow-hidden rounded-xl border', className)}
            {...props}
        >
            <span className="sr-only">{label}</span>
            {Array.from({ length: rows }, (_, index) => (
                <div key={index} className={cn('flex items-center gap-8 px-4', lines === 2 ? 'h-16' : 'h-11')}>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <Skeleton className={cn('h-2.5', WIDTHS[index % WIDTHS.length])} />
                        {lines === 2 && (
                            <Skeleton className={cn('h-2 opacity-70', WIDTHS[(index + 2) % WIDTHS.length])} />
                        )}
                    </div>
                    <Skeleton className="hidden h-2.5 w-20 sm:block" />
                    <Skeleton className="h-2.5 w-12" />
                </div>
            ))}
        </div>
    );
}

export { Skeleton, SkeletonRows };
