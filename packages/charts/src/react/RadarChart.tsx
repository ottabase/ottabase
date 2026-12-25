import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CHART_CHROME, resolveSeries } from '../color';
import { toNumber } from '../data';
import { formatCompact } from '../format';
import { computeRadar, radarAxisAt } from '../layout/radar';
import { spreadIndices } from '../sample';
import type { ChartRow, Formatter, SeriesInput } from '../types';
import { SrTable } from './SrTable';
import { Dot } from './cartesian/Marks';
import { ChartLegend } from './ChartLegend';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartSkeleton } from './ChartSkeleton';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import {
    cx,
    DRAW,
    DRAW_EASE,
    NO_READING,
    SR_ROWS,
    srCaption,
    stepIndex,
    textWidth,
    TICK_CLASS,
    useElementWidth,
    useReveal,
} from './utils';

export interface RadarChartProps {
    /** One row per axis (spoke). */
    data: ChartRow[];
    /** Column naming each axis. */
    index: string;
    /** Columns to draw as outlines, in slot order. */
    series: SeriesInput[];
    /** Default 300. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    /** Fixed outer value (a score out of 100). Default: the next round tick above the data. */
    maxValue?: number;
    /** Rings, roughly. Default 4. */
    levels?: number;
    /** `polygon` rings follow the spokes; `circle` rings are round. Default `polygon`. */
    grid?: 'polygon' | 'circle';
    valueFormatter?: Formatter;
    indexFormatter?: (value: string) => string;
    /** Fill under each outline. Default on. */
    fill?: boolean;
    /** Default: on when there is more than one series. */
    showLegend?: boolean;
    showTooltip?: boolean;
    onAxisClick?: (payload: { row: ChartRow; index: number }) => void;
    animate?: boolean;
    loading?: boolean;
    title?: string;
    emptyText?: ReactNode;
    className?: string;
}

const identity = (v: string) => v;
const FADE = 0.2;

