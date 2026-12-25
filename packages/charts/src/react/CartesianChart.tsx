import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactNode,
} from 'react';
import { resolveSeries } from '../color';
import { toNumber } from '../data';
import { formatCompact, formatPercent } from '../format';
import { computeCartesian, type AxisOptions, type SeriesGeometry, type Tick } from '../layout/cartesian';
import { nearestIndex } from '../scale';
import type { ChartRow, Curve, Formatter, MarkRadius, SeriesInput, SeriesType, StackMode } from '../types';
import { SrTable } from './SrTable';
import { ChartLegend } from './ChartLegend';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartSkeleton } from './ChartSkeleton';
import { ChartTooltip, TooltipContent, type TooltipItem } from './ChartTooltip';
import { Axes } from './cartesian/Axes';
import { END_GAP, placeEnds, type EndLabel } from './cartesian/ends';
import { pt, type Frame } from './cartesian/frame';
import { Dot, Marks, type ValueLabels } from './cartesian/Marks';
import { Bands, OverlayLines, type Annotation, type ReferenceArea, type ReferenceLine } from './cartesian/Overlays';
import { spreadIndices } from '../sample';
import {
    AFTER_DRAW,
    cx,
    fitText,
    MARK_RADII,
    NO_READING,
    rowIndexOf,
    SR_ROWS,
    srCaption,
    textWidth,
    useElementWidth,
    useReveal,
} from './utils';

export type { Annotation, ReferenceArea, ReferenceLine } from './cartesian/Overlays';

export interface ValueClickPayload {
    row: ChartRow;
    index: number;
}

export interface RangeSelectPayload {
    /** First and last selected row index, ascending. */
    start: number;
    end: number;
    rows: ChartRow[];
}

export interface TooltipSeriesValue {
    key: string;
    label: string;
    color: string;
    axis: 'left' | 'right';
    /** The raw value from the row; null when missing. */
    value: number | null;
    formatted: string;
}

export interface TooltipContext {
    row: ChartRow;
    index: number;
    /** The formatted index label. */
    label: string;
    series: TooltipSeriesValue[];
    /** Sum of the stacked series, when stacking. */
    total: number | null;
}

