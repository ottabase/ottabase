import { delta as computeDelta, formatDelta } from '../format';
import { cx } from './utils';

export interface DeltaProps {
    current: number;
    previous: number;
    /** Down is good (errors, latency, churn): flips the colours, not the arrow. */
    invert?: boolean;
    digits?: number;
    className?: string;
}

/** "+12.5%" with its arrow, in the tone of the change. Fits a `Stat` tile's `foot`. */
export function Delta({ current, previous, invert = false, digits = 1, className }: DeltaProps) {
    const d = computeDelta(current, previous);
    const good = d.direction === 'flat' ? null : (d.direction === 'up') !== invert;
    return (
        <span
            data-slot="delta"
            data-direction={d.direction}
            className={cx(
                'inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium tabular-nums',
                good === null ? 'text-muted-foreground' : good ? 'text-success-text' : 'text-destructive-text',
                className,
            )}
        >
            {/* One stroke: up, down, or level when nothing changed. */}
            <svg
                aria-hidden="true"
                viewBox="0 0 10 10"
                className="size-[0.75em] shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path
                    d={
                        d.direction === 'up'
                            ? 'M1.5 8.5 8 2M3.5 2H8v4.5'
                            : d.direction === 'down'
                              ? 'M1.5 1.5 8 8M3.5 8H8V3.5'
                              : 'M1.5 5h7'
                    }
                />
            </svg>
            {formatDelta(d, digits)}
        </span>
    );
}