/** Several measures of a few things at once: plan features, a service's health, a team's skills. */
export function RadarChart({
    data,
    index,
    series,
    height = 300,
    width: fixedWidth,
    maxValue,
    levels,
    grid = 'polygon',
    valueFormatter = formatCompact,
    indexFormatter = identity,
    fill = true,
    showLegend,
    showTooltip = true,
    onAxisClick,
    animate = true,
    loading = false,
    title,
    emptyText = 'No data',
    className,
}: RadarChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
    const [emphasis, setEmphasis] = useState<string | null>(null);
    const [active, setActive] = useState<number | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);

    const resolved = useMemo(() => resolveSeries(series, 'area'), [series]);
    const visible = useMemo(() => resolved.filter((s) => !hidden.has(s.key)), [resolved, hidden]);
    const layout = useMemo(
        () =>
            measured > 0
                ? computeRadar({
                      data,
                      index,
                      series: visible,
                      width: measured,
                      height,
                      maxValue,
                      levels,
                      grid,
                      valueFormatter,
                      indexFormatter,
                      measure: textWidth,
                  })
                : null,
        [data, index, visible, measured, height, maxValue, levels, grid, valueFormatter, indexFormatter],
    );
    const empty = !data.some((row) => resolved.some((s) => toNumber(row[s.key]) !== null));
    const legend = showLegend ?? resolved.length > 1;
    const many = visible.length > 1;

    // Grid and outlines redraw with the layout and the legend emphasis, not with hover.
    const body = useMemo(() => {
        if (!layout) return null;
        const { cx: ox, cy: oy } = layout;
        return (
            <>
                <g data-slot="chart-grid">
                    {layout.rings.map((ring) => (
                        <path key={ring.value} d={ring.path} fill="none" stroke={CHART_CHROME.grid} strokeWidth={1} />
                    ))}
                    {layout.sparse &&
                        layout.axes.map((a) => (
                            <line
                                key={a.index}
                                x1={ox}
                                y1={oy}
                                x2={a.x}
                                y2={a.y}
                                stroke={CHART_CHROME.grid}
                                strokeWidth={1}
                            />
                        ))}
                </g>
                <g
                    data-slot="chart-marks"
                    style={{
                        transformBox: 'view-box',
                        transformOrigin: `${ox}px ${oy}px`,
                        // It opens from the centre, the way its axes run.
                        transform: revealed || !animate ? 'scale(1)' : 'scale(0)',
                        transition: `transform ${DRAW} ${DRAW_EASE}`,
                    }}
                >
                    {layout.series.map((s) => (
                        <g
                            key={s.key}
                            opacity={emphasis !== null && emphasis !== s.key ? FADE : 1}
                            className="transition-opacity duration-fast ease-theme"
                        >
                            <path
                                d={s.path}
                                style={{ fill: fill ? s.color : 'none', stroke: s.color }}
                                fillOpacity={many ? 0.08 : 0.14}
                                strokeWidth={2}
                                strokeLinejoin="round"
                            />
                            {layout.sparse &&
                                s.points.map((p, i) =>
                                    s.values[i] === null ? null : (
                                        <circle key={i} cx={p.x} cy={p.y} r={2.25} style={{ fill: s.color }} />
                                    ),
                                )}
                        </g>
                    ))}
                </g>
                {/* The scale is written on its rings, over the shapes, each figure in a small clearing. */}
                <g data-slot="chart-scale">
                    {layout.rings.map((ring) => (
                        <text
                            key={ring.value}
                            x={ox}
                            y={oy - ring.radius}
                            textAnchor="middle"
                            dominantBaseline="central"
                            strokeWidth={5}
                            strokeLinejoin="round"
                            stroke={CHART_CHROME.surface}
                            style={{ paintOrder: 'stroke' }}
                            className={cx('pointer-events-none', TICK_CLASS)}
                        >
                            {ring.value === layout.max ? '' : ring.label}
                        </text>
                    ))}
                </g>
            </>
        );
    }, [layout, emphasis, fill, many, revealed, animate]);

    const toggle = (key: string) =>
        setHidden((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else if (next.size < resolved.length - 1) next.add(key);
            return next;
        });

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, data.length);
        if (next !== null) {
            const row = data[next] as ChartRow;
            setPointer(null);
            setActive(next);
            setReadout(
                `${indexFormatter(String(row[index] ?? ''))}: ${visible
                    .map((s) => {
                        const v = toNumber(row[s.key]);
                        return `${s.label} ${v === null ? NO_READING : valueFormatter(v)}`;
                    })
                    .join(', ')}`,
            );
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && active !== null && onAxisClick) {
            e.preventDefault();
            onAxisClick({ row: data[active] as ChartRow, index: active });
        }
    };

    const table = useMemo(() => {
        const rows = spreadIndices(data.length, SR_ROWS);
        const caption = srCaption(title, rows.length, data.length);
        return (
            <SrTable caption={caption}>
                <thead>
                    <tr>
                        <th scope="col">{index}</th>
                        {resolved.map((s) => (
                            <th key={s.key} scope="col">
                                {s.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((i) => {
                        const row = data[i] as ChartRow;
                        return (
                            <tr key={i}>
                                <th scope="row">{indexFormatter(String(row[index] ?? ''))}</th>
                                {resolved.map((s) => {
                                    const v = toNumber(row[s.key]);
                                    return <td key={s.key}>{v === null ? NO_READING : valueFormatter(v)}</td>;
                                })}
                            </tr>
                        );
                    })}
                </tbody>
            </SrTable>
        );
    }, [data, index, resolved, indexFormatter, valueFormatter, title]);

    const axis = layout && active !== null ? layout.axes[active] : undefined;
    const activeRow = active !== null ? data[active] : undefined;

    return (
        <div data-slot="chart" className={cx('flex w-full min-w-0 flex-col gap-2', className)}>
            <ChartRegion
                ref={ref}
                title={title}
                loading={loading}
                inert={empty || loading}
                hint={`Use the arrow keys to go round the axes.${onAxisClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onFocus={() => setActive((a) => a ?? 0)}
                onBlur={() => {
                    setActive(null);
                    setPointer(null);
                    setReadout('');
                }}
                className="w-full"
                style={{ height }}
            >
                {loading ? (
                    <ChartSkeleton />
                ) : empty ? (
                    <ChartEmpty>{emptyText}</ChartEmpty>
                ) : layout ? (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className={cx('block select-none overflow-visible', onAxisClick && 'cursor-pointer')}
                        onPointerMove={(e) => {
                            const box = e.currentTarget.getBoundingClientRect();
                            const px = e.clientX - box.left;
                            const py = e.clientY - box.top;
                            // Only near the chart: the corners of a wide box are not on any spoke.
                            const near = Math.hypot(px - layout.cx, py - layout.cy) <= layout.radius + 24;
                            setActive(near ? radarAxisAt(layout, px, py) : null);
                            setPointer({ x: px, y: py });
                        }}
                        onPointerLeave={() => {
                            setActive(null);
                            setPointer(null);
                        }}
                        onClick={() =>
                            active !== null && onAxisClick?.({ row: data[active] as ChartRow, index: active })
                        }
                    >
                        {axis && (
                            <line
                                x1={layout.cx}
                                y1={layout.cy}
                                x2={axis.x}
                                y2={axis.y}
                                stroke={CHART_CHROME.label}
                                strokeWidth={1}
                            />
                        )}
                        {body}
                        {layout.axes.map((a) =>
                            a.showLabel || a.index === active ? (
                                <text
                                    key={a.index}
                                    x={a.labelX}
                                    y={a.labelY}
                                    textAnchor={a.anchor}
                                    dominantBaseline="middle"
                                    className={cx(
                                        'text-[11px] transition-[fill] duration-fast ease-theme',
                                        a.index === active ? 'fill-foreground font-medium' : 'fill-chart-label',
                                    )}
                                >
                                    {a.label || indexFormatter(String(data[a.index]?.[index] ?? ''))}
                                </text>
                            ) : null,
                        )}
                        {axis &&
                            layout.series.map((s) => {
                                const p = s.points[axis.index];
                                return p && s.values[axis.index] !== null ? (
                                    <g
                                        key={s.key}
                                        className="pointer-events-none transition-transform duration-fast ease-theme"
                                        style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
                                    >
                                        <Dot x={0} y={0} size={4.5} color={s.color} />
                                    </g>
                                ) : null;
                            })}
                    </svg>
                ) : null}

                {showTooltip && axis && activeRow && layout && (
                    <ChartTooltip
                        // At the end of the spoke being read, on its outer side.
                        anchor={
                            axis.x >= layout.cx - 1 ? { x: axis.x, y: axis.y } : { x: pointer?.x ?? axis.x, y: axis.y }
                        }
                        bounds={{ width: measured, height }}
                    >
                        <TooltipContent
                            title={indexFormatter(String(activeRow[index] ?? ''))}
                            items={layout.series.map((s) => {
                                const v = toNumber(activeRow[s.key]);
                                return {
                                    key: s.key,
                                    label: s.label,
                                    color: s.color,
                                    muted: v === null,
                                    value: v === null ? NO_READING : valueFormatter(v),
                                };
                            })}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>
            {legend && !empty && !loading && (
                <ChartLegend
                    className="justify-center"
                    items={resolved.map((s) => ({
                        key: s.key,
                        label: s.label,
                        color: s.color,
                        shape: 'line' as const,
                    }))}
                    hidden={hidden}
                    onToggle={toggle}
                    onHover={setEmphasis}
                />
            )}
            {table}
        </div>
    );
}
