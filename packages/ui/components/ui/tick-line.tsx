import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/** `ink` it is so · `off` it is not · `good` and `bad` when the difference needs a colour. */
export type TickTone = 'ink' | 'off' | 'good' | 'bad';

const TICK: Record<TickTone, string> = {
    ink: 'h-full bg-foreground',
    off: 'h-2/5 bg-input',
    good: 'h-full bg-success',
    bad: 'h-full bg-destructive',
};

export interface TickLineProps {
    ticks: { id: string; tone: TickTone }[];
    /** What the line says, for someone who cannot see it: "11 of 14 permissions". */
    label: string;
    className?: string;
}

/** A set drawn as one line of ticks, one for each thing, in the order of the list it stands for. */
export function TickLine({ ticks, label, className }: TickLineProps) {
    return (
        <span
            role="img"
            aria-label={label}
            data-slot="tick-line"
            className={cn('inline-flex h-4 items-center gap-[3px]', className)}
        >
            {ticks.map((tick) => (
                <span
                    key={tick.id}
                    className={cn(
                        'w-[2.5px] shrink-0 rounded-full transition-all duration-slow ease-theme',
                        TICK[tick.tone],
                    )}
                />
            ))}
        </span>
    );
}
