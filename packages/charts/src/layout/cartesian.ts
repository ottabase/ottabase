import { toNumber } from '../data';
import { formatCompact, formatPercent } from '../format';
import { bandLayout, linearScale, niceTicks, pointLayout, type BandLayout, type LinearScale } from '../scale';
import { sampleIndices, spreadIndices } from '../sample';
import { areaPath, linePath, type AreaPoint } from '../shape';
import type { ChartRow, Curve, Formatter, ResolvedSeries, StackMode } from '../types';

/** Design System v1: square-ended bars with 2px gaps between neighbours and stacked segments. */
export const BAR_GAP = 2;

// Without a `measure`, labels are sized by character count: 11px sans is about 6.2px a glyph.
export const CHAR_W = 6.2;
/** Width of a label, px. The React charts pass one that asks the browser; a Worker has nothing to ask. */
export type Measure = (label: string) => number;
const byCount: Measure = (label) => label.length * CHAR_W;
/** Height reserved for an axis title. */
export const AXIS_TITLE = 16;

/** Width of a column of tick labels, with the 8px between them and the plot. */
export function labelWidth(labels: string[], measure: Measure = byCount): number {
    return Math.ceil(Math.max(0, ...labels.map(measure)) + 10);
}

/** The label, cut with an ellipsis to fit `max` px. */
export function cutLabel(label: string, max: number, measure: Measure = byCount): string {
    if (measure(label) <= max) return label;
    let n = label.length - 1;
    while (n > 1 && measure(`${label.slice(0, n)}…`) > max) n--;
    return `${label.slice(0, n).trimEnd()}…`;
}

/** Ticks positioned on a scale. */
export function toTicks(ticks: number[], labels: string[], scale: LinearScale): Tick[] {
    return ticks.map((value, i) => ({ value, position: scale(value), label: labels[i] as string }));
}

/** A tick pushed inside when its centred label would leave [0, width]. */
export function anchoredTick(tick: Tick, width: number, measure: Measure = byCount): Tick {
    const half = measure(tick.label) / 2;
    if (tick.position - half < 0) return { ...tick, anchor: 'start' };
    return tick.position + half > width ? { ...tick, anchor: 'end' } : tick;
}

/**
 * Where each label begins, when rows share them: days written as their month are twelve names, not 365. Null when next
 * to no neighbours share one. Looks at a spread of the rows and then closes in on each change, so a long run of rows is
 * not formatted one by one.
 */
function labelStarts(count: number, labelOf: (i: number) => string): number[] | null {
    const spread = spreadIndices(count, 200);
    const starts = [0];
    for (let i = 1; i < spread.length; i++) {
        let before = spread[i - 1] as number;
        let after = spread[i] as number;
        const label = labelOf(after);
        if (labelOf(before) === label) continue;
        while (after - before > 1) {
            const middle = (before + after) >> 1;
            if (labelOf(middle) === label) after = middle;
            else before = middle;
        }
        starts.push(after);
    }
    return starts.length > 1 && starts.length <= spread.length / 2 ? starts : null;
}

/**
 * The names under a run of rows, as many as fit. A band wide enough for a few letters keeps its name, cut if it must
 * be: a bar without one says nothing. Anywhere else the labels are thinned evenly, a name that several rows share is
 * written once, where it begins, and a long one is cut to a third of the plot.
 */
export function indexTicks(
    count: number,
    labelOf: (i: number) => string,
    x: BandLayout,
    {
        bands,
        plotWidth,
        width,
        measure = byCount,
    }: { bands: boolean; plotWidth: number; width: number; measure?: Measure },
): Tick[] {
    // The widest label decides the spacing; a spread of 200 rows finds it without formatting 50,000.
    // Among more than that, one may be a hair wider than any that was measured: leave it that hair.
    const widest = Math.max(0, ...spreadIndices(count, 200).map((i) => measure(labelOf(i)))) * (count > 200 ? 1.12 : 1);
    const every = bands && x.step >= 44;
    const cap = Math.min(widest, every ? x.step - 10 : Math.max(40, plotWidth / 3));
    const fit = Math.max(1, Math.floor((plotWidth + 20) / (cap + 20)));
    const starts = every ? null : labelStarts(count, labelOf);
    const places = starts?.length ?? count;
    const stride = every ? 1 : Math.max(1, Math.ceil(places / fit));
    const ticks: Tick[] = [];
    let taken = -Infinity;
    for (let at = 0; at < places; at += stride) {
        const i = starts ? (starts[at] as number) : at;
        const tick = anchoredTick(
            { value: i, position: x.centers[i] as number, label: cutLabel(labelOf(i), cap, measure) },
            width,
            measure,
        );
        const w = measure(tick.label);
        const start = tick.position - (tick.anchor === 'start' ? 0 : tick.anchor === 'end' ? w : w / 2);
        if (start < taken) continue;
        taken = start + w + 8;
        ticks.push(tick);
    }
    return ticks;
}

