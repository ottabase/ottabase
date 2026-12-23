'use client';

import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import { RollingNumber } from './rolling-number';
import type { Tone } from './status-language';

/*
 * The stat tile of Design System v1: label, value, context. Numbers before
 * narrative — "3 of 5" reads before the bar, the list or the record. A tile
 * with an onClick is a button that filters the list below it; `pressed` marks
 * the active filter.
 */
export interface StatProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
    label: React.ReactNode;
    value: React.ReactNode;
    /** The denominator or unit after the number: " of 5", " runs". */
    unit?: React.ReactNode;
    /** One line of context under the number. */
    foot?: React.ReactNode;
    /** Only an exception earns a tone; a healthy count stays neutral. */
    tone?: Tone;
    pressed?: boolean;
}

export const Stat = React.forwardRef<HTMLElement, StatProps>(
    ({ label, value, unit, foot, tone, pressed, className, onClick, ...props }, ref) => {
        const Comp = onClick ? 'button' : 'div';
        return (
            <Comp
                ref={ref as React.Ref<HTMLButtonElement & HTMLDivElement>}
                data-slot="stat"
                data-interactive={onClick ? true : undefined}
                data-tone={tone}
                type={onClick ? 'button' : undefined}
                aria-pressed={onClick ? !!pressed : undefined}
                onClick={onClick}
                className={cn(
                    'flex min-w-0 flex-col gap-2 rounded-lg border bg-card px-5 py-4 text-left text-card-foreground shadow-xs',
                    pressed && 'border-primary shadow-[inset_0_0_0_1px_hsl(var(--primary))]',
                    className,
                )}
                {...props}
            >
                <span
                    data-slot="stat-label"
                    className="flex items-center gap-1.5 text-sm font-medium text-subtle-foreground"
                >
                    {tone ? (
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[color:var(--t-solid)]" />
                    ) : null}
                    {label}
                </span>
                <span
                    data-slot="stat-value"
                    className="font-heading text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums"
                >
                    {typeof value === 'number' || typeof value === 'string' ? <RollingNumber value={value} /> : value}
                    {unit ? <small className="ml-0.5 text-base font-medium text-muted-foreground">{unit}</small> : null}
                </span>
                {foot ? (
                    <span data-slot="stat-foot" className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {foot}
                    </span>
                ) : null}
            </Comp>
        );
    },
);
Stat.displayName = 'Stat';

/**
 * Stats that belong together, as one strip with hairlines between them instead of a row of separate cards. It lays out
 * as many as fit; the strip owns the edge, the tiles inside it have none.
 */
export function StatGroup({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            data-slot="stat-group"
            className={cn(
                'grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-px overflow-hidden rounded-xl border bg-card shadow-xs [&>[data-slot=stat]]:rounded-none [&>[data-slot=stat]]:border-0 [&>[data-slot=stat]]:shadow-[0_0_0_1px_hsl(var(--border))]',
                // The tile that filters the list below is underlined, like the tab it is
                '[&>[data-slot=stat][aria-pressed=true]]:shadow-[0_0_0_1px_hsl(var(--border)),inset_0_-2px_0_hsl(var(--primary))]',
                className,
            )}
            {...props}
        />
    );
}
