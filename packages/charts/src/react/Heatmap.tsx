import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { CHART_CHROME, resolveColor } from '../color';
import { formatCompact, formatNumber } from '../format';
import { computeHeatmap, type HeatmapCell, type HeatmapOptions } from '../layout/heatmap';
import type { ChartColor, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { cx, fitText, MARK_RADII, NO_READING, textWidth, TICK_CLASS, useElementWidth } from './utils';

export interface HeatmapProps extends HeatmapOptions {
    /** Default slot 1. */
    color?: ChartColor;
    /** Row height, px. Default 22. */
    cellHeight?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    valueFormatter?: Formatter;
    xFormatter?: (value: string) => string;
    yFormatter?: (value: string) => string;
    /** Print the value inside each cell when it fits. */
    showValues?: boolean;
    onCellClick?: (cell: HeatmapCell) => void;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    title?: string;
    /** What the value is, in the tooltip. Default: the value column's name. */
    valueLabel?: string;
    emptyText?: ReactNode;
    className?: string;
}

const identity = (v: string) => v;
// Past this many cells, cells draw as one path per shade instead of a rect each.
const DENSE_CELLS = 1500;
const SHADES = 10;
/** With numbers printed on the cells the ramp stops where dark ink (or light, in the dark) still reads on every shade. */
const opacityOf = (intensity: number, printed: boolean) =>
    printed ? 0.08 + 0.44 * intensity : 0.12 + 0.88 * intensity;
const r = (n: number) => Math.round(n * 100) / 100;

/** A matrix of two categories coloured by value: traffic by hour × weekday, errors by route × day. */
export function Heatmap({
    color,
    cellHeight = 22,
    width: fixedWidth,
    valueFormatter = formatCompact,
    xFormatter = identity,
    yFormatter = identity,
    showValues = false,
    onCellClick,
    radius = 'sm',
    title,
    valueLabel,
    emptyText = 'No data',
    className,
    ...options
}: HeatmapProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [active, setActive] = useState<HeatmapCell | null>(null);
    const [readout, setReadout] = useState('');
    const { data, x, y, value, xDomain, yDomain, levels } = options;
    const layout = useMemo(
        () => computeHeatmap({ data, x, y, value, xDomain, yDomain, levels }),
        [data, x, y, value, xDomain, yDomain, levels],
    );
    const fill = resolveColor(color, 1);
    // The row names start at the chart's own left edge; a long one is cut to a third of it.
    const nameW = Math.min(
        layout.yDomain.reduce((m, v) => Math.max(m, textWidth(yFormatter(v))), 0),
        measured > 0 ? measured / 3 : 120,
    );
    const left = Math.ceil(nameW + 12);
    const top = 18;
    const cols = layout.xDomain.length || 1;
    const cellW = Math.max(0, (measured - left) / cols);
    const height = top + layout.yDomain.length * cellHeight;
    const colNameW = layout.xDomain.reduce((m, v) => Math.max(m, textWidth(xFormatter(v))), 0);
    const xStride = Math.max(1, Math.ceil((Math.min(colNameW, 72) + 10) / (cellW || 28)));
    const yStride = Math.max(1, Math.ceil(12 / cellHeight));
    const dense = layout.cells.length > DENSE_CELLS;

    // Cells are drawn once per layout and size; hover only moves the outline on top.
    const cells = useMemo(() => {
        if (measured <= 0) return null;
        const rx = MARK_RADII[radius];
        const w = Math.max(0, cellW - 2);
        const h = cellHeight - 2;
        if (dense) {
            const empty: string[] = [];
            const shades = Array.from({ length: SHADES + 1 }, () => [] as string[]);
            for (const c of layout.cells) {
                const d = `M${r(left + c.col * cellW + 1)} ${r(top + c.row * cellHeight + 1)}h${r(w)}v${h}h${r(-w)}Z`;
                if (c.value === null) empty.push(d);
                else (shades[Math.round(c.intensity * SHADES)] as string[]).push(d);
            }
            return (
                <>
                    <path d={empty.join('')} style={{ fill: CHART_CHROME.grid }} opacity={0.35} />
                    {shades.map((ds, i) =>
                        ds.length ? (
                            <path key={i} d={ds.join('')} style={{ fill }} opacity={opacityOf(i / SHADES, false)} />
                        ) : null,
                    )}
                </>
            );
        }
        return layout.cells.map((c) => {
            const cx0 = left + c.col * cellW;
            const cy0 = top + c.row * cellHeight;
            return (
                <g key={`${c.col}-${c.row}`}>
                    {c.value === null ? (
                        // No reading is an outline; the lowest reading is still a fill.
                        <rect
                            data-slot="heatmap-empty"
                            x={cx0 + 1.5}
                            y={cy0 + 1.5}
                            width={Math.max(0, w - 1)}
                            height={h - 1}
                            rx={rx}
                            fill="none"
                            stroke={CHART_CHROME.grid}
                        />
                    ) : (
                        <rect
                            x={cx0 + 1}
                            y={cy0 + 1}
                            width={w}
                            height={h}
                            rx={rx}
                            style={{ fill }}
                            opacity={opacityOf(c.intensity, showValues)}
                        />
                    )}
                    {showValues && c.value !== null && cellW >= textWidth(valueFormatter(c.value)) + 8 && (
                        <text
                            x={cx0 + cellW / 2}
                            y={cy0 + cellHeight / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            className="pointer-events-none fill-foreground text-[11px] tabular-nums"
                        >
                            {valueFormatter(c.value)}
                        </text>
                    )}
                </g>
            );
        });
    }, [layout, measured, cellW, cellHeight, left, dense, fill, radius, showValues, valueFormatter]);

    const cellAt = (e: PointerEvent<SVGSVGElement>): HeatmapCell | null => {
        const box = e.currentTarget.getBoundingClientRect();
        const col = Math.floor((e.clientX - box.left - left) / (cellW || 1));
        const row = Math.floor((e.clientY - box.top - top) / cellHeight);
        if (col < 0 || row < 0 || col >= layout.xDomain.length || row >= layout.yDomain.length) return null;
        // Cells are row-major: every x for the first y, then the next y.
        return layout.cells[row * layout.xDomain.length + col] ?? null;
    };

    const valueOf = (c: HeatmapCell) => (c.value === null ? NO_READING : valueFormatter(c.value));
    const empty = layout.cells.every((c) => c.value === null);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const moves: Record<string, [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
        };
        const move = moves[e.key];
        if (move) {
            e.preventDefault();
            const col = active ? Math.min(Math.max(active.col + move[0], 0), layout.xDomain.length - 1) : 0;
            const row = active ? Math.min(Math.max(active.row + move[1], 0), layout.yDomain.length - 1) : 0;
            const cell = layout.cells[row * layout.xDomain.length + col];
            if (!cell) return;
            setActive(cell);
            setReadout(`${yFormatter(cell.y)}, ${xFormatter(cell.x)}: ${valueOf(cell)}`);
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && active && onCellClick) {
            e.preventDefault();
            onCellClick(active);
        }
    };

    // The same numbers as a table: the matrix itself, or for one too big to listen to, each row's total and peak.
    const table = useMemo(() => {
        const cols = layout.xDomain.length;
        const rowsOf = (row: number) => layout.cells.slice(row * cols, (row + 1) * cols);
        return (
            <SrTable caption={title}>
                <thead>
                    <tr>
                        <th scope="col">{y}</th>
                        {dense ? (
                            <>
                                <th scope="col">Total</th>
                                <th scope="col">Highest</th>
                            </>
                        ) : (
                            layout.xDomain.map((v) => (
                                <th key={v} scope="col">
                                    {xFormatter(v)}
                                </th>
                            ))
                        )}
                    </tr>
                </thead>
                <tbody>
                    {layout.yDomain.slice(0, 500).map((v, row) => {
                        const cells = rowsOf(row);
                        const peak = cells.reduce<HeatmapCell | null>(
                            (m, c) => (c.value !== null && c.value > (m?.value ?? -Infinity) ? c : m),
                            null,
                        );
                        return (
                            <tr key={v}>
                                <th scope="row">{yFormatter(v)}</th>
                                {dense ? (
                                    <>
                                        <td>{formatNumber(cells.reduce((s, c) => s + (c.value ?? 0), 0))}</td>
                                        <td>
                                            {peak
                                                ? `${valueFormatter(peak.value ?? 0)} at ${xFormatter(peak.x)}`
                                                : NO_READING}
                                        </td>
                                    </>
                                ) : (
                                    cells.map((c) => (
                                        <td key={c.col}>{c.value === null ? NO_READING : valueFormatter(c.value)}</td>
                                    ))
                                )}
                            </tr>
                        );
                    })}
                </tbody>
            </SrTable>
        );
    }, [layout, dense, title, y, xFormatter, yFormatter, valueFormatter]);

    return (
        <div data-slot="heatmap" className={cx('w-full min-w-0', className)}>
            <ChartRegion
                ref={ref}
                title={title}
                inert={empty}
                hint={`Use the arrow keys to move between cells.${onCellClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setActive(null);
                    setReadout('');
                }}
                className="w-full"
                style={{ height: empty ? Math.max(height, 96) : height }}
            >
                {empty && <ChartEmpty>{emptyText}</ChartEmpty>}
                {!empty && measured > 0 && (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className={cx('block', onCellClick && active && 'cursor-pointer')}
                        onPointerMove={(e) => {
                            const c = cellAt(e);
                            setActive((prev) => (prev?.col === c?.col && prev?.row === c?.row ? prev : c));
                        }}
                        onPointerLeave={(e) => {
                            if (e.pointerType !== 'touch') setActive(null);
                        }}
                        onClick={() => active && onCellClick?.(active)}
                    >
                        {layout.xDomain.map((v, i) =>
                            i % xStride === 0 ? (
                                <text
                                    key={v}
                                    x={left + i * cellW + cellW / 2}
                                    y={10}
                                    textAnchor="middle"
                                    className={TICK_CLASS}
                                >
                                    {fitText(xFormatter(v), Math.max(72, cellW * xStride - 8))}
                                </text>
                            ) : null,
                        )}
                        {layout.yDomain.map((v, i) =>
                            i % yStride === 0 ? (
                                <text
                                    key={v}
                                    x={0}
                                    y={top + i * cellHeight + cellHeight / 2}
                                    dominantBaseline="central"
                                    className={cx(TICK_CLASS, active?.row === i && 'fill-foreground')}
                                >
                                    {fitText(yFormatter(v), nameW + 1)}
                                </text>
                            ) : null,
                        )}
                        {cells}
                        {active && (
                            <rect
                                width={cellW}
                                height={cellHeight}
                                rx={MARK_RADII[radius] + 1}
                                fill="none"
                                strokeWidth={1.5}
                                className="pointer-events-none stroke-foreground transition-transform duration-fast ease-theme"
                                style={{
                                    transform: `translate(${left + active.col * cellW}px, ${top + active.row * cellHeight}px)`,
                                }}
                            />
                        )}
                    </svg>
                )}
                {active && (
                    <ChartTooltip
                        anchor={{ x: left + (active.col + 1) * cellW - 4, y: top + (active.row + 0.5) * cellHeight }}
                        bounds={{ width: measured, height: Math.max(height, 64) }}
                    >
                        <TooltipContent
                            title={`${yFormatter(active.y)}, ${xFormatter(active.x)}`}
                            items={[
                                {
                                    key: 'v',
                                    label: valueLabel ?? value ?? 'value',
                                    muted: active.value === null,
                                    value: valueOf(active),
                                },
                            ]}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>
            {table}
        </div>
    );
}
