import { useMemo, type ReactNode } from 'react';
import { resolveColor } from '../color';
import { formatCompact, formatNumber, formatPercent } from '../format';
import type { ChartColor, Formatter, MarkRadius } from '../types';
import { cx, DRAW_EASE, MARK_RADII, useReveal } from './utils';

export interface BarListItem {
    name: string;
    value: number;
    /** Per-row colour; default the list's `color`. */
    color?: ChartColor;
    /** An icon or flag before the name. */
    icon?: ReactNode;
}

export interface BarListProps<T extends BarListItem> {
    data: T[];
    valueFormatter?: Formatter;
    /** Default `desc`. `none` keeps the given order. */
    sortOrder?: 'desc' | 'asc' | 'none';
    /** Default slot 1. */
    color?: ChartColor;
    /** Render the name, e.g. as a router `<Link>`. Default: the name as text. */
    renderName?: (item: T) => ReactNode;
    /** Makes each row a button. */
    onSelect?: (item: T) => void;
    /** Name of the row in force: it is marked, and says so to a screen reader. With `onSelect`. */
    selected?: string | null;
    /** Header row labels, e.g. `['Page', 'Visits']`. */
    labels?: [ReactNode, ReactNode];
    /**
     * Rows shown; the rest are dropped (fold them first with `groupOther()` to keep the total).
     * Without one, the list shows 100 rows and a "N more not shown" line.
     */
    limit?: number;
    /** Lines are relative to this instead of the largest row: pass the grand total for shares. */
    maxValue?: number;
    /** Print each row's share of `maxValue` (or of the sum) after the value. */
    showPercent?: boolean;
    /** Corner radius of the line ends: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `md`: round. */
    radius?: MarkRadius;
    animate?: boolean;
    /** Shown in place of the rows when there are none. */
    emptyText?: ReactNode;
    className?: string;
}

const MAX_ROWS = 100;

/**
 * A ranked list whose rules are the data: under every row runs a hairline, and the coloured part of it is the row's
 * value. Top pages, referrers, countries. It reads like a table and compares like a chart.
 */
export function BarList<T extends BarListItem>({
    data,
    valueFormatter = formatCompact,
    sortOrder = 'desc',
    color,
    renderName,
    onSelect,
    selected,
    labels,
    limit,
    maxValue,
    showPercent = false,
    radius = 'md',
    animate = true,
    emptyText,
    className,
}: BarListProps<T>) {
    const revealed = useReveal(animate);
    const rows = useMemo(() => {
        const sorted =
            sortOrder === 'none'
                ? data
                : [...data].sort((a, b) => (sortOrder === 'desc' ? b.value - a.value : a.value - b.value));
        return sorted.slice(0, limit ?? MAX_ROWS);
    }, [data, sortOrder, limit]);
    // Without a limit, a long list stops at MAX_ROWS and says how many it left out.
    const hiddenRows = limit === undefined ? data.length - rows.length : 0;
    const max = maxValue ?? rows.reduce((m, r) => Math.max(m, r.value), 0);
    const sum = data.reduce((s, r) => s + Math.max(0, r.value), 0);
    const shareBase = maxValue ?? sum;
    const picking = selected !== undefined && selected !== null;

    return (
        <div data-slot="bar-list" className={cx('flex flex-col text-sm', className)}>
            {labels && (
                <div className="flex justify-between border-b pb-2 text-xs text-muted-foreground">
                    <span>{labels[0]}</span>
                    <span>{labels[1]}</span>
                </div>
            )}
            {rows.length === 0 && emptyText !== undefined && <p className="py-3 text-muted-foreground">{emptyText}</p>}
            {rows.map((item, i) => {
                const width = max > 0 ? Math.min(100, Math.max((item.value / max) * 100, item.value > 0 ? 1 : 0)) : 0;
                const on = picking && selected === item.name;
                const body = (
                    <>
                        {item.icon ? <span className="shrink-0 text-muted-foreground">{item.icon}</span> : null}
                        <span className={cx('min-w-0 flex-1 truncate', on && 'font-medium')}>
                            {renderName ? renderName(item) : item.name}
                        </span>
                        {showPercent && shareBase > 0 ? (
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                {formatPercent(item.value / shareBase, 0)}
                            </span>
                        ) : null}
                        <span className="min-w-10 shrink-0 text-right font-medium tabular-nums">
                            {valueFormatter(item.value)}
                        </span>
                        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-border" />
                        <span
                            aria-hidden="true"
                            data-slot="bar-list-line"
                            className={cx(
                                'absolute bottom-0 left-0 h-0.5 origin-bottom transition-[height,opacity] duration-fast ease-theme group-hover/row:h-1',
                                on && 'h-1',
                                picking && !on && 'opacity-40 group-hover/row:opacity-100',
                            )}
                            style={{
                                borderRadius: MARK_RADII[radius],
                                width: `${width}%`,
                                backgroundColor: resolveColor(item.color ?? color, 1),
                                clipPath: revealed || !animate ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
                                transition: animate
                                    ? `clip-path calc(var(--duration-slow, 360ms) * 1.6) ${DRAW_EASE} calc(var(--duration-slow, 360ms) * ${Math.min(i, 12) * 0.08}), width var(--duration-slow, 360ms) var(--ease, ease-out), height var(--duration-fast, 120ms) var(--ease, ease-out), opacity var(--duration-fast, 120ms) ease`
                                    : undefined,
                            }}
                        />
                    </>
                );
                const rowClass = 'group/row relative flex h-10 w-full items-center gap-3 text-left';
                return onSelect ? (
                    <button
                        key={`${item.name}-${i}`}
                        type="button"
                        aria-pressed={selected === undefined ? undefined : on}
                        onClick={() => onSelect(item)}
                        className={cx(
                            rowClass,
                            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        )}
                    >
                        {body}
                    </button>
                ) : (
                    <div key={`${item.name}-${i}`} className={rowClass}>
                        {body}
                    </div>
                );
            })}
            {hiddenRows > 0 && (
                <p className="pt-3 text-xs text-muted-foreground">{formatNumber(hiddenRows)} more not shown</p>
            )}
        </div>
    );
}
