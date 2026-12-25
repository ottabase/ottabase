import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { resolveColor, resolveSeries } from '../color';
import { formatCompact, formatPercent } from '../format';
import { computeFlowFunnel, computeFunnel } from '../layout/funnel';
import type { ChartColor, Formatter, MarkRadius, SeriesInput } from '../types';
import { SrTable } from './SrTable';
import { ChartLegend } from './ChartLegend';
import { ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { cx, DRAW, DRAW_EASE, fitText, MARK_RADII, stepIndex, textWidth, useElementWidth, useReveal } from './utils';

export interface FunnelStepInput {
    name: string;
    /** The step's count. Defaults to the sum of `breakdown`. */
    value?: number;
    /** Per-series counts at this step, keyed by `series` key. Read by the `flow` variant. */
    breakdown?: Record<string, number>;
    color?: ChartColor;
}

export interface FunnelChartProps {
    /** Steps in order, largest first. */
    data: FunnelStepInput[];
    /**
     * `bars`: centred bars, one row per step (default). `flow`: one column per step with
     * the count on top and a band easing between steps, split by `series` when given.
     */
    variant?: 'bars' | 'flow';
    /** `flow` only: the series each step's `breakdown` holds, stacked top to bottom. */
    series?: SeriesInput[];
    valueFormatter?: Formatter;
    /** Height of each step's bar, px. Default 32. */
    stepHeight?: number;
    /** `flow` only: height of the band area, px. Default 220. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    /** One colour for every step (default slot 1), or per-step colours in `data`. */
    color?: ChartColor;
    /** Show each step's conversion: from the previous step (bars), of the first step (flow). Default on. */
    showConversion?: boolean;
    onStepClick?: (step: { name: string; value: number; index: number }) => void;
    animate?: boolean;
    /** `bars` only: corner radius of the steps, `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `md`. */
    radius?: MarkRadius;
    title?: string;
    className?: string;
}

const stepValue = (d: FunnelStepInput) => d.value ?? Object.values(d.breakdown ?? {}).reduce((sum, v) => sum + v, 0);

/** Conversion through ordered steps: visit → signup → activate → pay. */
export function FunnelChart(props: FunnelChartProps) {
    return props.variant === 'flow' ? <FlowFunnel {...props} /> : <BarsFunnel {...props} />;
}

function BarsFunnel({
    data,
    valueFormatter = formatCompact,
    stepHeight = 32,
    width: fixedWidth,
    color,
    showConversion = true,
    onStepClick,
    animate = true,
    radius = 'md',
    title,
    className,
}: FunnelChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [active, setActive] = useState<number | null>(null);
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);
    // Labels sit beside the bars: the name from the chart's left edge, the count against its right one. A name takes
    // what it needs, up to a third of the width.
    const labelW = Math.min(measured * 0.38, Math.max(48, ...data.map((d) => textWidth(d.name) * 1.12)) + 16);
    const figuresW = Math.max(24, ...data.map((d) => textWidth(valueFormatter(stepValue(d))) * 1.2)) + 16;
    const barsW = Math.max(0, measured - labelW - figuresW);
    // Between steps, a tapered band shows the narrowing; with conversion on it is tall enough to carry the rate.
    const gap = showConversion ? 22 : 8;
    const layout = useMemo(
        () =>
            computeFunnel({
                items: data.map((d) => ({
                    name: d.name,
                    value: stepValue(d),
                    color: resolveColor(d.color ?? color, 1),
                })),
                width: barsW,
                stepHeight,
                gap,
            }),
        [data, color, barsW, stepHeight, gap],
    );
    const focus = active !== null ? layout.steps[active] : undefined;
    const height = layout.height;
    const shown = revealed || !animate;

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, layout.steps.length, { wrap: false });
        const s = next === null ? undefined : layout.steps[next];
        if (s) {
            setActive(next);
            setReadout(
                `${s.name}: ${valueFormatter(s.value)}${s.index > 0 ? `, ${formatPercent(s.conversion, 1)} of the step before` : ''}`,
            );
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && focus && onStepClick) {
            e.preventDefault();
            onStepClick({ name: focus.name, value: focus.value, index: focus.index });
        }
    };

    return (
        <div data-slot="funnel" className={cx('w-full min-w-0', className)}>
            <ChartRegion
                ref={ref}
                title={title}
                inert={data.length === 0}
                hint={`Use the arrow keys to read each step.${onStepClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                className="w-full"
                style={{ height }}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setActive(null);
                    setReadout('');
                }}
            >
                {measured > 0 && (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className="block overflow-visible"
                        onPointerLeave={(e) => {
                            if (e.pointerType !== 'touch') setActive(null);
                        }}
                    >
                        {layout.steps.map((s) => {
                            const prev = layout.steps[s.index - 1];
                            const mid = s.y + s.height / 2;
                            return (
                                <g
                                    key={s.index}
                                    className={cx(onStepClick && 'cursor-pointer')}
                                    onPointerEnter={() => setActive(s.index)}
                                    onClick={() => onStepClick?.({ name: s.name, value: s.value, index: s.index })}
                                >
                                    {/* A full-width hit area, gaps included, keeps the hover stable across narrow steps. */}
                                    <rect
                                        x={0}
                                        y={s.y - (prev ? gap / 2 : 0)}
                                        width={measured}
                                        height={
                                            s.height +
                                            (prev ? gap / 2 : 0) +
                                            (s.index < layout.steps.length - 1 ? gap / 2 : 0)
                                        }
                                        fill="transparent"
                                    />
                                    {prev && (
                                        <path
                                            d={`M${labelW + prev.x},${prev.y + prev.height}H${labelW + prev.x + prev.width}L${labelW + s.x + s.width},${s.y}H${labelW + s.x}Z`}
                                            style={{ fill: s.color }}
                                            fillOpacity={shown ? 0.1 : 0}
                                            className="transition-[fill-opacity] duration-slow ease-theme"
                                        />
                                    )}
                                    {prev && showConversion && (
                                        <text
                                            x={labelW + barsW / 2}
                                            y={s.y - gap / 2}
                                            textAnchor="middle"
                                            dominantBaseline="central"
                                            className="fill-muted-foreground text-[11px] tabular-nums"
                                        >
                                            {formatPercent(s.conversion, 0)}
                                        </text>
                                    )}
                                    <text x={0} y={mid} dominantBaseline="central" className="fill-foreground text-xs">
                                        {fitText(s.name, labelW - 16, (t) => textWidth(t) * 1.1)}
                                    </text>
                                    <rect
                                        x={labelW + s.x}
                                        y={s.y}
                                        width={s.width}
                                        height={s.height}
                                        rx={MARK_RADII[radius]}
                                        opacity={active !== null && active !== s.index ? 0.4 : 1}
                                        style={{
                                            fill: s.color,
                                            transformBox: 'fill-box',
                                            transformOrigin: 'center',
                                            transform: shown ? 'scaleX(1)' : 'scaleX(0)',
                                            // Each step opens after the one above it.
                                            transition: animate
                                                ? `transform var(--duration-slow, 360ms) ${DRAW_EASE} calc(var(--duration-slow, 360ms) * ${(s.index * 0.4).toFixed(2)})`
                                                : undefined,
                                        }}
                                    />
                                    <text
                                        x={measured}
                                        y={mid}
                                        textAnchor="end"
                                        dominantBaseline="central"
                                        className="fill-foreground text-xs font-semibold tabular-nums"
                                    >
                                        {valueFormatter(s.value)}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                )}
                {focus && (
                    <ChartTooltip
                        anchor={{ x: labelW + focus.x + focus.width, y: focus.y + focus.height / 2 }}
                        bounds={{ width: measured, height: Math.max(height, 110) }}
                    >
                        <TooltipContent
                            title={focus.name}
                            items={[
                                { key: 'value', label: 'Count', value: valueFormatter(focus.value) },
                                { key: 'share', label: 'Of first step', value: formatPercent(focus.share, 1) },
                                ...(focus.index > 0
                                    ? [
                                          {
                                              key: 'conv',
                                              label: 'From previous',
                                              value: formatPercent(focus.conversion, 1),
                                          },
                                          {
                                              key: 'drop',
                                              label: 'Drop-off',
                                              value: formatPercent(focus.dropOff, 1),
                                              muted: true,
                                          },
                                      ]
                                    : []),
                            ]}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>

            <SrTable caption={title}>
                <thead>
                    <tr>
                        <th scope="col">Step</th>
                        <th scope="col">Count</th>
                        <th scope="col">From previous</th>
                    </tr>
                </thead>
                <tbody>
                    {layout.steps.map((s) => (
                        <tr key={s.index}>
                            <th scope="row">{s.name}</th>
                            <td>{valueFormatter(s.value)}</td>
                            <td>{s.index > 0 ? formatPercent(s.conversion, 1) : ''}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}

function FlowFunnel({
    data,
    series,
    valueFormatter = formatCompact,
    height = 220,
    width: fixedWidth,
    color,
    showConversion = true,
    onStepClick,
    animate = true,
    title,
    className,
}: FunnelChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [boxHeight, setBoxHeight] = useState(height);
    const [readout, setReadout] = useState('');
    const [activeSeries, setActiveSeries] = useState<string | null>(null);
    const [hover, setHover] = useState<{ column: number; x: number; y: number } | null>(null);
    const revealed = useReveal(animate);
    const id = useId();
    // Without series the flow is one band of each step's total.
    const split = series !== undefined && series.length > 0;
    const resolved = useMemo(
        () => resolveSeries(split ? series : [{ key: 'value', label: 'Count', color: color ?? 1 }], 'area'),
        [split, series, color],
    );
    const layout = useMemo(
        () =>
            computeFlowFunnel({
                steps: data.map((d) => ({
                    name: d.name,
                    values: split ? resolved.map((s) => d.breakdown?.[s.key] ?? 0) : [stepValue(d)],
                })),
                series: resolved,
                width: measured,
                height,
            }),
        [data, split, resolved, measured, height],
    );
    const focus = hover ? layout.columns[hover.column] : undefined;
    const focusRow = focus ? data[focus.index] : undefined;
    const columnW = measured / Math.max(1, data.length);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, hover?.column ?? null, layout.columns.length, { wrap: false });
        const c = next === null ? undefined : layout.columns[next];
        if (c) {
            setBoxHeight(e.currentTarget.offsetHeight);
            setHover({ column: c.index, x: c.x + 12, y: e.currentTarget.offsetHeight / 2 });
            const parts = split
                ? resolved.map((s) => `${s.label} ${valueFormatter(data[c.index]?.breakdown?.[s.key] ?? 0)}`)
                : [];
            setReadout([`${c.name}: ${valueFormatter(c.value)}`, ...parts].join(', '));
        } else if (e.key === 'Escape') setHover(null);
        else if ((e.key === 'Enter' || e.key === ' ') && focus && onStepClick) {
            e.preventDefault();
            onStepClick({ name: focus.name, value: focus.value, index: focus.index });
        }
    };

    return (
        <div ref={ref} data-slot="funnel" data-variant="flow" className={cx('w-full min-w-0 space-y-2', className)}>
            {split && (
                <ChartLegend
                    items={resolved.map((s) => ({ key: s.key, label: s.label, color: s.color }))}
                    onHover={setActiveSeries}
                />
            )}
            <ChartRegion
                title={title}
                inert={data.length === 0}
                hint={`Use the arrow keys to read each step.${onStepClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setHover(null);
                    setReadout('');
                }}
                className={cx(onStepClick && 'cursor-pointer')}
                onPointerMove={(e) => {
                    setBoxHeight(e.currentTarget.offsetHeight);
                    const box = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - box.left;
                    const n = layout.columns.length;
                    const column = Math.min(n - 1, Math.max(0, Math.floor((x / box.width) * n)));
                    setHover({ column, x, y: e.clientY - box.top });
                }}
                onPointerLeave={(e) => {
                    if (e.pointerType !== 'touch') setHover(null);
                }}
                onClick={() => focus && onStepClick?.({ name: focus.name, value: focus.value, index: focus.index })}
            >
                <div
                    className="grid"
                    style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}
                >
                    {layout.columns.map((c) => (
                        <div
                            key={c.index}
                            className={cx(
                                'min-w-0 pb-4 pr-2 transition-opacity duration-fast ease-theme',
                                c.index > 0 && 'pl-3',
                                hover && hover.column !== c.index && 'opacity-50',
                            )}
                        >
                            <div
                                className={cx(
                                    'font-semibold tracking-[-0.02em]',
                                    // The figure is the reading: it gets smaller before it gets cut.
                                    columnW < 76 ? 'text-sm' : columnW < 120 ? 'text-lg' : 'text-2xl',
                                )}
                            >
                                {valueFormatter(c.value)}
                            </div>
                            <div className="text-pretty break-words text-xs text-subtle-foreground">{c.name}</div>
                            {showConversion && c.index > 0 && (
                                <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                                    {formatPercent(c.share, 1)}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
                {measured > 0 && (
                    <svg width={measured} height={height} aria-hidden="true" className="block">
                        <defs>
                            {layout.bands.map((b, i) => (
                                <linearGradient key={b.key} id={`${id}-${i}`} x1="0" y1="0" x2="1" y2="0">
                                    {/* Fewer people, and surer ones: the band gathers colour as it narrows. */}
                                    <stop offset="0%" style={{ stopColor: b.color, stopOpacity: 0.24 }} />
                                    <stop offset="100%" style={{ stopColor: b.color, stopOpacity: 0.9 }} />
                                </linearGradient>
                            ))}
                        </defs>
                        <g
                            style={{
                                clipPath: revealed || !animate ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
                                transition: animate ? `clip-path ${DRAW} ${DRAW_EASE}` : undefined,
                            }}
                        >
                            {layout.bands.map((b, i) => (
                                <path
                                    key={b.key}
                                    d={b.path}
                                    fill={`url(#${id}-${i})`}
                                    opacity={activeSeries !== null && activeSeries !== b.key ? 0.3 : 1}
                                    className="transition-opacity duration-fast ease-theme"
                                />
                            ))}
                        </g>
                    </svg>
                )}
                {/* Column rules run through the figures and the bands. */}
                {layout.columns.slice(1).map((c) => (
                    <div
                        key={c.index}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 w-px bg-chart-grid"
                        style={{ left: c.x }}
                    />
                ))}
                {focus && focusRow && hover && (
                    <ChartTooltip anchor={hover} bounds={{ width: measured, height: boxHeight }}>
                        <TooltipContent
                            title={focus.name}
                            items={[
                                ...(split
                                    ? resolved.map((s) => ({
                                          key: s.key,
                                          label: s.label,
                                          color: s.color,
                                          value: valueFormatter(focusRow.breakdown?.[s.key] ?? 0),
                                      }))
                                    : []),
                                ...(focus.index > 0
                                    ? [
                                          {
                                              key: 'conv',
                                              label: 'From previous',
                                              value: formatPercent(focus.conversion, 1),
                                              muted: true,
                                          },
                                      ]
                                    : []),
                            ]}
                            footer={{ key: 'total', label: 'Total', value: valueFormatter(focus.value) }}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>

            <SrTable caption={title}>
                <thead>
                    <tr>
                        <th scope="col">Step</th>
                        {split &&
                            resolved.map((s) => (
                                <th key={s.key} scope="col">
                                    {s.label}
                                </th>
                            ))}
                        <th scope="col">Total</th>
                    </tr>
                </thead>
                <tbody>
                    {layout.columns.map((c) => (
                        <tr key={c.index}>
                            <th scope="row">{c.name}</th>
                            {split &&
                                resolved.map((s) => (
                                    <td key={s.key}>{valueFormatter(data[c.index]?.breakdown?.[s.key] ?? 0)}</td>
                                ))}
                            <td>{valueFormatter(c.value)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
