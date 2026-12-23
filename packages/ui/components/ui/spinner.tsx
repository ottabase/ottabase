import { cn } from '@ottabase/ui/lib/utils';
import * as React from 'react';

/* The one spinner: a line that keeps drawing itself round. The motion is in styles/ui.css (`.spin-line`). */
function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
    return (
        <svg
            role="status"
            aria-label="Loading"
            data-slot="spinner"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={cn('spin-line size-4 shrink-0', className)}
            {...props}
        >
            <circle cx="12" cy="12" r="9" opacity="0.2" />
            <circle cx="12" cy="12" r="9" pathLength={1} data-line="" />
        </svg>
    );
}

export { Spinner };
