import { memo } from 'react';
import { CHART_CHROME } from '../../color';
import type { Tick } from '../../layout/cartesian';
import { TICK_CLASS } from '../utils';
import { pt, type AxesLayout, type Frame } from './frame';

export interface AxesProps {
    frame: Frame<AxesLayout>;
    showGrid: boolean;
    showXAxis: boolean;
    showYAxis: boolean;
    xTitle?: string;
    yTitle?: string;
    y2Title?: string;
    /** Category ticks for a horizontal chart (the engine thins labels for vertical ones only). */
    categoryTicks: Tick[];
}

/**
 * Grid lines, tick labels and axis titles, all of it recessive. Value labels start at the chart's own left edge, so the
 * axis lines up with the heading above it, and the zero line is the one that is drawn darker.
 */
function AxesView({ frame, showGrid, showXAxis, showYAxis, xTitle, yTitle, y2Title, categoryTicks }: AxesProps) {
    const { layout, transposed, width, height } = frame;
    const { plot } = layout;
    return (
        <g data-slot="chart-axes">
            {showGrid &&
                layout.yTicks.map((t) => {
                    const [x1, y1] = pt(frame, plot.x, t.position);
                    const [x2, y2] = pt(frame, plot.x + plot.width, t.position);
                    return (
                        <line
                            key={t.value}
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={t.value === 0 ? CHART_CHROME.axis : CHART_CHROME.grid}
                            strokeWidth={1}
                            shapeRendering="crispEdges"
                        />
                    );
                })}

            {/* Value ticks: down the left edge, or along the bottom when transposed. */}
            {showYAxis &&
                layout.yTicks.map((t) =>
                    transposed ? (
                        <text
                            key={t.value}
                            x={width - t.position}
                            y={height - 5 - (xTitle ? 16 : 0)}
                            textAnchor={
                                t.position > plot.y + plot.height - 8
                                    ? 'start'
                                    : t.position < plot.y + 8
                                      ? 'end'
                                      : 'middle'
                            }
                            className={TICK_CLASS}
                        >
                            {t.label}
                        </text>
                    ) : (
                        <text key={t.value} x={0} y={t.position} dominantBaseline="central" className={TICK_CLASS}>
                            {t.label}
                        </text>
                    ),
                )}

            {showYAxis &&
                !transposed &&
                layout.y2Ticks.map((t) => (
                    <text
                        key={`r-${t.value}`}
                        x={width}
                        y={t.position}
                        textAnchor="end"
                        dominantBaseline="central"
                        className={TICK_CLASS}
                    >
                        {t.label}
                    </text>
                ))}

            {/* Category ticks: under the plot, or down the left side when transposed. */}
            {showXAxis &&
                (transposed ? categoryTicks : layout.xTicks).map((t) =>
                    transposed ? (
                        <text
                            key={t.value}
                            x={0}
                            y={t.position}
                            dominantBaseline="central"
                            className="fill-foreground text-xs"
                        >
                            {t.label}
                        </text>
                    ) : (
                        <text
                            key={t.value}
                            x={t.position}
                            y={plot.y + plot.height + 17}
                            textAnchor={t.anchor ?? 'middle'}
                            className={TICK_CLASS}
                        >
                            {t.label}
                        </text>
                    ),
                )}

            {/* Titles read the way everything else does: across, never up the side. */}
            {xTitle && (
                <text
                    x={transposed ? width - plot.y : plot.x + plot.width}
                    y={height - 3}
                    textAnchor="end"
                    className={TICK_CLASS}
                >
                    {xTitle}
                </text>
            )}
            {yTitle && !transposed && (
                <text x={0} y={10} className={TICK_CLASS}>
                    {yTitle}
                </text>
            )}
            {y2Title && !transposed && (
                <text x={width} y={10} textAnchor="end" className={TICK_CLASS}>
                    {y2Title}
                </text>
            )}
        </g>
    );
}

export const Axes = memo(AxesView);
