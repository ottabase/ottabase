import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CHART_CHROME, resolveColor } from '../color';
import { groupOther, toNumber } from '../data';
import { formatCompact, formatPercent } from '../format';
import { computeDonut, type DonutSegment } from '../layout/donut';
import type { ChartColor, ChartRow, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartLegend } from './ChartLegend';
import { ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { ringCenterline } from './ProgressCircle';
import { cx, DRAW, DRAW_EASE, MARK_RADII, stepIndex, useReveal } from './utils';

export interface DonutChartProps {
    data: ChartRow[];
    /** Column with the slice name. Default `name`. */
    index?: string;
    /** Column with the slice value. Default `value`. */
    category?: string;
    /**
     * Slice colours: by name (`{ Failed: 'danger' }`, the way a status breakdown takes
     * its tones) or by position. Unlisted slices take the next categorical slot.
     */
    colors?: Record<string, ChartColor> | ChartColor[];
    /** `pie` fills the centre; `half` draws the top half (a gauge-like breakdown). Default `donut`. */
    variant?: 'donut' | 'pie' | 'half';
    /** Square size in px. Default 160. */
    size?: number;
    /** Ring width in px. */
    thickness?: number;
    valueFormatter?: Formatter;
    /** Under the total in the centre ("packages", "visits"). */
    label?: ReactNode;
    /** Replaces the centre total. */
    centerValue?: ReactNode;
    /** Most slices drawn; the smallest fold into "Other". Default 8, the slot count. */
    maxSlices?: number;
    /** Sort slices largest first. Default: keep the given order. */
    sort?: boolean;
    showLegend?: boolean;
    /** Legend placement. Default `bottom`. */
    legendPosition?: 'bottom' | 'right';
    /** A floating tooltip on hover. Default: only where there is no centre to read in (`pie`), or with `renderTooltip`. */
    showTooltip?: boolean;
    /** Replace the tooltip body. */
    renderTooltip?: (slice: { name: string; value: number; share: number; color: string }) => ReactNode;
    onSliceClick?: (slice: { name: string; value: number }) => void;
    animate?: boolean;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    title?: string;
    emptyText?: ReactNode;
    className?: string;
}

/** Part of a whole: a ring drawn in one turn. Its centre shows the total, or the slice being read. */
export function DonutChart({
    data,
    index = 'name',
    category = 'value',
    colors,
    variant = 'donut',
    size = 160,
    thickness,
    valueFormatter = formatCompact,
    label,
    centerValue,
    maxSlices = 8,
    sort = false,
    showLegend = true,
    legendPosition = 'bottom',
    renderTooltip,
    showTooltip = variant === 'pie' || renderTooltip !== undefined,
    onSliceClick,
    animate = true,
    radius = 'sm',
    title,
    emptyText = 'No data',
    className,
}: DonutChartProps) {
    const [active, setActive] = useState<number | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);
    const id = useId();

    const items = useMemo(() => {
        const raw = data.map((row) => ({ name: String(row[index] ?? ''), value: toNumber(row[category]) ?? 0 }));
        const sorted = sort ? [...raw].sort((a, b) => b.value - a.value) : raw;
        const sliced = raw.length > maxSlices ? groupOther(sorted, maxSlices - 1) : sorted;
        return sliced.map((item, i) => {
            const explicit = Array.isArray(colors) ? colors[i] : colors?.[item.name];
            // "Other" is the neutral slot when nothing claims it.
            const fallback = raw.length > maxSlices && i === sliced.length - 1 ? 8 : i + 1;
            return { ...item, color: resolveColor(explicit, fallback) };
        });
    }, [data, index, category, colors, maxSlices, sort]);

    const half = variant === 'half';
    const ring = variant === 'pie' ? size / 2 : (thickness ?? Math.max(8, Math.round(size * 0.13)));
    const layout = useMemo(
        () =>
            computeDonut({
                items,
                size,
                thickness: ring,
                cornerRadius: MARK_RADII[radius],
                startAngle: half ? -90 : 0,
                endAngle: half ? 90 : undefined,
            }),
        [items, size, ring, half, radius],
    );

    const focus: DonutSegment | undefined = active !== null ? layout.segments[active] : undefined;
    const empty = layout.total === 0;
    const boxHeight = layout.height;

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, layout.segments.length);
        if (next !== null) {
            const s = layout.segments[next];
            setPointer(null);
            setActive(next);
            if (s) setReadout(`${s.name}: ${valueFormatter(s.value)}, ${formatPercent(s.share, 0)}`);
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && focus && onSliceClick) {
            e.preventDefault();
            onSliceClick({ name: focus.name, value: focus.value });
        }
    };

    const anchor = pointer ?? (focus ? focus.centroid : { x: 0, y: 0 });
    const outer = size / 2;

    return (
        <div
            data-slot="chart"
            className={cx(
                'flex gap-x-8 gap-y-3',
                legendPosition === 'right' ? 'flex-row flex-wrap items-center justify-center' : 'flex-col items-center',
                className,
            )}
        >
            <ChartRegion
                title={title}
                inert={empty}
                hint="Use the arrow keys to read each part."
                readout={readout}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setActive(null);
                    setReadout('');
                }}
                className="shrink-0"
                style={{ width: size, height: boxHeight }}
            >
                <svg
                    width={size}
                    height={boxHeight}
                    aria-hidden="true"
                    className="block overflow-visible"
                    onPointerMove={(e) => {
                        const box = e.currentTarget.getBoundingClientRect();
                        setPointer({ x: e.clientX - box.left, y: e.clientY - box.top });
                    }}
                    onPointerLeave={() => {
                        setActive(null);
                        setPointer(null);
                    }}
                >
                    {animate && (
                        <mask
                            id={`${id}-turn`}
                            maskUnits="userSpaceOnUse"
                            x={-8}
                            y={-8}
                            width={size + 16}
                            height={size + 16}
                        >
                            {/* The ring is drawn in one turn: a wide stroke runs along its middle and uncovers it. */}
                            <path
                                d={ringCenterline(
                                    layout.cx,
                                    layout.cy,
                                    outer,
                                    outer - ring,
                                    half ? -Math.PI / 2 : 0,
                                    half ? Math.PI / 2 : Math.PI * 2,
                                )}
                                fill="none"
                                stroke="#fff"
                                strokeWidth={ring + 16}
                                pathLength={1}
                                strokeDasharray="1 2"
                                strokeDashoffset={revealed ? 0 : 1.01}
                                style={{ transition: `stroke-dashoffset ${DRAW} ${DRAW_EASE}` }}
                            />
                        </mask>
                    )}
                    {(empty || half) && <path d={layout.track} fill={CHART_CHROME.grid} />}
                    <g mask={animate ? `url(#${id}-turn)` : undefined}>
                        {layout.segments.map((s, i) => (
                            <path
                                key={s.name}
                                d={s.path}
                                style={{ fill: s.color, transformOrigin: `${layout.cx}px ${layout.cy}px` }}
                                opacity={active !== null && active !== i ? 0.35 : 1}
                                className={cx(
                                    'transition-[opacity,transform] duration-normal ease-theme',
                                    active === i && 'scale-[1.035]',
                                    onSliceClick && 'cursor-pointer',
                                )}
                                onPointerEnter={() => setActive(i)}
                                onClick={() => onSliceClick?.({ name: s.name, value: s.value })}
                            />
                        ))}
                    </g>
                </svg>
                {variant !== 'pie' && (
                    <div
                        className={cx(
                            'pointer-events-none absolute inset-x-0 flex flex-col items-center text-center',
                            half ? 'bottom-0 justify-end' : 'inset-y-0 justify-center',
                        )}
                        style={{ paddingInline: ring + 8 }}
                    >
                        {empty ? (
                            <span className="text-sm text-muted-foreground">{emptyText}</span>
                        ) : (
                            <>
                                <span
                                    className="font-semibold leading-none tracking-[-0.03em]"
                                    style={{ fontSize: Math.max(16, Math.min(34, size / 6)) }}
                                >
                                    {focus
                                        ? valueFormatter(focus.value)
                                        : (centerValue ?? valueFormatter(layout.total))}
                                </span>
                                <span className="mt-1.5 max-w-full truncate text-xs text-muted-foreground">
                                    {focus ? `${focus.name}, ${formatPercent(focus.share, 0)}` : label}
                                </span>
                            </>
                        )}
                    </div>
                )}
                {showTooltip && focus && (
                    <ChartTooltip anchor={anchor} bounds={{ width: size, height: boxHeight }}>
                        {renderTooltip ? (
                            renderTooltip({
                                name: focus.name,
                                value: focus.value,
                                share: focus.share,
                                color: focus.color,
                            })
                        ) : (
                            <TooltipContent
                                items={[
                                    {
                                        key: focus.name,
                                        label: focus.name,
                                        color: focus.color,
                                        shape: 'square',
                                        value: valueFormatter(focus.value),
                                        note: formatPercent(focus.share),
                                    },
                                ]}
                            />
                        )}
                    </ChartTooltip>
                )}
            </ChartRegion>

            {showLegend && !empty && (
                <ChartLegend
                    direction={legendPosition === 'right' ? 'column' : 'row'}
                    className={legendPosition === 'right' ? 'min-w-40 max-w-60 flex-1' : 'justify-center'}
                    items={layout.segments.map((s) => ({
                        key: s.name,
                        label: s.name,
                        color: s.color,
                        value: valueFormatter(s.value),
                    }))}
                    onHover={(key) => setActive(key === null ? null : layout.segments.findIndex((s) => s.name === key))}
                />
            )}

            <SrTable caption={title}>
                <tbody>
                    {layout.segments.map((s) => (
                        <tr key={s.name}>
                            <th scope="row">{s.name}</th>
                            <td>{valueFormatter(s.value)}</td>
                            <td>{formatPercent(s.share)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
