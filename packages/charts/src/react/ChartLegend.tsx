import type { ReactNode } from 'react';
import { cx } from './utils';

export interface LegendItem {
    key: string;
    label: ReactNode;
    color: string;
    /** Shown after the label in tabular figures (a donut's slice value). */
    value?: ReactNode;
    /** The key: a filled square (bars, areas), a short line (line series), or a group's point shape. Default `square`. */
    shape?: 'square' | 'line' | 'dot' | 'diamond' | 'triangle' | 'cross';
}

export interface ChartLegendProps {
    items: LegendItem[];
    /** Keys currently hidden; their key is drawn hollow. */
    hidden?: ReadonlySet<string>;
    /** Makes each entry a toggle button. */
    onToggle?: (key: string) => void;
    /** Called with the hovered or focused key, and null when it leaves: emphasise that series. */
    onHover?: (key: string | null) => void;
    /** Wrap entries horizontally (default) or list them in a column. */
    direction?: 'row' | 'column';
    className?: string;
}

const POINT: Partial<Record<NonNullable<LegendItem['shape']>, string>> = {
    dot: 'M5 1a4 4 0 1 1 0 8a4 4 0 1 1 0-8Z',
    square: 'M1.5 1.5h7v7h-7Z',
    diamond: 'M5 .4 9.6 5 5 9.6.4 5Z',
    triangle: 'M5 .8 9.4 8.8H.6Z',
    cross: 'M3.4.6h3.2v2.8h2.8v3.2H6.6v2.8H3.4V6.6H.6V3.4h2.8Z',
};

function Swatch({ color, shape = 'square', off }: { color: string; shape?: LegendItem['shape']; off: boolean }) {
    if (shape === 'line') {
        return (
            <span
                aria-hidden="true"
                className={cx(
                    'h-0.5 shrink-0 rounded-full transition-[width] duration-normal ease-theme',
                    off ? 'mr-2.5 w-1' : 'w-3.5',
                )}
                style={{ backgroundColor: color }}
            />
        );
    }
    return (
        <svg aria-hidden="true" width={10} height={10} viewBox="0 0 10 10" className="shrink-0 overflow-visible">
            <path
                d={POINT[shape]}
                strokeWidth={1.5}
                strokeLinejoin="round"
                className="transition-[fill-opacity] duration-normal ease-theme"
                style={{ fill: color, stroke: color }}
                fillOpacity={off ? 0 : 1}
            />
        </svg>
    );
}

/** The keys of a chart. Colour never works alone: every key carries its label, and points carry their shape. */
export function ChartLegend({ items, hidden, onToggle, onHover, direction = 'row', className }: ChartLegendProps) {
    const column = direction === 'column';
    return (
        <ul
            data-slot="chart-legend"
            className={cx('flex text-xs', column ? 'flex-col' : 'flex-wrap gap-x-4', className)}
            onPointerLeave={onHover ? () => onHover(null) : undefined}
        >
            {items.map((item) => {
                const off = hidden?.has(item.key) ?? false;
                const body = (
                    <>
                        <Swatch color={item.color} shape={item.shape} off={off} />
                        <span
                            className={cx(
                                'min-w-0 truncate text-subtle-foreground transition-colors duration-fast ease-theme',
                                onToggle && 'group-hover:text-foreground',
                                off && 'text-faint-foreground line-through',
                                column && 'flex-1',
                            )}
                        >
                            {item.label}
                        </span>
                        {item.value !== undefined ? (
                            <span className="font-medium tabular-nums text-foreground">{item.value}</span>
                        ) : null}
                    </>
                );
                const hover = onHover ? { onPointerEnter: () => onHover(item.key) } : {};
                return (
                    <li key={item.key} className="flex min-w-0 max-w-full" {...hover}>
                        {onToggle ? (
                            <button
                                type="button"
                                aria-pressed={!off}
                                onClick={() => onToggle(item.key)}
                                onFocus={onHover ? () => onHover(item.key) : undefined}
                                onBlur={onHover ? () => onHover(null) : undefined}
                                className="group flex h-8 min-w-0 items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                                {body}
                            </button>
                        ) : (
                            <span className={cx('flex min-w-0 items-center gap-2', column ? 'h-7 flex-1' : 'h-6')}>
                                {body}
                            </span>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
