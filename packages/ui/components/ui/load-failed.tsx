import * as React from 'react';
import { RefreshCw } from 'lucide-react';

import { cn } from '@ottabase/ui/lib/utils';
import { Button } from './button';

export interface LoadFailedProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
    /** What is not here, as the start of a sentence: "The posts". */
    what: string;
    /** Why, in the words of whoever refused. Extra detail (a hint, a command) goes under it as children. */
    reason?: React.ReactNode;
    /** Ask again. Leave it out only when asking again cannot help (a missing permission). */
    onRetry?: () => void;
    retrying?: boolean;
    /** The heading level, for when this is all the page says: 1. Left out, it is a line of text in a page that has one. */
    level?: 1 | 2 | 3;
}

/**
 * The one way a list, a page or a panel says that it did not load: what is missing, why, and the way to try again. It
 * stands where the content would be. A request the person made (a save, a delete) answers with a toast instead.
 */
const LoadFailed = React.forwardRef<HTMLDivElement, LoadFailedProps>(
    ({ what, reason, onRetry, retrying = false, level, children, className, ...props }, ref) => {
        const Title = level ? (`h${level}` as const) : 'p';
        return (
            <div
                ref={ref}
                role="alert"
                data-slot="load-failed"
                className={cn(
                    'flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-xl border border-dashed border-input px-5 py-5 sm:px-6',
                    className,
                )}
                {...props}
            >
                <div className="flex min-w-0 max-w-[62ch] flex-col gap-1">
                    <Title className="font-heading text-[0.9375rem] font-semibold tracking-[-0.015em] text-destructive-text">
                        {what} did not load
                    </Title>
                    {reason && <p className="text-pretty text-sm leading-relaxed text-subtle-foreground">{reason}</p>}
                    {children && <div className="flex flex-col gap-1 text-sm text-subtle-foreground">{children}</div>}
                </div>
                {onRetry && (
                    <Button type="button" variant="outline" size="sm" loading={retrying} onClick={onRetry}>
                        <RefreshCw className="draw-line" />
                        Try again
                    </Button>
                )}
            </div>
        );
    },
);
LoadFailed.displayName = 'LoadFailed';

export { LoadFailed };
