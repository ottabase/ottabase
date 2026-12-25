import { CHART_CHROME, resolveColor } from '../../color';
import type { ChartColor } from '../../types';
import { fitText, textWidth, TICK_CLASS } from '../utils';
import { markTransform, pt, type Frame } from './frame';

export interface ReferenceLine {
    value: number;
    label?: string;
    /** Default: the axis colour. A target or SLO usually takes a tone. */
    color?: ChartColor;
    /** Which y axis the value belongs to. Default `left`. */
    axis?: 'left' | 'right';
}

export interface ReferenceArea {
    /** First row of the band: a row index, or the index column's value. */
    from: number | string;
    /** Last row, inclusive. */
    to: number | string;
    label?: string;
    /** Default: the neutral slot. */
    color?: ChartColor;
}

export interface Annotation {
    /** The row to mark: a row index, or the index column's value. */
    index: number | string;
    label: string;
    /** Default: the label colour. */
    color?: ChartColor;
}

export type ResolvedReferenceArea = ReferenceArea & { fromIndex: number; toIndex: number };
export type ResolvedAnnotation = Annotation & { rowIndex: number };

export interface BandsProps {
    frame: Frame;
    /** Resolved to row indexes already; out-of-range entries dropped. */
    referenceAreas: ResolvedReferenceArea[];
    /** Selected row range, inclusive, in any order. */
    selection: [number, number] | null;
    /** Hovered row. */
    active: number | null;
    hasBars: boolean;
    showCursor: boolean;
}

export interface OverlayLinesProps extends Omit<BandsProps, 'selection'> {
    referenceLines: ReferenceLine[];
    annotations: ResolvedAnnotation[];
}

/** What follows the pointer moves; it does not jump. */
const GLIDE = 'transition-transform duration-fast ease-theme';

/** Behind the marks: reference bands, the hovered band and the range selection. */
export function Bands({ frame, referenceAreas, selection, active, hasBars, showCursor }: BandsProps) {
    const { layout } = frame;
    const { plot, x } = layout;
    const half = x.step / 2;
    const clamp = (v: number) => Math.min(Math.max(v, plot.x), plot.x + plot.width);
    const bandOf = (a: number, b: number): [number, number] => {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        return [clamp((x.centers[lo] ?? plot.x) - half), clamp((x.centers[hi] ?? plot.x) + half)];
    };
    const picked = selection ? bandOf(...selection) : null;

    return (
        <g data-slot="chart-bands" transform={markTransform(frame)}>
            {referenceAreas.map((a, i) => {
                const [x0, x1] = bandOf(a.fromIndex, a.toIndex);
                return (
                    <rect
                        key={`area-${i}`}
                        x={x0}
                        y={plot.y}
                        width={Math.max(0, x1 - x0)}
                        height={plot.height}
                        style={{ fill: resolveColor(a.color, 8) }}
                        opacity={0.1}
                    />
                );
            })}
            {showCursor && hasBars && active !== null && (
                <rect
                    x={0}
                    y={plot.y}
                    width={Math.max(x.step, 1)}
                    height={plot.height}
                    className={`fill-foreground ${GLIDE}`}
                    style={{ transform: `translateX(${(x.centers[active] ?? 0) - half}px)` }}
                    opacity={0.05}
                />
            )}
            {picked && (
                <g data-slot="chart-selection">
                    <rect
                        x={picked[0]}
                        y={plot.y}
                        width={Math.max(0, picked[1] - picked[0])}
                        height={plot.height}
                        className="fill-primary"
                        opacity={0.1}
                    />
                    {picked.map((edge, i) => (
                        <line
                            key={i}
                            x1={edge}
                            x2={edge}
                            y1={plot.y}
                            y2={plot.y + plot.height}
                            strokeWidth={1.5}
                            className="stroke-primary"
                        />
                    ))}
                </g>
            )}
        </g>
    );
}

