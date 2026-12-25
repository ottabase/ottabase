import { useId, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { cx } from './utils';

export interface ChartRegionProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
    ref?: Ref<HTMLDivElement>;
    /** Accessible name of the chart. */
    title?: string;
    /** Nothing to read (empty or loading): the chart leaves the tab order. */
    inert?: boolean;
    loading?: boolean;
    /** How to read it without a pointer, said once on focus. */
    hint?: string;
    /** What the arrow keys just landed on. Spoken politely; set it from the keyboard only, never from hover. */
    readout?: string;
    children: ReactNode;
}

/**
 * The box a chart is drawn in, and everything a reader without a pointer needs from it: a name, a place in the tab
 * order, one line on which keys to use, and a voice for the reading they land on. The drawing inside is `aria-hidden`;
 * its numbers are in the data table beside it.
 */
export function ChartRegion({
    ref,
    title,
    inert,
    loading,
    hint = 'Use the arrow keys to read each value.',
    readout,
    className,
    children,
    ...props
}: ChartRegionProps) {
    const id = useId();
    return (
        <div
            ref={ref}
            role="group"
            aria-roledescription="chart"
            aria-label={title}
            aria-describedby={inert ? undefined : id}
            aria-busy={loading || undefined}
            tabIndex={inert ? undefined : 0}
            className={cx(
                'relative rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring',
                className,
            )}
            {...props}
        >
            {children}
            {!inert && (
                <>
                    <span id={id} hidden>
                        {hint}
                    </span>
                    <span className="sr-only" aria-live="polite" data-slot="chart-readout">
                        {readout}
                    </span>
                </>
            )}
        </div>
    );
}

/** Nothing to draw, said on the line the data would have drawn. */
export function ChartEmpty({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div
            data-slot="chart-empty"
            className={cx(
                'flex h-full w-full items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-linear-to-l before:from-chart-axis before:to-transparent after:h-px after:flex-1 after:bg-linear-to-r after:from-chart-axis after:to-transparent',
                className,
            )}
        >
            <div className="max-w-[min(42ch,68%)] text-balance text-center">{children}</div>
        </div>
    );
}