export interface CartesianChartProps {
    data: ChartRow[];
    /** Column for the x axis. */
    index: string;
    /** Columns to chart, in slot order. A combo chart sets `type` per series; `axis: 'right'` uses a second y axis. */
    series: SeriesInput[];
    /** Plot height in px, axes included. Default 240. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    /** `horizontal` runs categories down the left and values along the bottom (bars). Default `vertical`. */
    orientation?: 'vertical' | 'horizontal';
    stack?: StackMode;
    curve?: Curve;
    /** Draw lines across missing values instead of leaving a gap. */
    connectNulls?: boolean;
    /** Formats values in the tooltip and on the left y axis (a percent stack's axis is always percent). */
    valueFormatter?: Formatter;
    /** Formats x labels and the tooltip title. See `dateFormatter()`. */
    indexFormatter?: (value: string) => string;
    /** Shorter names for the axis alone: months under a year of days. Default: `indexFormatter`. */
    indexTickFormatter?: (value: string) => string;
    /** The right y axis, for series with `axis: 'right'`. */
    rightAxis?: AxisOptions;
    /** Axis titles. */
    xTitle?: string;
    yTitle?: string;
    minValue?: number;
    maxValue?: number;
    /** Start the y axis at the data instead of zero. Ignored when bars or areas are present. */
    autoMinValue?: boolean;
    yTickCount?: number;
    /** The left y axis' ticks exactly, for a scale that is not counted in tens: `[0, 6, 12, 18, 24]`. Keep the array stable. */
    yTicks?: number[];
    showXAxis?: boolean;
    showYAxis?: boolean;
    showGrid?: boolean;
    /** Name the series. Default: on when there is more than one. */
    showLegend?: boolean;
    /**
     * Where the names go. Default `auto`: at the end of each line or area where there is room to tell them apart, else
     * as keys over the plot (always for bars). Either way a name turns its series off and on.
     */
    legendPosition?: 'auto' | 'top' | 'bottom';
    showTooltip?: boolean;
    /** Point markers on lines. Default `last`: the latest reading, as in the spec. */
    dots?: 'none' | 'last' | 'all';
    /** Data labels: `true`/`'all'` on every bar and point, `'last'` on the latest only. Stacks label their totals. */
    showValues?: boolean | ValueLabels;
    referenceLines?: ReferenceLine[];
    /** Shaded bands over a run of rows: a weekend, an incident, a campaign. */
    referenceAreas?: ReferenceArea[];
    /** Labelled markers at a row: a deploy, a price change. */
    annotations?: Annotation[];
    onValueClick?: (payload: ValueClickPayload) => void;
    /** The row being read, by pointer, touch or keyboard; null when the reader leaves. Drives a figure beside the chart. */
    onActiveChange?: (payload: ValueClickPayload | null) => void;
    /** Drag (or Shift+arrows) to select a run of rows. Enables the selection UI. */
    onRangeSelect?: (payload: RangeSelectPayload) => void;
    /** Controlled selection, as row indexes. `null` clears it. */
    range?: [number, number] | null;
    /**
     * Replace the tooltip body. `TooltipContent` renders the standard rows. Return null for no box at all, when a figure
     * beside the chart reads the row (`onActiveChange`); the cursor stays.
     */
    renderTooltip?: (ctx: TooltipContext) => ReactNode;
    /** Reveal transition on mount. Default on; collapses under `prefers-reduced-motion`. */
    animate?: boolean;
    /** Draw a skeleton instead of the data. */
    loading?: boolean;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    /** Accessible name. Also titles the screen-reader data table. */
    title?: string;
    emptyText?: ReactNode;
    className?: string;
    /** Share of each band left empty around its bars (0-1). */
    barPadding?: number;
    /** Widest a single bar may grow, px. Default 28. */
    maxBarWidth?: number;
}

interface InternalProps extends CartesianChartProps {
    defaultType: SeriesType;
}

const identity = (v: string) => v;
const NONE: never[] = [];
/** Names go to the line ends from this width up; narrower, the plot needs the room more. */
const ENDS_FROM = 420;
/** From a line's last point to its label. */
const END_OFFSET = 12;