/** Drawn above the marks: reference lines, annotations, and the one crosshair of a line chart. */
export function OverlayLines({
    frame,
    referenceLines,
    referenceAreas,
    annotations,
    active,
    hasBars,
    showCursor,
}: OverlayLinesProps) {
    const { layout, transposed } = frame;
    const { plot, x } = layout;
    const halo = {
        paintOrder: 'stroke',
        stroke: CHART_CHROME.surface,
        strokeWidth: 4,
        strokeLinejoin: 'round',
    } as const;
    return (
        <g data-slot="chart-overlays">
            {referenceLines.map((line, i) => {
                const scale = line.axis === 'right' && layout.y2 ? layout.y2 : layout.y;
                const yv = scale(line.value);
                const color = line.color === undefined ? CHART_CHROME.label : resolveColor(line.color, 8);
                const [x1, y1] = pt(frame, plot.x, yv);
                const [x2, y2] = pt(frame, plot.x + plot.width, yv);
                return (
                    <g key={`ref-${i}`}>
                        <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            style={{ stroke: color }}
                            strokeWidth={1.5}
                            strokeDasharray="6 4"
                        />
                        {line.label &&
                            (transposed ? (
                                <text x={x1} y={plot.x - 4} textAnchor="middle" className={TICK_CLASS}>
                                    {line.label}
                                </text>
                            ) : (
                                <text
                                    x={x2}
                                    y={y2 - 6 < 10 ? y2 + 14 : y2 - 6}
                                    textAnchor="end"
                                    className="fill-foreground text-[11px]"
                                    style={halo}
                                >
                                    {line.label}
                                </text>
                            ))}
                    </g>
                );
            })}

            {referenceAreas.map((a, i) => {
                if (!a.label) return null;
                const lo = Math.min(a.fromIndex, a.toIndex);
                const hi = Math.max(a.fromIndex, a.toIndex);
                const start = Math.max(plot.x, (x.centers[lo] ?? plot.x) - x.step / 2);
                // Up to half as wide again as its band, a label may lean out of it; more and it would name the wrong days.
                const label = fitText(a.label, Math.max((hi - lo + 1) * x.step * 1.5, 48));
                const [lx, ly] = pt(frame, start + 5, plot.y + 11);
                return (
                    <text key={`area-label-${i}`} x={lx} y={ly} className={TICK_CLASS}>
                        {label}
                    </text>
                );
            })}

            {annotations.map((a, i) => {
                const at = x.centers[a.rowIndex] ?? 0;
                const color = a.color === undefined ? CHART_CHROME.label : resolveColor(a.color, 8);
                const [x1, y1] = pt(frame, at, plot.y);
                const [x2, y2] = pt(frame, at, plot.y + plot.height);
                // The label goes to the side that has room for it.
                const left = !transposed && x1 + 8 + textWidth(a.label) > plot.x + plot.width;
                return (
                    <g key={`ann-${i}`}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: color }} strokeWidth={1} />
                        <circle cx={x1} cy={y1} r={3} style={{ fill: color }} />
                        <text
                            x={transposed ? x1 + 4 : left ? x1 - 8 : x1 + 8}
                            y={y1 + (transposed ? 12 : 0)}
                            textAnchor={left ? 'end' : 'start'}
                            dominantBaseline="central"
                            className="fill-foreground text-[11px]"
                            style={halo}
                        >
                            {a.label}
                        </text>
                    </g>
                );
            })}

            {showCursor && !hasBars && active !== null && (
                <line
                    data-slot="chart-crosshair"
                    x1={0}
                    y1={0}
                    x2={transposed ? plot.height : 0}
                    y2={transposed ? 0 : plot.height}
                    className={GLIDE}
                    style={{
                        stroke: CHART_CHROME.label,
                        transform: (() => {
                            const at = x.centers[active] ?? 0;
                            const [cx, cy] = transposed ? pt(frame, at, plot.y + plot.height) : [at, plot.y];
                            return `translate(${cx}px, ${cy}px)`;
                        })(),
                    }}
                    strokeWidth={1}
                />
            )}
        </g>
    );
}
