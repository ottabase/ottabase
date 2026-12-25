import { useId, useMemo } from 'react';
import { CHART_CHROME, resolveSeries } from '../color';
import { computeCartesian } from '../layout/cartesian';
import { barPath } from '../shape';
import type { ChartColor, ChartRow, Curve, MarkRadius } from '../types';
import { AFTER_DRAW, cx, DRAW, DRAW_EASE, MARK_RADII, useElementWidth, useReveal } from './utils';

export interface SparklineProps {
    /** Plain numbers, or rows with `index`/`category` columns. */
    data: number[] | ChartRow[];
    /** Value column when `data` is rows. Default `value`. */
    category?: string;
    type?: 'line' | 'area' | 'bar';
    color?: ChartColor;
    curve?: Curve;
    /** Default 32. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    /** Start at the lowest value instead of zero, to show the shape of a series far from zero. Lines only. */
    autoMinValue?: boolean;
    /** Radius of a bar's outer end: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    /** Reveal transition on mount. Default on; collapses under `prefers-reduced-motion`. */
    animate?: boolean;
    /** Accessible name, e.g. "Signups, last 14 days". Without one the sparkline is decorative. */
    title?: string;
    className?: string;
}

/** A word-sized trend with no axes, for a `Stat` tile's foot or a table cell. */
export function Sparkline({
    data,
    category = 'value',
    type = 'line',
    color,
    curve = 'linear',
    height = 32,
    width: fixedWidth,
    autoMinValue = type === 'line',
    radius = 'sm',
    animate = true,
    title,
    className,
}: SparklineProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const revealed = useReveal(animate);
    const drawn = revealed || !animate;
    const id = useId();
    const rows = useMemo<ChartRow[]>(
        () =>
            (data as (number | ChartRow)[]).map((d, i) =>
                typeof d === 'number' ? { i: String(i), [category]: d } : d,
            ),
        [data, category],
    );
    const series = useMemo(() => resolveSeries([{ key: category, color }], type), [category, color, type]);
    const layout = useMemo(
        () =>
            measured > 0
                ? computeCartesian({
                      data: rows,
                      index: 'i',
                      series,
                      width: measured,
                      height,
                      curve,
                      autoMinValue,
                      showXAxis: false,
                      showYAxis: false,
                      // Room for the end dot.
                      inset: type === 'bar' ? {} : { top: 4, bottom: 4 },
                      barPadding: 0.25,
                  })
                : null,
        [rows, series, measured, height, curve, autoMinValue, type],
    );
    const s = layout?.series[0];
    const last = s ? [...s.points].reverse().find((p) => p !== null) : undefined;
    // Nothing counted yet is a flat line, not a missing one.
    const quiet = s ? s.values.every((v) => !v) : false;

    return (
        <div
            ref={ref}
            data-slot="sparkline"
            role={title ? 'img' : undefined}
            aria-label={title}
            aria-hidden={title ? undefined : true}
            className={cx('w-full min-w-0', className)}
            style={{ height }}
        >
            {layout && s && (
                <svg width={measured} height={height} className="block overflow-visible">
                    <defs>
                        <clipPath id={`${id}-clip`}>
                            <rect
                                x={-4}
                                y={-4}
                                width={measured + 8}
                                height={height + 8}
                                style={{
                                    transformOrigin: '-4px 0px',
                                    transform: drawn ? 'scaleX(1)' : 'scaleX(0)',
                                    transition: animate ? `transform ${DRAW} ${DRAW_EASE}` : undefined,
                                }}
                            />
                        </clipPath>
                    </defs>
                    <g clipPath={animate ? `url(#${id}-clip)` : undefined}>
                        {type === 'bar' ? (
                            <g style={{ fill: s.color }}>
                                {s.bars.map((b) =>
                                    b.value === 0 ? (
                                        <rect
                                            key={b.index}
                                            x={b.x}
                                            y={Math.min(b.y, height - 1)}
                                            width={b.width}
                                            height={1}
                                            opacity={0.5}
                                        />
                                    ) : (
                                        <path key={b.index} d={barPath(b, MARK_RADII[radius], b.value > 0)} />
                                    ),
                                )}
                            </g>
                        ) : (
                            <>
                                {type === 'area' && <path d={s.area} style={{ fill: s.color }} opacity={0.14} />}
                                {s.bridge && (
                                    <path
                                        d={s.bridge}
                                        fill="none"
                                        style={{ stroke: s.color }}
                                        strokeWidth={1.25}
                                        strokeDasharray="1 4"
                                        strokeLinecap="round"
                                    />
                                )}
                                <path
                                    d={s.line}
                                    fill="none"
                                    style={{ stroke: quiet ? CHART_CHROME.axis : s.color }}
                                    strokeWidth={1.75}
                                    strokeLinejoin="round"
                                    strokeLinecap="round"
                                />
                                {last && !quiet && (
                                    <circle
                                        cx={last.x}
                                        cy={last.y}
                                        r={2.5}
                                        style={{
                                            fill: s.color,
                                            opacity: drawn ? 1 : 0,
                                            transition: animate
                                                ? `opacity var(--duration-normal, 200ms) ease ${AFTER_DRAW}`
                                                : undefined,
                                        }}
                                    />
                                )}
                            </>
                        )}
                    </g>
                </svg>
            )}
        </div>
    );
}