function CartesianChart({
    data,
    index,
    series,
    defaultType,
    height = 240,
    width: fixedWidth,
    orientation = 'vertical',
    stack = 'none',
    curve = 'linear',
    connectNulls = false,
    valueFormatter = formatCompact,
    indexFormatter = identity,
    indexTickFormatter = indexFormatter,
    rightAxis,
    xTitle,
    yTitle,
    minValue,
    maxValue,
    autoMinValue,
    yTickCount,
    yTicks,
    showXAxis = true,
    showYAxis = true,
    showGrid = true,
    showLegend,
    legendPosition = 'auto',
    showTooltip = true,
    dots = 'last',
    showValues = false,
    referenceLines = NONE,
    referenceAreas = NONE,
    annotations = NONE,
    onValueClick,
    onActiveChange,
    onRangeSelect,
    range,
    renderTooltip,
    animate = true,
    loading = false,
    radius = 'sm',
    title,
    emptyText = 'No data',
    className,
    barPadding,
    maxBarWidth,
}: InternalProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
    const [emphasis, setEmphasis] = useState<string | null>(null);
    const [active, setActive] = useState<number | null>(null);
    const [innerRange, setInnerRange] = useState<[number, number] | null>(null);
    const [readout, setReadout] = useState('');
    const drag = useRef<{ start: number; moved: boolean } | null>(null);
    const dragged = useRef(false);
    const id = useId();
    const revealed = useReveal(animate);
    const report = useRef(onActiveChange);
    report.current = onActiveChange;
    useEffect(() => {
        const row = active === null ? undefined : data[active];
        report.current?.(row && active !== null ? { row, index: active } : null);
    }, [active, data]);
    const transposed = orientation === 'horizontal';
    const isPercent = stack === 'percent';
    const selection = range !== undefined ? range : innerRange;
    const values: ValueLabels = showValues === true ? 'all' : showValues === false ? 'none' : showValues;

    // Colours resolve against the full list, so hiding a series never recolours the rest.
    const resolved = useMemo(() => resolveSeries(series, defaultType), [series, defaultType]);
    const visible = useMemo(() => resolved.filter((s) => !hidden.has(s.key)), [resolved, hidden]);
    const hasBars = visible.some((s) => s.type === 'bar');

    const legend = showLegend ?? resolved.length > 1;
    // Once a series is hidden the names stay where they are, whatever the lines that are left do.
    const atEnds = useRef(false);
    const pinned = hidden.size > 0 && atEnds.current;
    const { layout, ends, categoryW } = useMemo(() => {
        if (measured <= 0) return { layout: null, ends: NONE as EndLabel[], categoryW: 0 };
        // Names down the left of a horizontal chart: whole when they fit in two fifths of it, cut when they do not.
        const widest = transposed
            ? Math.max(
                  0,
                  ...spreadIndices(data.length, 200).map((i) =>
                      textWidth(indexTickFormatter(String(data[i]?.[index] ?? ''))),
                  ),
              ) * 1.1
            : 0;
        const categoryW = Math.min(widest, measured * 0.4);
        const shared = {
            data,
            index,
            series: visible,
            stack,
            curve,
            connectNulls,
            // A percent stack's axis shows shares; the caller's formatter is for raw values.
            valueFormatter: isPercent ? (v: number) => formatPercent(v, 0) : valueFormatter,
            indexFormatter: indexTickFormatter,
            rightAxis,
            minValue,
            maxValue,
            autoMinValue,
            yTickCount,
            yTicks,
            include: referenceLines.filter((r) => r.axis !== 'right').map((r) => r.value),
            barPadding,
            maxBarWidth,
            measure: textWidth,
        };
        if (transposed) {
            const valueRoom =
                values === 'none' || isPercent
                    ? 0
                    : 8 +
                      Math.max(
                          0,
                          ...barTotals(data, visible, stack !== 'none').map((v) => textWidth(valueFormatter(v))),
                      );
            const layout = computeCartesian({
                ...shared,
                // The values run along the bottom here, where their figures need the room their count takes.
                yTickCount: yTickCount ?? (measured < 440 ? 2 : undefined),
                width: height,
                height: measured,
                showXAxis: false,
                showYAxis: false,
                // Computed insets map onto the rotated chart: bottom → left (category labels),
                // right → bottom (value ticks), top → right, left → top.
                inset: {
                    left: 4,
                    top: valueRoom,
                    bottom: showXAxis ? categoryW + 14 : 4,
                    right: showYAxis ? 20 + (yTitle ? 16 : 0) : 4,
                },
            });
            return { layout, ends: NONE as EndLabel[], categoryW };
        }
        const upright = { ...shared, width: measured, height, showXAxis, showYAxis, xTitle, yTitle };
        const stacked = stack !== 'none';
        const lines = visible.length > 0 && visible.every((s) => s.type !== 'bar' && s.axis === 'left');
        // The latest value beside the end of its line, with its name when the names are there too.
        const latest = (key: string): string => {
            if (values !== 'last') return '';
            for (let i = data.length - 1; i >= 0; i--) {
                const v = toNumber(data[i]?.[key]);
                if (v !== null) return valueFormatter(v);
            }
            return '';
        };
        const nameOf = (key: string) => resolved.find((s) => s.key === key)?.label ?? key;
        const tryEnds = (named: boolean, strict: boolean) => {
            const textOf = (key: string) => [named ? nameOf(key) : '', latest(key)].filter(Boolean).join(' ');
            const all = named ? resolved : visible;
            // Written at 12px, measured at 11.
            const room = Math.max(0, ...all.map((s) => textWidth(textOf(s.key)))) * 1.1 + END_OFFSET + 2;
            if (strict && room > measured * 0.3) return null;
            const layout = computeCartesian({ ...upright, inset: { right: room } });
            const ends = placeEnds(layout, all, { textOf, stacked, strict });
            return ends && { layout, ends, categoryW: 0 };
        };
        const named =
            legend && legendPosition === 'auto' && lines && resolved.length > 1 && resolved.length <= 6
                ? measured >= ENDS_FROM
                    ? tryEnds(true, !pinned)
                    : null
                : null;
        if (named) return named;
        if (values === 'last' && lines) {
            const plain = tryEnds(false, false);
            if (plain) return plain;
        }
        return { layout: computeCartesian(upright), ends: NONE as EndLabel[], categoryW: 0 };
    }, [
        measured,
        data,
        index,
        visible,
        height,
        transposed,
        stack,
        curve,
        connectNulls,
        isPercent,
        valueFormatter,
        indexTickFormatter,
        rightAxis,
        minValue,
        maxValue,
        autoMinValue,
        yTickCount,
        yTicks,
        showXAxis,
        showYAxis,
        xTitle,
        yTitle,
        referenceLines,
        barPadding,
        maxBarWidth,
        values,
        legend,
        legendPosition,
        resolved,
        pinned,
    ]);
    const namedAtEnds = legend && ends.length === resolved.length && resolved.length > 1 && legendPosition === 'auto';
    useEffect(() => {
        atEnds.current = namedAtEnds;
    }, [namedAtEnds]);

    // Stable across pointer moves, so the memoised axes and marks skip those renders.
    const frame: Frame | null = useMemo(
        () => (layout ? { layout, width: measured, height, transposed } : null),
        [layout, measured, height, transposed],
    );
    // Rows without a single value have nothing to plot either.
    const empty = useMemo(
        () => !data.some((row) => resolved.some((s) => toNumber(row[s.key]) !== null)),
        [data, resolved],
    );
    const formatOf = useCallback(
        (s: SeriesGeometry): Formatter =>
            s.axis === 'right' ? (rightAxis?.valueFormatter ?? formatCompact) : valueFormatter,
        [rightAxis, valueFormatter],
    );

    const categoryTicks: Tick[] = useMemo(() => {
        if (!layout || !transposed) return [];
        const stride = Math.max(1, Math.ceil(12 / (layout.x.step || 12)));
        const ticks: Tick[] = [];
        for (let i = 0; i < layout.x.centers.length; i += stride) {
            const label = fitText(
                indexTickFormatter(String(data[i]?.[index] ?? '')),
                categoryW,
                (t) => textWidth(t) * 1.1,
            );
            ticks.push({ value: i, position: layout.x.centers[i] as number, label });
        }
        return ticks;
    }, [layout, transposed, data, index, indexTickFormatter, categoryW]);

    const resolvedAreas = useMemo(
        () =>
            referenceAreas
                .map((a) => ({
                    ...a,
                    fromIndex: rowIndexOf(data, index, a.from),
                    toIndex: rowIndexOf(data, index, a.to),
                }))
                .filter((a) => a.fromIndex >= 0 && a.toIndex >= 0),
        [referenceAreas, data, index],
    );
    const resolvedAnnotations = useMemo(
        () =>
            annotations
                .map((a) => ({ ...a, rowIndex: rowIndexOf(data, index, a.index) }))
                .filter((a) => a.rowIndex >= 0),
        [annotations, data, index],
    );

    const toggle = (key: string) =>
        setHidden((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else if (next.size < resolved.length - 1) next.add(key); // never hide the last series
            return next;
        });

    const indexAt = (e: PointerEvent<SVGSVGElement>): { i: number; x: number; y: number } | null => {
        if (!layout) return null;
        const box = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - box.left;
        const y = e.clientY - box.top;
        return { i: nearestIndex(layout.x.centers, transposed ? y : x), x, y };
    };

    const commitRange = (a: number, b: number) => {
        const start = Math.min(a, b);
        const end = Math.max(a, b);
        if (range === undefined) setInnerRange([start, end]);
        onRangeSelect?.({ start, end, rows: data.slice(start, end + 1) });
    };

    const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
        const hit = indexAt(e);
        if (!hit) return;
        setActive(hit.i);
        if (drag.current) {
            if (hit.i !== drag.current.start) drag.current.moved = true;
            setInnerRange([drag.current.start, hit.i]);
        }
    };
    const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
        dragged.current = false;
        const hit = indexAt(e);
        if (!hit) return;
        // A tap has no move before it: read where the finger is before the focus it brings picks the last row.
        setActive(hit.i);
        if (!onRangeSelect || e.button !== 0) return;
        drag.current = { start: hit.i, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (range === undefined) setInnerRange(null);
    };
    const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const hit = indexAt(e);
        dragged.current = d.moved;
        if (d.moved && hit) commitRange(d.start, hit.i);
        else if (range === undefined) setInnerRange(null);
    };
    const onClick = () => {
        // The click that ends a drag has already said what it wants.
        if (active === null || dragged.current) return;
        onValueClick?.({ row: data[active] as ChartRow, index: active });
    };

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (!data.length) return;
        const last = data.length - 1;
        const forward = transposed ? 'ArrowDown' : 'ArrowRight';
        const back = transposed ? 'ArrowUp' : 'ArrowLeft';
        // One keypress moves one pixel column: a row at a time through 50,000 would never arrive.
        const step = layout?.sampled ? Math.max(1, Math.round(data.length / (layout.plot.width || 1))) : 1;
        const moves: Record<string, number> = {
            [forward]: Math.min((active ?? -step) + step, last),
            [back]: Math.max((active ?? data.length - 1 + step) - step, 0),
            Home: 0,
            End: last,
        };
        if (e.key in moves) {
            e.preventDefault();
            const next = moves[e.key] as number;
            setActive(next);
            setReadout(speak(next));
            if (e.shiftKey && onRangeSelect) {
                const anchor = selection ? selection[0] : (active ?? next);
                if (range === undefined) setInnerRange([anchor, next]);
            }
        } else if (e.key === 'Escape') {
            setActive(null);
            if (range === undefined) setInnerRange(null);
        } else if (e.key === 'Enter' || e.key === ' ') {
            if (active === null) return;
            e.preventDefault();
            if (selection && onRangeSelect && selection[0] !== selection[1]) commitRange(selection[0], selection[1]);
            else onValueClick?.({ row: data[active] as ChartRow, index: active });
        }
    };

    // Tooltip content for the active row.
    const contextAt = (at: number): TooltipContext | null => {
        const activeRow = data[at];
        return layout && activeRow
            ? {
                  row: activeRow,
                  index: at,
                  label: indexFormatter(String(activeRow[index] ?? '')),
                  series: layout.series.map((s) => {
                      const value = toNumber(activeRow[s.key]);
                      return {
                          key: s.key,
                          label: s.label,
                          color: s.color,
                          axis: s.axis,
                          value,
                          formatted: value === null ? NO_READING : formatOf(s)(value),
                      };
                  }),
                  total:
                      stack !== 'none' && layout.series.length > 1
                          ? layout.series.reduce(
                                (sum, s) => sum + (s.type === 'line' ? 0 : (toNumber(activeRow[s.key]) ?? 0)),
                                0,
                            )
                          : null,
              }
            : null;
    };
    const tooltipCtx = active === null ? null : contextAt(active);
    const ownTooltip = tooltipCtx && renderTooltip ? renderTooltip(tooltipCtx) : undefined;
    const speak = (at: number): string => {
        const ctx = contextAt(at);
        return ctx ? `${ctx.label}: ${ctx.series.map((s) => `${s.label} ${s.formatted}`).join(', ')}` : '';
    };
    // The tooltip rides on the highest mark of the row it reads, so it moves with the reading and not with the hand.
    const anchor = (() => {
        if (!layout || !frame || active === null) return { x: 0, y: 0 };
        const tops = layout.series.map((s) => s.points[active]?.y).filter((y) => y !== undefined);
        const [x, y] = pt(
            frame,
            layout.x.centers[active] ?? 0,
            tops.length ? Math.min(...tops) : layout.plot.y + layout.plot.height / 2,
        );
        // Beside a printed value, not on it.
        return { x: transposed && values !== 'none' ? x + 32 : x, y };
    })();
    // In a percent stack the tooltip shows the raw value and its share of the row.
    const shareOf = (key: string, ri: number): string | null => {
        if (!isPercent || !layout) return null;
        const s = layout.series.find((g) => g.key === key);
        const v = s?.values[ri];
        return s && s.type !== 'line' && v !== null && v !== undefined ? formatPercent(v) : null;
    };

    // The same numbers for screen readers; the SVG itself is aria-hidden. Memoised: hover
    // re-renders the chart, and a long table would be rebuilt on every pointer move.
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
                                    const format =
                                        s.axis === 'right'
                                            ? (rightAxis?.valueFormatter ?? formatCompact)
                                            : valueFormatter;
                                    return <td key={s.key}>{v === null ? NO_READING : format(v)}</td>;
                                })}
                            </tr>
                        );
                    })}
                </tbody>
            </SrTable>
        );
    }, [data, index, resolved, indexFormatter, valueFormatter, rightAxis, title]);

    const drawn = revealed || !animate;
    const reading = showTooltip && active !== null;
    // What the line did after the row you are reading steps back. Bars dim on their own; a sampled chart is left alone.
    const trace = !hasBars && !!layout && !layout.sampled;
    // One reading is one point in the middle: its name goes beside it, not across the plot from it.
    const endsFrom = layout ? (data.length === 1 ? (layout.x.centers[0] ?? 0) : layout.plot.x + layout.plot.width) : 0;
    const cursorAt = active !== null ? (layout?.x.centers[active] ?? 0) : 0;
    const legendNode =
        legend && !namedAtEnds && !empty && !loading ? (
            <ChartLegend
                items={resolved.map((s) => ({
                    key: s.key,
                    label: s.label,
                    color: s.color,
                    shape: s.type === 'line' ? 'line' : 'square',
                }))}
                hidden={hidden}
                onToggle={toggle}
                onHover={setEmphasis}
            />
        ) : null;

    return (
        <div data-slot="chart" className={cx('flex w-full min-w-0 flex-col gap-2', className)}>
            {legendPosition !== 'bottom' && legendNode}
            <ChartRegion
                ref={ref}
                title={title}
                loading={loading}
                inert={empty || loading}
                hint={[
                    `Use the ${transposed ? 'up and down' : 'left and right'} arrow keys to read each ${hasBars ? 'bar' : 'point'}.`,
                    onRangeSelect ? 'Hold Shift to select a range, then press Enter.' : '',
                    onValueClick ? 'Press Enter to open it.' : '',
                ]
                    .filter(Boolean)
                    .join(' ')}
                readout={readout}
                onKeyDown={onKeyDown}
                onFocus={() => setActive((a) => a ?? data.length - 1)}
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
                ) : frame && layout ? (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className={cx(
                            'block select-none overflow-visible',
                            onValueClick && active !== null && 'cursor-pointer',
                            onRangeSelect && 'cursor-crosshair',
                        )}
                        style={{ touchAction: transposed ? 'pan-x' : 'pan-y' }}
                        onPointerMove={onPointerMove}
                        onPointerDown={onPointerDown}
                        onPointerUp={onPointerUp}
                        onPointerLeave={(e) => {
                            // Lifting a finger leaves too, but the reading is what it came for: it stays until the next tap.
                            if (!drag.current && e.pointerType !== 'touch') {
                                setActive(null);
                            }
                        }}
                        onClick={onClick}
                    >
                        <Bands
                            frame={frame}
                            referenceAreas={resolvedAreas}
                            selection={selection}
                            active={active}
                            hasBars={hasBars}
                            showCursor={showTooltip}
                        />
                        <Axes
                            frame={frame}
                            showGrid={showGrid}
                            showXAxis={showXAxis}
                            showYAxis={showYAxis}
                            xTitle={transposed ? yTitle : xTitle}
                            yTitle={transposed ? undefined : yTitle}
                            y2Title={rightAxis?.title}
                            categoryTicks={categoryTicks}
                        />
                        {trace && (
                            <mask
                                id={`${id}-trace`}
                                maskUnits="userSpaceOnUse"
                                x={0}
                                y={0}
                                width={measured}
                                height={height}
                            >
                                <rect width={measured} height={height} fill="#fff" />
                                <rect
                                    width={transposed ? measured : measured * 2}
                                    height={transposed ? height * 2 : height}
                                    fill="#000"
                                    fillOpacity={reading ? 0.62 : 0}
                                    className="transition-[transform,fill-opacity] duration-fast ease-theme"
                                    style={{
                                        transform: transposed
                                            ? `translateY(${cursorAt}px)`
                                            : `translateX(${reading ? cursorAt : measured}px)`,
                                    }}
                                />
                            </mask>
                        )}
                        <g mask={trace ? `url(#${id}-trace)` : undefined}>
                            <Marks
                                frame={frame}
                                id={id}
                                // Only bars change with the row being read; without them, hover skips this render.
                                active={hasBars && showTooltip ? active : null}
                                emphasis={emphasis}
                                stacked={stack !== 'none'}
                                percent={isPercent}
                                dots={dots}
                                showValues={ends.length && values === 'last' ? 'none' : values}
                                formatOf={formatOf}
                                revealed={revealed}
                                animate={animate}
                                radius={MARK_RADII[radius]}
                            />
                        </g>
                        {ends.length > 0 && (
                            <g
                                data-slot="chart-ends"
                                style={
                                    animate
                                        ? {
                                              opacity: drawn ? 1 : 0,
                                              transition: `opacity var(--duration-slow, 360ms) ease ${AFTER_DRAW}`,
                                          }
                                        : undefined
                                }
                            >
                                {ends.map((end) => {
                                    const from = endsFrom;
                                    const quiet = end.y === null || (emphasis !== null && emphasis !== end.key);
                                    return (
                                        <g key={end.key} className="transition-opacity duration-fast ease-theme">
                                            {end.y !== null && Math.abs(end.labelY - end.y) > 3 && (
                                                <path
                                                    data-slot="chart-leader"
                                                    d={`M${from + 5} ${end.y}L${from + END_OFFSET - 3} ${end.labelY}`}
                                                    fill="none"
                                                    style={{ stroke: end.color }}
                                                    strokeWidth={1}
                                                />
                                            )}
                                            <text
                                                x={from + END_OFFSET}
                                                y={end.labelY}
                                                dominantBaseline="central"
                                                textDecoration={end.y === null ? 'line-through' : undefined}
                                                className={cx(
                                                    'text-xs font-medium tabular-nums transition-[fill] duration-fast ease-theme',
                                                    quiet ? 'fill-faint-foreground' : 'fill-foreground',
                                                )}
                                            >
                                                {end.text}
                                            </text>
                                        </g>
                                    );
                                })}
                            </g>
                        )}
                        <OverlayLines
                            frame={frame}
                            referenceLines={referenceLines}
                            referenceAreas={resolvedAreas}
                            annotations={resolvedAnnotations}
                            active={active}
                            hasBars={hasBars}
                            showCursor={showTooltip}
                        />
                        {/* A bead on each line, sliding along it to the row being read. */}
                        {showTooltip &&
                            active !== null &&
                            layout.series
                                .filter((s) => s.type !== 'bar')
                                .map((s) => {
                                    const p = s.points[active];
                                    if (!p) return null;
                                    const [x, y] = pt(frame, p.x, p.y);
                                    return (
                                        <g
                                            key={`active-${s.key}`}
                                            className="transition-transform duration-fast ease-theme"
                                            style={{ transform: `translate(${x}px, ${y}px)` }}
                                        >
                                            <Dot x={0} y={0} size={4.5} color={s.color} />
                                        </g>
                                    );
                                })}
                    </svg>
                ) : null}

                {/* The names at the line ends are drawn in the SVG, so an exported file has them; these are their buttons. */}
                {namedAtEnds && layout && !empty && !loading && (
                    <ul data-slot="chart-end-keys" onPointerLeave={() => setEmphasis(null)}>
                        {ends.map((end) => (
                            <li
                                key={end.key}
                                className={cx('absolute', data.length === 1 ? 'w-28' : 'right-0')}
                                style={{
                                    left: endsFrom + END_OFFSET - 4,
                                    top: end.labelY - END_GAP / 2,
                                    height: END_GAP,
                                }}
                                onPointerEnter={() => setEmphasis(end.y === null ? null : end.key)}
                            >
                                <button
                                    type="button"
                                    aria-pressed={end.y !== null}
                                    aria-label={resolved.find((s) => s.key === end.key)?.label}
                                    onClick={() => {
                                        setEmphasis(null);
                                        toggle(end.key);
                                    }}
                                    // The chart's own keys and focus are for its rows, not for these.
                                    onKeyDown={(e) => e.stopPropagation()}
                                    onFocus={(e) => {
                                        e.stopPropagation();
                                        setEmphasis(end.y === null ? null : end.key);
                                    }}
                                    onBlur={() => setEmphasis(null)}
                                    className="block h-full w-full rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                                />
                            </li>
                        ))}
                    </ul>
                )}

                {showTooltip && tooltipCtx && ownTooltip !== null && (
                    <ChartTooltip anchor={anchor} bounds={{ width: measured, height }}>
                        {renderTooltip ? (
                            ownTooltip
                        ) : (
                            <TooltipContent
                                title={tooltipCtx.label}
                                items={tooltipCtx.series.map((s): TooltipItem => {
                                    const share = shareOf(s.key, tooltipCtx.index);
                                    return {
                                        key: s.key,
                                        label: s.label,
                                        color: s.color,
                                        shape:
                                            layout?.series.find((g) => g.key === s.key)?.type === 'bar'
                                                ? 'square'
                                                : 'line',
                                        muted: s.value === null,
                                        value: s.formatted,
                                        note: share,
                                    };
                                })}
                                footer={
                                    tooltipCtx.total !== null
                                        ? { key: 'total', label: 'Total', value: valueFormatter(tooltipCtx.total) }
                                        : undefined
                                }
                            />
                        )}
                    </ChartTooltip>
                )}
            </ChartRegion>
            {legendPosition === 'bottom' && legendNode}

            {table}
        </div>
    );
}

