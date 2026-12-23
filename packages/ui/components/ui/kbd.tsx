'use client';

import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/* A key: mono, 11px, the strong border with a 2px bottom edge, on the surface. */
export interface KbdProps extends React.ComponentProps<'kbd'> {
    /** Go down when the real key does. Give the `KeyboardEvent.key` it stands for ("Control", "k"). */
    live?: string;
}

function Kbd({ className, live, ...props }: KbdProps) {
    const [down, setDown] = React.useState(false);
    React.useEffect(() => {
        if (!live) return;
        const is = (event: KeyboardEvent) => event.key?.toLowerCase() === live.toLowerCase(); // autofill sends keys without one
        const press = (event: KeyboardEvent) => is(event) && setDown(true);
        const release = (event: KeyboardEvent) => is(event) && setDown(false);
        // Leaving the window with a key held never sends its keyup
        const lift = () => setDown(false);
        window.addEventListener('keydown', press);
        window.addEventListener('keyup', release);
        window.addEventListener('blur', lift);
        return () => {
            window.removeEventListener('keydown', press);
            window.removeEventListener('keyup', release);
            window.removeEventListener('blur', lift);
        };
    }, [live]);

    return (
        <kbd
            data-slot="kbd"
            data-down={down || undefined}
            className={cn(
                'pointer-events-none inline-flex h-5 w-fit min-w-5 select-none items-center justify-center gap-1 whitespace-nowrap rounded-[5px] border border-border bg-card shadow-[0_1.5px_0_hsl(var(--input))] transition duration-fast ease-theme data-[down]:translate-y-[1.5px] data-[down]:border-primary data-[down]:text-accent-foreground data-[down]:shadow-none px-1.5 font-mono text-[11px] font-medium text-subtle-foreground',
                "[&_svg:not([class*='size-'])]:size-3",
                '[[data-slot=tooltip-content]_&]:border-background/30 [[data-slot=tooltip-content]_&]:bg-background/20 [[data-slot=tooltip-content]_&]:text-background',
                className,
            )}
            {...props}
        />
    );
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
    return <kbd data-slot="kbd-group" className={cn('inline-flex items-center gap-1', className)} {...props} />;
}

export { Kbd, KbdGroup };
