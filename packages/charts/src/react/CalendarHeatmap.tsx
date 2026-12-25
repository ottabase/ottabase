import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CHART_CHROME, resolveColor } from '../color';
import { dateFormatter, formatNumber } from '../format';
import { computeCalendar, type CalendarCell, type CalendarOptions } from '../layout/calendar';
import type { ChartColor, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { cx, MARK_RADII, SR_ROWS, srCaption, TICK_CLASS } from './utils';

export interface CalendarHeatmapProps extends CalendarOptions {
    /** Default slot 1. */
    color?: ChartColor;
    /** Cell size in px. Default 11. */
    cellSize?: number;
    /** Gap between cells in px. Default 3. */
    gap?: number;
    valueFormatter?: Formatter;
    /** Name of the counted thing in the tooltip: "3 commits". Default "". */
    unit?: string;
    /** "Less … More" key under the grid. Default on. */
    showLegend?: boolean;
    onCellClick?: (cell: CalendarCell) => void;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    title?: string;
    className?: string;
}

const WEEKDAYS_MON = ['Mon', '', 'Wed', '', 'Fri', '', ''];
const WEEKDAYS_SUN = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
const LONG_DATE = dateFormatter('day', { timeZone: 'UTC' });

/** One cell per day over the past year (or `weeks`), darker for busier days. */
export function CalendarHeatmap({
    color,
    cellSize = 11,
    gap = 3,
    valueFormatter = formatNumber,
    unit = '',
    showLegend = true,
    onCellClick,
    radius = 'sm',
    title,
    className,
    ...options
}: CalendarHeatmapProps) {
    const { data, index, value, end, weeks, levels, weekStart = 1 } = options;
    const [active, setActive] = useState<CalendarCell | null>(null);
    const [readout, setReadout] = useState('');
    const scroller = useRef<HTMLDivElement>(null);
    const layout = useMemo(
        () => computeCalendar({ data, index, value, end, weeks, levels, weekStart }),
        [data, index, value, end, weeks, levels, weekStart],
    );
    const fill = resolveColor(color, 1);
    const step = cellSize + gap;
    const left = 28;
    const top = 16;
    const width = left + layout.columns * step;
    const height = top + 7 * step;
    const weekdays = weekStart === 1 ? WEEKDAYS_MON : WEEKDAYS_SUN;
    const opacity = (level: number) => (level === 0 ? 1 : 0.22 + (0.78 * level) / layout.levels);
    const counted = (c: CalendarCell) => `${valueFormatter(c.value)}${unit ? ` ${unit}` : ''}`;

    // Narrower than its year, the grid opens at the end that matters: today.
    useEffect(() => {
        const el = scroller.current;
        if (el) el.scrollLeft = el.scrollWidth;
    }, [width]);

    /** Up and down a week, left and right across them. */
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const at = active ? layout.cells.indexOf(active) : layout.cells.length - 1;
        const last = layout.cells.length - 1;
        const moves: Record<string, number> = {
            ArrowUp: at - 1,
            ArrowDown: at + 1,
            ArrowLeft: at - 7,
            ArrowRight: at + 7,
            Home: 0,
            End: last,
        };
        if (e.key in moves) {
            e.preventDefault();
            const cell = layout.cells[Math.min(Math.max(active ? (moves[e.key] as number) : last, 0), last)];
            if (!cell) return;
            setActive(cell);
            setReadout(`${LONG_DATE(cell.date)}: ${counted(cell)}`);
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && active && onCellClick) {
            e.preventDefault();
            onCellClick(active);
        }
    };
    const listed = useMemo(() => layout.cells.filter((c) => c.value > 0).slice(-SR_ROWS), [layout]);

    return (
        <div data-slot="calendar-heatmap" className={cx('flex flex-col gap-2', className)}>
            <ChartRegion
                title={title}
                hint={`Use the arrow keys to move by day and by week.${onCellClick ? ' Press Enter to open a day.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setActive(null);
                    setReadout('');
                }}
            >
                <div ref={scroller} className="overflow-x-auto">
                    <svg
                        width={width}
                        height={height}
                        aria-hidden="true"
                        className="block"
                        onPointerLeave={() => setActive(null)}
                    >
                        {layout.months.map((m) => (
                            <text key={`${m.label}-${m.col}`} x={left + m.col * step} y={10} className={TICK_CLASS}>
                                {m.label}
                            </text>
                        ))}
                        {weekdays.map((d, row) =>
                            d ? (
                                <text
                                    key={d}
                                    x={0}
                                    y={top + row * step + cellSize / 2}
                                    dominantBaseline="middle"
                                    className={TICK_CLASS}
                                >
                                    {d}
                                </text>
                            ) : null,
                        )}
                        {layout.cells.map((c) => (
                            <rect
                                key={c.date}
                                x={left + c.col * step}
                                y={top + c.row * step}
                                width={cellSize}
                                height={cellSize}
                                rx={MARK_RADII[radius]}
                                style={{ fill: c.level === 0 ? CHART_CHROME.grid : fill }}
                                opacity={opacity(c.level)}
                                className={onCellClick && 'cursor-pointer'}
                                onPointerEnter={() => setActive(c)}
                                onClick={() => onCellClick?.(c)}
                            />
                        ))}
                        {/* One outline that slides from day to day. */}
                        {active && (
                            <rect
                                x={-1.5}
                                y={-1.5}
                                width={cellSize + 3}
                                height={cellSize + 3}
                                rx={MARK_RADII[radius] + 1.5}
                                fill="none"
                                strokeWidth={1.5}
                                className="pointer-events-none stroke-foreground transition-transform duration-fast ease-theme"
                                style={{
                                    transform: `translate(${left + active.col * step}px, ${top + active.row * step}px)`,
                                }}
                            />
                        )}
                    </svg>
                </div>
                {active && (
                    <ChartTooltip
                        anchor={{
                            x: left + active.col * step + cellSize - (scroller.current?.scrollLeft ?? 0),
                            y: top + active.row * step + cellSize / 2,
                        }}
                        bounds={{ width: scroller.current?.clientWidth ?? width, height }}
                    >
                        <TooltipContent
                            items={[
                                {
                                    key: active.date,
                                    label: LONG_DATE(active.date),
                                    value: counted(active),
                                },
                            ]}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>
            {showLegend && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="mr-1">Less</span>
                    {Array.from({ length: layout.levels + 1 }, (_, level) => (
                        <span
                            key={level}
                            aria-hidden="true"
                            style={{
                                borderRadius: MARK_RADII[radius],
                                width: cellSize,
                                height: cellSize,
                                backgroundColor: level === 0 ? CHART_CHROME.grid : fill,
                                opacity: opacity(level),
                            }}
                        />
                    ))}
                    <span className="ml-1">More</span>
                </div>
            )}
            <SrTable
                caption={
                    srCaption(title, listed.length, layout.cells.filter((c) => c.value > 0).length) ??
                    'Days with activity'
                }
            >
                <tbody>
                    {listed.map((c) => (
                        <tr key={c.date}>
                            <th scope="row">{c.date}</th>
                            <td>{counted(c)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
