import { memo, type CSSProperties } from 'react';
import { CHART_CHROME } from '../../color';
import type { SeriesGeometry } from '../../layout/cartesian';
import { barPath } from '../../shape';
import type { Formatter } from '../../types';
import { AFTER_DRAW, DRAW, DRAW_EASE, textWidth, useResized, VALUE_LABEL_CLASS } from '../utils';
import { markTransform, pt, type Frame } from './frame';

export type ValueLabels = 'none' | 'all' | 'last';

export interface MarksProps {
    frame: Frame;
    /** Prefix for the clip and gradient ids. */
    id: string;
    /** Hovered row, which dims the other bars. */
    active: number | null;
    /** Series emphasised from its label or the legend; the others fade. */
    emphasis: string | null;
    stacked: boolean;
    /** Shares of a whole: the totals are all 100% and are not printed. */
    percent: boolean;
    dots: 'none' | 'last' | 'all';
    showValues: ValueLabels;
    formatOf: (s: SeriesGeometry) => Formatter;
    /** Whether the reveal transition has run; marks start collapsed. */
    revealed: boolean;
    animate: boolean;
    /** Radius of a bar's outer end, px. */
    radius: number;
}

const DIM = 0.4;
const FADE = 0.18;

const r = (n: number) => Math.round(n * 100) / 100;

/** Every bar of a series as one path of rectangles. */
function barsPath(bars: SeriesGeometry['bars']): string {
    return bars.map((b) => `M${r(b.x)} ${r(b.y)}h${r(b.width)}v${r(b.height)}h${r(-b.width)}Z`).join('');
}

export function lastValueIndex(values: (number | null)[]): number {
    for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
    return -1;
}

const FAST = 'var(--duration-fast, 120ms) var(--ease, ease-out)';