export interface Insets {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

export interface AxisOptions {
    /** Fixed bottom of the axis. Default: 0, or the lowest value when it is negative. */
    minValue?: number;
    /** Fixed top of the axis. Default: the next round tick above the data. */
    maxValue?: number;
    /** Formats this axis' ticks. */
    valueFormatter?: Formatter;
    /** Axis title; space is reserved for it. */
    title?: string;
    /** Extra values the axis must reach (reference lines, targets). */
    include?: number[];
}

export interface CartesianOptions {
    data: ChartRow[];
    /** Column for the x axis (one category per row). */
    index: string;
    series: ResolvedSeries[];
    width: number;
    height: number;
    stack?: StackMode;
    curve?: Curve;
    /** Draw lines across missing values instead of breaking them. */
    connectNulls?: boolean;
    /** Fixed bottom of the left y axis. Default: 0, or the lowest value when it is negative. */
    minValue?: number;
    /** Fixed top of the left y axis. Default: the next round tick above the data. */
    maxValue?: number;
    /** Start the y axis at the data instead of at zero (lines only; bars always start at zero). */
    autoMinValue?: boolean;
    yTickCount?: number;
    /** The left y axis' ticks exactly, for a scale that is not counted in tens: `[0, 6, 12, 18, 24]`. */
    yTicks?: number[];
    showXAxis?: boolean;
    showYAxis?: boolean;
    /** Formats left y ticks. Default: compact numbers, or percents for a percent stack. */
    valueFormatter?: Formatter;
    indexFormatter?: (value: string) => string;
    /** Extra left-axis values the axis must reach (reference lines, targets). */
    include?: number[];
    /** The right y axis, used by series with `axis: 'right'`. */
    rightAxis?: AxisOptions;
    /** Titles; space is reserved under the x axis and over the y axes. */
    xTitle?: string;
    yTitle?: string;
    /** Extra space around the plot, added to what the axes need. */
    inset?: Partial<Insets>;
    /** Share of each band left empty around its bars (0-1). */
    barPadding?: number;
    /** Widest a single bar may grow, px. Default 28. */
    maxBarWidth?: number;
    /** Width of a label, px. Default: an estimate from its length. */
    measure?: Measure;
}

export interface BarRect {
    x: number;
    y: number;
    width: number;
    height: number;
    value: number;
    index: number;
    /** The outermost bar of its row in its direction: the end that is rounded, and where a total goes. */
    end: boolean;
}

export interface SeriesGeometry extends ResolvedSeries {
    /** The value per row as charted (a share of the row total in a percent stack); null is a gap. */
    values: (number | null)[];
    /** Point per row; `y0` is its baseline. Null where the value is missing. */
    points: (AreaPoint | null)[];
    /** SVG `d` for line and area series. */
    line: string;
    /** SVG `d` for the fill of area series. */
    area: string;
    /** SVG `d` across the gaps inside the line, from the reading before to the reading after. Empty without gaps. */
    bridge: string;
    /** Rows with a value and none on either side: a line through them has no length, so draw a dot. */
    lone: number[];
    bars: BarRect[];
    /** The y scale this series is drawn on. */
    scale: LinearScale;
}

export interface Tick {
    value: number;
    /** Pixel position along the axis. */
    position: number;
    label: string;
    /** Set where a centred label would leave the chart: it is pushed inside instead. */
    anchor?: 'start' | 'end';
}

export interface CartesianLayout {
    plot: { x: number; y: number; width: number; height: number };
    /** Centre of each row along x. */
    x: BandLayout;
    y: LinearScale;
    yTicks: Tick[];
    /** The right axis, present when a series uses it. */
    y2?: LinearScale;
    y2Ticks: Tick[];
    /** The x labels that fit, thinned evenly when the plot is too narrow for all of them. */
    xTicks: Tick[];
    series: SeriesGeometry[];
    valueFormatter: Formatter;
    rightValueFormatter: Formatter;
    /** Pixel y of zero on the left axis (the bar baseline), clamped to the plot. */
    baseline: number;
    /**
     * More rows than the plot has pixels for: lines and bars are drawn through a sample
     * that keeps every column's extremes (`sampleIndices`), bars are one pixel column
     * wide, and `points` still holds every row for hover.
     */
    sampled: boolean;
    /** Rows drawn: all of them, or the sample's size. */
    drawn: number;
}

/** Series that stack together: same mark type, same axis. Lines never stack. */
function stackGroup(s: ResolvedSeries): string | null {
    return s.type === 'line' ? null : `${s.type}:${s.axis}`;
}

interface AxisDomain {
    ticks: number[];
    domain: [number, number];
}

/** Round ticks covering [lo, hi], or exactly the pinned bounds when given. */
export function axisTicks(
    lo: number,
    hi: number,
    min: number | undefined,
    max: number | undefined,
    count: number,
    minStep = 0,
): AxisDomain {
    if (!Number.isFinite(lo)) {
        lo = 0;
        hi = 1;
    }
    // Nothing but zeros: there is no scale to show, only the line it sits on.
    if (lo === 0 && hi === 0 && min === undefined && max === undefined) return { ticks: [0], domain: [0, 1] };
    let ticks = niceTicks(min ?? lo, max ?? hi, count, minStep);
    if (min !== undefined || max !== undefined) {
        // A pinned bound is the axis end exactly, not the round tick beyond it.
        const lower = min ?? (ticks[0] as number);
        const upper = max ?? (ticks[ticks.length - 1] as number);
        ticks = ticks.filter((t) => t >= lower && t <= upper);
        if (ticks[0] !== lower) ticks.unshift(lower);
        if (ticks[ticks.length - 1] !== upper) ticks.push(upper);
    }
    return { ticks, domain: [ticks[0] as number, ticks[ticks.length - 1] as number] };
}

/** Ticks the caller chose. The axis runs over all of them, and on to any value they do not cover. */
function pinnedTicks(given: number[], lo: number, hi: number): AxisDomain {
    const ticks = [...given].sort((a, b) => a - b);
    const ends = [ticks[0] as number, ticks[ticks.length - 1] as number, lo, hi].filter(Number.isFinite);
    return { ticks, domain: [Math.min(...ends), Math.max(...ends)] };
}

/**
 * All the geometry of a line, area, bar or combo chart as plain numbers and path
 * strings. No DOM and no React: the `/react` components draw it, and a native
 * renderer could draw the same output.
 */
export function computeCartesian(options: CartesianOptions): CartesianLayout {
    const { data, index, series, width, height, stack = 'none', curve = 'linear' } = options;
    const showX = options.showXAxis ?? true;
    const showY = options.showYAxis ?? true;
    const isPercent = stack === 'percent';
    const valueFormatter: Formatter =
        options.valueFormatter ?? (isPercent ? (v) => formatPercent(v, 0) : (v) => formatCompact(v));
    const right = options.rightAxis ?? {};
    const rightValueFormatter: Formatter = right.valueFormatter ?? ((v) => formatCompact(v));
    const indexFormatter = options.indexFormatter ?? ((v: string) => v);
    const measure = options.measure ?? byCount;
    const hasRight = series.some((s) => s.axis === 'right');

    // 1. Raw values, then stacked [base, top] spans per series and row.
    const raw = series.map((s) => data.map((row) => toNumber(row[s.key])));
    const spans: ([number, number] | null)[][] = series.map((s, si) =>
        (raw[si] as (number | null)[]).map((v) => (v === null ? null : [0, v])),
    );
    const charted: (number | null)[][] = raw.map((r) => [...r]);
    if (stack !== 'none') {
        const groups = new Map<string, number[]>();
        series.forEach((s, si) => {
            const g = stackGroup(s);
            if (g) groups.set(g, [...(groups.get(g) ?? []), si]);
        });
        for (const members of groups.values()) {
            data.forEach((_, ri) => {
                const total = members.reduce((sum, si) => sum + Math.abs(raw[si]?.[ri] ?? 0), 0);
                let pos = 0;
                let neg = 0;
                for (const si of members) {
                    let v = raw[si]?.[ri] ?? null;
                    if (v === null) continue;
                    if (isPercent) v = total === 0 ? 0 : v / total;
                    (charted[si] as (number | null)[])[ri] = v;
                    const base = v >= 0 ? pos : neg;
                    (spans[si] as ([number, number] | null)[])[ri] = [base, base + v];
                    if (v >= 0) pos += v;
                    else neg += v;
                }
            });
        }
    }

    // 2. One domain per axis: every span end, plus zero under bars and areas.
    const extent = (axis: 'left' | 'right', include: number[]): [number, number] => {
        let lo = Infinity;
        let hi = -Infinity;
        let hasFill = false;
        series.forEach((s, si) => {
            if (s.axis !== axis) return;
            if (s.type !== 'line') hasFill = true;
            const stacked = stack !== 'none' && stackGroup(s) !== null;
            for (const span of spans[si] as ([number, number] | null)[]) {
                if (!span) continue;
                for (const v of stacked ? span : [span[1]]) {
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                }
            }
        });
        for (const v of include) {
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
        }
        if (Number.isFinite(lo) && (hasFill || !options.autoMinValue)) {
            // Bars and fills grow from zero, so the axis must reach it from either side.
            lo = Math.min(lo, 0);
            hi = Math.max(hi, 0);
        }
        if (isPercent && axis === 'left') {
            lo = Math.min(lo, 0);
            hi = Math.max(hi, 1);
        }
        return [lo, hi];
    };
    const tickCount = options.yTickCount ?? 4;
    // Whole numbers are counts: no tick between them.
    const stepOf = (axis: 'left' | 'right') =>
        !(isPercent && axis === 'left') &&
        series.every(
            (s, si) => s.axis !== axis || (raw[si] as (number | null)[]).every((v) => v === null || v % 1 === 0),
        )
            ? 1
            : 0;
    const reach = extent('left', options.include ?? []);
    const leftAxis = options.yTicks?.length
        ? pinnedTicks(options.yTicks, options.minValue ?? reach[0], options.maxValue ?? reach[1])
        : axisTicks(...reach, options.minValue, options.maxValue, tickCount, stepOf('left'));
    const rightAxisTicks = hasRight
        ? axisTicks(...extent('right', right.include ?? []), right.minValue, right.maxValue, tickCount, stepOf('right'))
        : null;

    // 3. The plot box: room for the tick labels and titles the axes need.
    const yLabels = leftAxis.ticks.map((t) => valueFormatter(t));
    const y2Labels = rightAxisTicks ? rightAxisTicks.ticks.map((t) => rightValueFormatter(t)) : [];
    const xLabelOf = (i: number) => indexFormatter(String(data[i]?.[index] ?? ''));
    const yAxisW = showY ? labelWidth(yLabels, measure) : 0;
    const y2AxisW = showY && rightAxisTicks ? labelWidth(y2Labels, measure) : 0;
    const hasBars = series.some((s) => s.type === 'bar');
    const inset = options.inset ?? {};
    // Room for half of the 2px stroke and the end dot; the labels under the plot stay inside it by themselves.
    const left = Math.max(yAxisW, hasBars ? 0 : 4) + (inset.left ?? 0);
    const rightW = Math.max(y2AxisW, hasBars ? 0 : 5) + (inset.right ?? 0);
    // Axis titles are written across, over the axis they name.
    const titled = showY && Boolean(options.yTitle || (rightAxisTicks && right.title));
    const top = (showY ? 7 : 0) + (titled ? AXIS_TITLE : 0) + (inset.top ?? 0);
    const bottom = (showX ? 22 + (options.xTitle ? AXIS_TITLE : 0) : 0) + (inset.bottom ?? 0);
    const plot = {
        x: left,
        y: top,
        width: Math.max(0, width - left - rightW),
        height: Math.max(0, height - top - bottom),
    };

    const range: [number, number] = [plot.y + plot.height, plot.y];
    const y = linearScale(leftAxis.domain, range);
    const y2 = rightAxisTicks ? linearScale(rightAxisTicks.domain, range) : undefined;
    const x = hasBars
        ? bandLayout(data.length, plot.x, plot.x + plot.width, options.barPadding ?? 0.35)
        : pointLayout(data.length, plot.x, plot.x + plot.width);

    const yTicks = toTicks(leftAxis.ticks, yLabels, y);
    const y2Ticks = rightAxisTicks && y2 ? toTicks(rightAxisTicks.ticks, y2Labels, y2) : [];
    const xTicks = showX
        ? indexTicks(data.length, xLabelOf, x, { bands: hasBars, plotWidth: plot.width, width, measure })
        : [];

    // Past four rows a pixel column, draw through the rows that keep each column's extremes.
    const drawn = sampleIndices(
        spans.map((col) => col.map((span) => (span ? span[1] : null))),
        data.length,
        plot.width,
    );
    const sampled = drawn.length < data.length;

    // 4. Marks.
    const zeroOf = (scale: LinearScale) => scale(Math.min(Math.max(0, scale.domain[0]), scale.domain[1]));
    const baseline = zeroOf(y);
    const barSeries = series.map((s, si) => (s.type === 'bar' ? si : -1)).filter((si) => si >= 0);
    const grouped = stack === 'none' && barSeries.length > 1;
    const maxBar = options.maxBarWidth ?? 28;
    const groupW = Math.min(x.bandwidth, maxBar * (grouped ? barSeries.length : 1));
    const barW = grouped ? Math.max(1, (groupW - BAR_GAP * (barSeries.length - 1)) / barSeries.length) : groupW;
    // Thinner than a pixel, bars become pixel columns: each covers its row's slot, groups overlap.
    const dense = hasBars && groupW < 1;
    const denseW = Math.max(1, x.step);
    // Per row and sign: has a stacked segment already been placed against the axis?
    const placed = data.map(() => ({ pos: false, neg: false }));

    const geometry: SeriesGeometry[] = series.map((s, si) => {
        const scale = s.axis === 'right' && y2 ? y2 : y;
        const values = charted[si] as (number | null)[];
        const stacked = stack !== 'none' && s.type !== 'line';
        const points: (AreaPoint | null)[] = (spans[si] as ([number, number] | null)[]).map((span, ri) => {
            if (!span) return null;
            return {
                x: x.centers[ri] as number,
                y: scale(span[1]),
                y0: stacked ? scale(span[0]) : zeroOf(scale),
            };
        });

        const bars: BarRect[] = [];
        if (s.type === 'bar') {
            const slot = barSeries.indexOf(si);
            for (const ri of drawn) {
                const p = points[ri];
                const value = values[ri];
                if (!p || value === null || value === undefined) continue;
                const left = dense
                    ? (x.centers[ri] as number) - denseW / 2
                    : (x.centers[ri] as number) - groupW / 2 + (grouped ? slot * (barW + BAR_GAP) : 0);
                let top = Math.min(p.y, p.y0);
                let h = Math.abs(p.y0 - p.y);
                if (stacked && value !== 0) {
                    // Every segment after the first in its direction leaves a gap on its axis side.
                    const sign = value > 0 ? 'pos' : 'neg';
                    const row = placed[ri] as { pos: boolean; neg: boolean };
                    if (row[sign] && h > BAR_GAP) {
                        h -= BAR_GAP;
                        if (value < 0) top += BAR_GAP;
                    }
                    row[sign] = true;
                }
                // A non-zero value never vanishes into a sub-pixel bar.
                if (value !== 0 && h < 1) {
                    if (value > 0) top = p.y0 - 1;
                    h = 1;
                }
                bars.push({ x: left, y: top, width: dense ? denseW : barW, height: h, value, index: ri, end: true });
            }
        }

        const kept = sampled ? drawn.map((ri) => points[ri] as AreaPoint | null) : points;
        const linePoints = options.connectNulls ? kept.filter((p) => p !== null) : kept;
        const lone: number[] = [];
        let bridge = '';
        if (s.type !== 'bar' && !options.connectNulls && !sampled) {
            let before = -1;
            for (let ri = 0; ri < points.length; ri++) {
                const p = points[ri];
                if (!p) continue;
                const from = points[before];
                if (from && ri - before > 1) bridge += linePath([from, p]);
                before = ri;
                if (!points[ri - 1] && !points[ri + 1]) lone.push(ri);
            }
        }
        return {
            ...s,
            values,
            points,
            line: s.type === 'bar' ? '' : linePath(linePoints, curve),
            area: s.type === 'area' ? areaPath(linePoints, curve) : '',
            bridge,
            lone,
            bars,
            scale,
        };
    });

    if (stack !== 'none') {
        // The last segment placed in each direction is the outer one; the rest stay square.
        const outer = new Map<string, BarRect>();
        for (const s of geometry) {
            for (const b of s.bars) {
                if (b.value === 0) continue;
                const id = `${s.axis}${b.index}${b.value > 0 ? '+' : '-'}`;
                const under = outer.get(id);
                if (under) under.end = false;
                outer.set(id, b);
            }
        }
    }

    return {
        plot,
        x,
        y,
        yTicks,
        y2,
        y2Ticks,
        xTicks,
        series: geometry,
        valueFormatter,
        rightValueFormatter,
        baseline,
        sampled,
        drawn: drawn.length,
    };
}
