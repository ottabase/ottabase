import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from './utils';

export interface TooltipItem {
    key: string;
    label: ReactNode;
    value: ReactNode;
    /** A second, quieter figure after the value: a share, a unit. */
    note?: ReactNode;
    /** Key colour; omitted draws no key. */
    color?: string;
    /** The key: a short stroke, as the line it stands for (default), or a square for a filled mark. */
    shape?: 'line' | 'square';
    /** Draw the row quieter (a hidden series, a secondary figure). */
    muted?: boolean;
}

export interface TooltipContentProps {
    title?: ReactNode;
    items: TooltipItem[];
    /** A row under a rule: the stack total, a conversion rate. */
    footer?: TooltipItem;
    className?: string;
}

function Figures({ item }: { item: TooltipItem }) {
    return (
        <span className="whitespace-nowrap font-semibold tabular-nums">
            {item.value}
            {item.note !== undefined && item.note !== null ? (
                <span className="ml-1.5 font-normal text-muted-foreground">{item.note}</span>
            ) : null}
        </span>
    );
}

/** The standard tooltip body: a title, keyed rows, an optional total. Reuse it from `renderTooltip`. */
export function TooltipContent({ title, items, footer, className }: TooltipContentProps) {
    return (
        <div className={cx('min-w-32 max-w-72 text-xs', className)}>
            {title !== undefined && title !== '' ? (
                <div className="mb-1.5 text-pretty break-words text-muted-foreground">{title}</div>
            ) : null}
            <ul className="space-y-1">
                {items.map((item) => (
                    <li key={item.key} className={cx('flex items-center gap-2', item.muted && 'opacity-60')}>
                        {item.color ? (
                            <span
                                aria-hidden="true"
                                className={cx(
                                    'shrink-0',
                                    item.shape === 'square' ? 'size-2 rounded-[2px]' : 'h-0.5 w-2.5 rounded-full',
                                )}
                                style={{ backgroundColor: item.color }}
                            />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate pr-3 text-subtle-foreground">{item.label}</span>
                        <Figures item={item} />
                    </li>
                ))}
                {footer ? (
                    <li className="mt-1.5 flex items-center gap-2 border-t pt-1.5">
                        <span className="flex-1 pr-3 text-subtle-foreground">{footer.label}</span>
                        <Figures item={footer} />
                    </li>
                ) : null}
            </ul>
        </div>
    );
}

export interface ChartTooltipProps {
    /** Where the tooltip points, in the container's pixel space. */
    anchor: { x: number; y: number };
    /** The container's size; the tooltip stays inside it. */
    bounds: { width: number; height: number };
    children: ReactNode;
    className?: string;
}

const OFFSET = 14;

/**
 * A floating panel beside an anchor inside a `relative` container. It measures itself, sits to the right of the anchor,
 * goes left when that runs out of room, stays inside the chart, and glides from one reading to the next instead of
 * jumping.
 */
export function ChartTooltip({ anchor, bounds, children, className }: ChartTooltipProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    const [placed, setPlaced] = useState(false);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
        // Re-measure whenever the body changes; the same-size guard stops a render loop.
    }, [children]);
    // It lands where it belongs first, and only then starts to glide.
    useLayoutEffect(() => {
        if (!size || placed) return;
        const id = requestAnimationFrame(() => setPlaced(true));
        return () => cancelAnimationFrame(id);
    }, [size, placed]);

    const w = size?.w ?? 0;
    const h = size?.h ?? 0;
    let left = anchor.x + OFFSET;
    if (left + w > bounds.width) left = anchor.x - OFFSET - w;
    if (left < 0) left = Math.max(0, Math.min(anchor.x + OFFSET, bounds.width - w));
    const top = Math.max(0, Math.min(anchor.y - h / 2, bounds.height - h));

    return (
        <div
            ref={ref}
            role="tooltip"
            data-slot="chart-tooltip"
            className={cx(
                'pointer-events-none absolute left-0 top-0 z-10 w-max rounded-md border bg-popover px-3 py-2.5 text-popover-foreground shadow-md',
                placed && 'transition-transform duration-fast ease-theme',
                className,
            )}
            style={{
                transform: `translate(${Math.round(left)}px, ${Math.round(top)}px)`,
                visibility: size ? 'visible' : 'hidden',
            }}
        >
            {children}
        </div>
    );
}