/** Bars, area washes, lines and their dots, all in computed space. */
function MarksView({
    frame,
    id,
    active,
    emphasis,
    stacked,
    percent,
    formatOf,
    revealed,
    animate,
    radius,
    showValues: valuesProp,
    dots: dotsProp,
}: MarksProps) {
    const { layout, transposed } = frame;
    const { plot } = layout;
    const resized = useResized(frame.width, frame.height);
    const barSeries = layout.series.filter((s) => s.type === 'bar');
    const drawn = revealed || !animate;
    // A sampled chart has a mark per pixel column: a dot or label on each would be a smear.
    const dots = layout.sampled && dotsProp === 'all' ? 'last' : dotsProp;
    const showValues = layout.sampled && valuesProp === 'all' ? 'last' : valuesProp;
    // Past a few hundred bars, one path per series draws the same pixels as one each.
    const batched = layout.sampled || layout.x.bandwidth < 2;
    const seriesOpacity = (key: string) => (emphasis !== null && emphasis !== key ? FADE : 1);
    const rows = layout.series[0]?.values.length ?? 0;
    /** What arrives with the line: end dots, washes, values. */
    const after: CSSProperties | undefined = animate
        ? {
              opacity: drawn ? 1 : 0,
              transition: `opacity var(--duration-slow, 360ms) var(--ease, ease-out) ${AFTER_DRAW}`,
          }
        : undefined;
    /** Bars rise from their own zero, one after the other along the axis. */
    const rise = (zero: number, i: number): CSSProperties => ({
        transformOrigin: `0px ${r(zero)}px`,
        transform: drawn ? 'scaleY(1)' : 'scaleY(0)',
        transition: animate
            ? `transform calc(var(--duration-slow, 360ms) * 1.2) var(--ease-enter, ${DRAW_EASE}) calc(var(--duration-slow, 360ms) * ${r((i / Math.max(1, rows)) * 0.9)}), ${resized ? '' : 'd var(--duration-normal, 200ms) var(--ease, ease-out), '}opacity ${FAST}`
            : undefined,
    });

    // A stack prints one total at its outer end, not a number in every segment.
    const totals: { x: number; y: number; total: number; format: Formatter }[] = [];
    // A row of nothing but zeros is a reading too: a hair on the baseline, where a missing row is empty.
    const zeros: { x: number; width: number; y: number; color: string }[] = [];
    if (!batched && barSeries.length) {
        for (let ri = 0; ri < rows; ri++) {
            const segments = barSeries.map((s) => s.bars.find((b) => b.index === ri)).filter((b) => b !== undefined);
            const first = segments[0];
            if (!first) continue;
            if (!stacked) continue;
            const total = segments.reduce((sum, b) => sum + b.value, 0);
            if (segments.every((b) => b.value === 0)) {
                zeros.push({ x: first.x, width: first.width, y: layout.baseline, color: CHART_CHROME.axis });
            }
            const top = Math.min(...segments.map((b) => b.y));
            const format = formatOf(barSeries[0] as SeriesGeometry);
            if (showValues !== 'none' && !percent && textWidth(format(total)) <= layout.x.step + 4) {
                totals.push({ x: first.x + first.width / 2, y: top, total, format });
            }
        }
        if (!stacked) {
            for (const s of barSeries) {
                for (const b of s.bars) {
                    if (b.value === 0) zeros.push({ x: b.x, width: b.width, y: b.y, color: s.color });
                }
            }
        }
    }

    return (
        <g data-slot="chart-marks">
            <defs>
                <clipPath id={`${id}-clip`}>
                    {/* The line draws itself: the window opens from the left at a pen's pace. The slack keeps strokes
                        and end dots on the edge whole. */}
                    <rect
                        x={plot.x - 7}
                        y={plot.y - 7}
                        width={plot.width + 14}
                        height={plot.height + 14}
                        style={
                            animate
                                ? {
                                      transformBox: 'fill-box',
                                      transformOrigin: 'left',
                                      transform: drawn ? 'scaleX(1)' : 'scaleX(0)',
                                      transition: `transform ${DRAW} ${DRAW_EASE}`,
                                  }
                                : undefined
                        }
                    />
                </clipPath>
                {/* Ids by position: a series key ("social media") is not a safe url(#…) fragment. The wash is thickest
                    at the far end of the scale and gone at zero, on either side of it. */}
                {layout.series.map((s, i) => {
                    if (s.type !== 'area' || stacked) return null;
                    const zero = s.scale(Math.min(Math.max(0, s.scale.domain[0]), s.scale.domain[1]));
                    const at = plot.height > 0 ? (zero - plot.y) / plot.height : 1;
                    return (
                        <linearGradient
                            key={s.key}
                            id={`${id}-g-${i}`}
                            gradientUnits="userSpaceOnUse"
                            x1={0}
                            y1={plot.y}
                            x2={0}
                            y2={plot.y + plot.height}
                        >
                            <stop offset="0%" stopColor={s.color} stopOpacity={at > 0 ? 0.24 : 0} />
                            <stop offset={`${r(at * 100)}%`} stopColor={s.color} stopOpacity={0.02} />
                            <stop offset="100%" stopColor={s.color} stopOpacity={at < 1 ? 0.24 : 0.02} />
                        </linearGradient>
                    );
                })}
            </defs>

            {/* Bars */}
            {barSeries.length > 0 && (
                <g transform={markTransform(frame)}>
                    {barSeries.map((s) => {
                        const zero = s.scale(Math.min(Math.max(0, s.scale.domain[0]), s.scale.domain[1]));
                        return (
                            <g
                                key={s.key}
                                style={{ fill: s.color }}
                                opacity={seriesOpacity(s.key)}
                                className="transition-opacity duration-fast ease-theme"
                            >
                                {batched ? (
                                    <path data-slot="chart-bar" d={barsPath(s.bars)} style={rise(zero, 0)} />
                                ) : (
                                    s.bars.map((b) =>
                                        b.value === 0 ? null : (
                                            <path
                                                key={b.index}
                                                data-slot="chart-bar"
                                                d={barPath(b, radius, b.value > 0, b.end)}
                                                opacity={active !== null && active !== b.index ? DIM : 1}
                                                style={rise(zero, b.index)}
                                            />
                                        ),
                                    )
                                )}
                            </g>
                        );
                    })}
                    {zeros.map((z, i) => (
                        <line
                            key={i}
                            data-slot="chart-zero"
                            x1={z.x}
                            x2={z.x + z.width}
                            y1={z.y}
                            y2={z.y}
                            strokeWidth={2}
                            style={{ stroke: z.color, ...after }}
                        />
                    ))}
                </g>
            )}

            {/* Lines and areas */}
            <g clipPath={animate ? `url(#${id}-clip)` : undefined} transform={markTransform(frame)}>
                {layout.series.map((s, i) =>
                    s.type === 'bar' ? null : (
                        <g
                            key={s.key}
                            opacity={seriesOpacity(s.key)}
                            className="transition-opacity duration-fast ease-theme"
                        >
                            {s.type === 'area' && (
                                <path
                                    data-slot="chart-wash"
                                    d={s.area}
                                    fill={stacked ? s.color : `url(#${id}-g-${i})`}
                                    fillOpacity={stacked ? 0.18 : 1}
                                    style={after}
                                />
                            )}
                            {s.bridge && (
                                <path
                                    data-slot="chart-gap"
                                    d={s.bridge}
                                    fill="none"
                                    style={{ stroke: s.color }}
                                    strokeWidth={1.5}
                                    strokeDasharray="1 5"
                                    strokeLinecap="round"
                                    opacity={0.7}
                                />
                            )}
                            <path
                                data-slot="chart-line"
                                d={s.line}
                                fill="none"
                                style={{ stroke: s.color }}
                                strokeWidth={2}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                            />
                            {dots === 'all'
                                ? s.points.map((p, pi) =>
                                      p ? <Dot key={pi} x={p.x} y={p.y} size={3} color={s.color} /> : null,
                                  )
                                : s.lone.map((pi) => {
                                      const p = s.points[pi];
                                      return p ? <Dot key={pi} x={p.x} y={p.y} size={3} color={s.color} /> : null;
                                  })}
                            {dots === 'last' &&
                                (() => {
                                    const p = s.points[lastValueIndex(s.values)];
                                    return p ? <Dot x={p.x} y={p.y} size={4} color={s.color} style={after} /> : null;
                                })()}
                        </g>
                    ),
                )}
            </g>

            {/* Data labels live outside the rotated group so the text stays upright. */}
            {showValues !== 'none' && (
                <g data-slot="chart-values" style={after}>
                    {totals.map((t, i) => {
                        const [x, y] = pt(frame, t.x, t.y);
                        return (
                            <text
                                key={i}
                                x={transposed ? x + 6 : x}
                                y={transposed ? y : y - 6}
                                textAnchor={transposed ? 'start' : 'middle'}
                                dominantBaseline={transposed ? 'central' : undefined}
                                className={VALUE_LABEL_CLASS}
                            >
                                {t.format(t.total)}
                            </text>
                        );
                    })}
                    {!stacked &&
                        !batched &&
                        barSeries.map((s) => {
                            const lastIndex = lastValueIndex(s.values);
                            return s.bars.map((b) => {
                                if (showValues === 'last' && b.index !== lastIndex) return null;
                                const label = formatOf(s)(b.value);
                                // A label wider than its bar's share of the row would run into its neighbour.
                                const room = transposed ? b.width + 6 : layout.x.step / barSeries.length;
                                if ((transposed ? 12 : textWidth(label) + 2) > room) return null;
                                const up = b.value >= 0;
                                const [x, y] = pt(frame, b.x + b.width / 2, up ? b.y : b.y + b.height);
                                return transposed ? (
                                    <text
                                        key={`${s.key}-${b.index}`}
                                        x={up ? x + 6 : x - 6}
                                        y={y}
                                        textAnchor={up ? 'start' : 'end'}
                                        dominantBaseline="central"
                                        className={VALUE_LABEL_CLASS}
                                    >
                                        {label}
                                    </text>
                                ) : (
                                    <text
                                        key={`${s.key}-${b.index}`}
                                        x={x}
                                        y={up ? y - 6 : y + 14}
                                        textAnchor="middle"
                                        className={VALUE_LABEL_CLASS}
                                    >
                                        {label}
                                    </text>
                                );
                            });
                        })}
                    {showValues === 'all' &&
                        layout.series
                            .filter((s) => s.type !== 'bar')
                            .map((s) =>
                                s.points.map((q, qi) => {
                                    const v = s.values[qi];
                                    if (!q || v === null || v === undefined) return null;
                                    const label = formatOf(s)(v);
                                    if (textWidth(label) + 2 > layout.x.step) return null;
                                    const [x, y] = pt(frame, q.x, q.y);
                                    return (
                                        <text
                                            key={`${s.key}-${qi}`}
                                            x={x}
                                            y={y - 10}
                                            textAnchor="middle"
                                            className={VALUE_LABEL_CLASS}
                                        >
                                            {label}
                                        </text>
                                    );
                                }),
                            )}
                </g>
            )}
        </g>
    );
}

/** A point on a line, ringed in the surface colour so it stays whole where it crosses anything. */
export function Dot({
    x,
    y,
    size,
    color,
    style,
}: {
    x: number;
    y: number;
    size: number;
    color: string;
    style?: CSSProperties;
}) {
    return (
        <circle
            cx={x}
            cy={y}
            r={size}
            strokeWidth={2}
            stroke={CHART_CHROME.surface}
            style={{ fill: color, paintOrder: 'stroke', ...style }}
        />
    );
}

export const Marks = memo(MarksView);
