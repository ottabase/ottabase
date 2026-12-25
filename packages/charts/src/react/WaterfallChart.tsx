import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CHART_CHROME, CHART_SLOTS, resolveColor } from '../color';
import { toNumber } from '../data';
import { formatCompact } from '../format';
import { computeWaterfall, type WaterfallStep } from '../layout/waterfall';
import { nearestIndex } from '../scale';
import { barPath } from '../shape';
import { spreadIndices } from '../sample';
import type { ChartColor, ChartRow, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { Axes } from './cartesian/Axes';
import type { Frame } from './cartesian/frame';
import { ChartLegend } from './ChartLegend';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartSkeleton } from './ChartSkeleton';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import {
    cx,
    DRAW,
    DRAW_EASE,
    MARK_RADII,
    SR_ROWS,
    srCaption,
    stepIndex,
    textWidth,
    useElementWidth,
    useReveal,
    VALUE_LABEL_CLASS,
} from './utils';

export interface WaterfallChartProps {
    /** One row per step: a change, or (with `totalKey`) a subtotal. */
    data: ChartRow[];
    /** Column naming each step. */
    index: string;
    /** Column holding the change. Default `value`. */
    category?: string;
    /** Column that, when truthy, makes the row a total bar; a leading one with a value is the opening balance. */
    totalKey?: string;
    /** Append a final total bar. Default true. */
    showTotal?: boolean;
    /** Default `Total`. */
    totalLabel?: string;
    /** Default: `success` up, `danger` down, the neutral slot for totals. A cost waterfall swaps the first two. */
    colors?: { increase?: ChartColor; decrease?: ChartColor; total?: ChartColor };
    /** Default 240. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    valueFormatter?: Formatter;
    indexFormatter?: (value: string) => string;
    /** Change labels on the bars, where they fit. Default on. */
    showValues?: boolean;
    /** Default: only where the bars are too narrow to print their signed values, which say the same. */
    showLegend?: boolean;
    showGrid?: boolean;
    showXAxis?: boolean;
    showYAxis?: boolean;
    xTitle?: string;
    yTitle?: string;
    yTickCount?: number;
    onStepClick?: (step: WaterfallStep, rows: ChartRow[]) => void;
    /** Corner radius of the bars: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    animate?: boolean;
    loading?: boolean;
    title?: string;
    emptyText?: ReactNode;
    className?: string;
}

const identity = (v: string) => v;
const signed = (format: Formatter, v: number) => (v > 0 ? `+${format(v)}` : v < 0 ? `−${format(-v)}` : format(0));

/** How a start becomes an end: each change floats from the running total; totals stand on zero. */
export function WaterfallChart({
    data,
    index,
    category = 'value',
    totalKey,
    showTotal = true,
    totalLabel = 'Total',
    colors,
    height = 240,
    width: fixedWidth,
    valueFormatter = formatCompact,
    indexFormatter = identity,
    showValues = true,
    showLegend,
    showGrid = true,
    showXAxis = true,
    showYAxis = true,
    xTitle,
    yTitle,
    yTickCount,
    onStepClick,
    radius = 'sm',
    animate = true,
    loading = false,
    title,
    emptyText = 'No data',
    className,
}: WaterfallChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [active, setActive] = useState<number | null>(null);
    const [readout, setReadout] = useState('');
    const id = useId();
    const revealed = useReveal(animate);
    const { increase, decrease, total } = colors ?? {};
    const palette = useMemo(
        () => ({
            increase: resolveColor(increase ?? 'success', 1),
            decrease: resolveColor(decrease ?? 'danger', 1),
            total: resolveColor(total, CHART_SLOTS),
        }),
        [increase, decrease, total],
    );

    const layout = useMemo(
        () =>
            measured > 0
                ? computeWaterfall({
                      data,
                      index,
                      category,
                      totalKey,
                      showTotal,
                      totalLabel,
                      width: measured,
                      height,
                      valueFormatter,
                      indexFormatter,
                      yTickCount,
                      showXAxis,
                      showYAxis,
                      xTitle,
                      yTitle,
                      measure: textWidth,
                  })
                : null,
        [
            data,
            index,
            category,
            totalKey,
            showTotal,
            totalLabel,
            measured,
            height,
            valueFormatter,
            indexFormatter,
            yTickCount,
            showXAxis,
            showYAxis,
            xTitle,
            yTitle,
        ],
    );
    const frame: Frame<NonNullable<typeof layout>> | null = useMemo(
        () => (layout ? { layout, width: measured, height, transposed: false } : null),
        [layout, measured, height],
    );
    const empty = data.length === 0;
    const focus = layout && active !== null ? layout.steps[active] : undefined;
    const rx = MARK_RADII[radius];
    const drawn = revealed || !animate;
    const labelOf = (s: WaterfallStep) =>
        s.kind === 'total' ? valueFormatter(s.value) : signed(valueFormatter, s.value);
    // Printed when every label fits its own step.
    const printed =
        showValues &&
        !!layout &&
        !layout.bucketed &&
        layout.steps.every((s) => textWidth(labelOf(s)) <= layout.x.step - 2);

    const bars = useMemo(() => {
        if (!layout) return null;
        const many = layout.steps.length > 400;
        return layout.steps.map((s) => (
            <g key={s.index}>
                {s.range && (
                    <line
                        x1={s.x + s.width / 2}
                        x2={s.x + s.width / 2}
                        y1={s.range[0]}
                        y2={s.range[1]}
                        style={{ stroke: palette[s.kind] }}
                        strokeWidth={1}
                        opacity={0.6}
                    />
                )}
                {/* Rounded where the change ends up, square where it started. */}
                <path
                    data-slot="chart-bar"
                    d={barPath(s, many ? 0 : rx, s.end >= s.start)}
                    style={{ fill: palette[s.kind] }}
                />
            </g>
        ));
    }, [layout, rx, palette]);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, layout?.steps.length ?? 0, { wrap: false });
        if (next !== null) {
            const s = layout?.steps[next];
            setActive(next);
            if (s) {
                setReadout(
                    `${s.label}: ${labelOf(s)}${s.kind === 'total' ? '' : `, running total ${valueFormatter(s.end)}`}`,
                );
            }
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && focus && onStepClick) {
            e.preventDefault();
            onStepClick(focus, data.slice(focus.rows[0], focus.rows[1] + 1));
        }
    };

    const table = useMemo(() => {
        const rows = spreadIndices(data.length, SR_ROWS);
        const caption = srCaption(title, rows.length, data.length);
        // The same running total as the layout, row by row, without its bucketing.
        let running = 0;
        let changed = false;
        const totals = data.map((row) => {
            const v = toNumber(row[category]);
            if (!(totalKey && row[totalKey])) {
                running += v ?? 0;
                changed = true;
            } else if (!changed && v !== null) running = v;
            return running;
        });
        return (
            <SrTable caption={caption}>
                <thead>
                    <tr>
                        <th scope="col">{index}</th>
                        <th scope="col">Change</th>
                        <th scope="col">Running total</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((i) => {
                        const row = data[i] as ChartRow;
                        const isTotal = Boolean(totalKey && row[totalKey]);
                        return (
                            <tr key={i}>
                                <th scope="row">{indexFormatter(String(row[index] ?? ''))}</th>
                                <td>{isTotal ? '' : signed(valueFormatter, toNumber(row[category]) ?? 0)}</td>
                                <td>{valueFormatter(totals[i] ?? 0)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </SrTable>
        );
    }, [data, index, category, totalKey, indexFormatter, valueFormatter, title]);

    const anchor = focus ? { x: focus.x + focus.width, y: focus.y + focus.height / 2 } : { x: 0, y: 0 };
    const legend = (showLegend ?? !printed) && !empty && !loading;

    return (
        <div data-slot="chart" className={cx('flex w-full min-w-0 flex-col gap-2', className)}>
            {legend && (
                <ChartLegend
                    items={(['increase', 'decrease', 'total'] as const)
                        .filter((kind) => layout?.steps.some((s) => s.kind === kind))
                        .map((kind) => ({
                            key: kind,
                            label: kind === 'increase' ? 'Increase' : kind === 'decrease' ? 'Decrease' : 'Total',
                            color: palette[kind],
                        }))}
                />
            )}
            <ChartRegion
                ref={ref}
                title={title}
                loading={loading}
                inert={empty || loading}
                hint={`Use the left and right arrow keys to read each step.${onStepClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onFocus={() => setActive((a) => a ?? 0)}
                onBlur={() => {
                    setActive(null);
                    setReadout('');
                }}
                className="w-full"
                style={{ height }}
            >
                {loading ? (
                    <ChartSkeleton />
                ) : empty ? (
                    <ChartEmpty>{emptyText}</ChartEmpty>
                ) : layout && frame ? (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className={cx('block select-none overflow-visible', onStepClick && 'cursor-pointer')}
                        onPointerMove={(e) => {
                            const box = e.currentTarget.getBoundingClientRect();
                            setActive(nearestIndex(layout.x.centers, e.clientX - box.left));
                        }}
                        onPointerLeave={(e) => {
                            if (e.pointerType !== 'touch') setActive(null);
                        }}
                        onClick={() => focus && onStepClick?.(focus, data.slice(focus.rows[0], focus.rows[1] + 1))}
                    >
                        {focus && (
                            <rect
                                x={0}
                                y={layout.plot.y}
                                width={Math.max(layout.x.step, 1)}
                                height={layout.plot.height}
                                className="fill-foreground transition-transform duration-fast ease-theme"
                                style={{
                                    transform: `translateX(${(layout.x.centers[focus.index] ?? 0) - layout.x.step / 2}px)`,
                                }}
                                opacity={0.05}
                            />
                        )}
                        <Axes
                            frame={frame}
                            showGrid={showGrid}
                            showXAxis={showXAxis}
                            showYAxis={showYAxis}
                            xTitle={xTitle}
                            yTitle={yTitle}
                            categoryTicks={[]}
                        />
                        <defs>
                            <clipPath id={`${id}-clip`}>
                                <rect
                                    x={layout.plot.x - 3}
                                    y={0}
                                    width={layout.plot.width + 6}
                                    height={height}
                                    style={
                                        animate
                                            ? {
                                                  transformBox: 'fill-box',
                                                  transformOrigin: 'left',
                                                  transform: revealed ? 'scale(1, 1)' : 'scale(0, 1)',
                                                  transition: `transform ${DRAW} ${DRAW_EASE}`,
                                              }
                                            : undefined
                                    }
                                />
                            </clipPath>
                        </defs>
                        <g clipPath={animate ? `url(#${id}-clip)` : undefined} data-slot="chart-marks">
                            {layout.connectors.map((c, i) => (
                                <line
                                    key={i}
                                    x1={c.x1}
                                    x2={c.x2}
                                    y1={c.y}
                                    y2={c.y}
                                    stroke={CHART_CHROME.label}
                                    shapeRendering="crispEdges"
                                />
                            ))}
                            {bars}
                        </g>
                        {printed && (
                            <g
                                data-slot="chart-values"
                                clipPath={animate ? `url(#${id}-clip)` : undefined}
                                opacity={drawn ? 1 : 0}
                            >
                                {layout.steps.map((s) => (
                                    <text
                                        key={s.index}
                                        x={s.x + s.width / 2}
                                        y={s.end < s.start ? s.y + s.height + 14 : s.y - 6}
                                        textAnchor="middle"
                                        className={VALUE_LABEL_CLASS}
                                    >
                                        {labelOf(s)}
                                    </text>
                                ))}
                            </g>
                        )}
                    </svg>
                ) : null}

                {focus && layout && (
                    <ChartTooltip anchor={anchor} bounds={{ width: measured, height }}>
                        <TooltipContent
                            title={focus.label}
                            items={[
                                {
                                    key: 'change',
                                    label:
                                        focus.kind === 'total'
                                            ? 'Total'
                                            : focus.rows[1] > focus.rows[0]
                                              ? `Net of ${focus.rows[1] - focus.rows[0] + 1} steps`
                                              : 'Change',
                                    color: palette[focus.kind],
                                    shape: 'square',
                                    value: labelOf(focus),
                                },
                            ]}
                            footer={
                                focus.kind === 'total'
                                    ? undefined
                                    : { key: 'running', label: 'Running total', value: valueFormatter(focus.end) }
                            }
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>
            {table}
        </div>
    );
}