/** What the value labels of a horizontal chart say, to leave room for the widest: each bar, or each stack's total. */
function barTotals(data: ChartRow[], series: { key: string }[], stacked: boolean): number[] {
    return spreadIndices(data.length, 200).flatMap((i) => {
        const values = series.map((s) => toNumber(data[i]?.[s.key]) ?? 0);
        return stacked ? [values.reduce((sum, v) => sum + v, 0)] : values;
    });
}

/** Trends over time. A 2px line that draws itself once; the latest reading gets a dot. */
export function LineChart(props: CartesianChartProps) {
    return <CartesianChart {...props} defaultType="line" />;
}

/** Trends with volume: a line over a wash that thins towards zero. `stack` sums series; `percent` shows shares. */
export function AreaChart(props: CartesianChartProps) {
    return (
        <CartesianChart dots={props.stack && props.stack !== 'none' ? 'none' : 'last'} {...props} defaultType="area" />
    );
}

/** Compare categories or periods. Bars stand square on zero; grouped by default, `stack` to sum, `orientation="horizontal"` for long labels. */
export function BarChart(props: CartesianChartProps) {
    return <CartesianChart {...props} defaultType="bar" />;
}

/** Bars and lines on one or two axes: set `type` (default `bar`) and `axis` on each series. */
export function ComboChart(props: CartesianChartProps) {
    return <CartesianChart {...props} defaultType="bar" />;
}
