import { toNumber } from '../data';
import { formatCompact } from '../format';
import { linearScale, type LinearScale } from '../scale';
import type { ChartRow, Formatter } from '../types';
import { AXIS_TITLE, anchoredTick, axisTicks, labelWidth, toTicks, type Measure, type Tick } from './cartesian';

export interface ScatterGroup {
    /** The value in the `groupBy` column this group collects; `''` when there is no grouping. */
    key: string;
    label: string;
    /** CSS colour, already resolved. */
    color: string;
    /** Default a dot. Give each group its own (`POINT_SHAPES`, in turn) so it is told apart without its colour. */
    shape?: PointShape;
}

/** The point of each group in turn. Colour alone does not tell more than three groups apart for every eye. */
export const POINT_SHAPES = ['dot', 'triangle', 'square', 'diamond', 'cross'] as const;
export type PointShape = (typeof POINT_SHAPES)[number];

export interface ScatterOptions {
    data: ChartRow[];
    /** Column for the horizontal position. */
    x: string;
    /** Column for the vertical position. */
    y: string;
    /** Column whose value sets each bubble's area. Omit for a plain scatter. */
    size?: string;
    /** Column that splits points into coloured groups. */
    groupBy?: string;
    /** The group of a row, instead of reading `groupBy` (to fold rare groups into one). */
    groupOf?: (row: ChartRow) => string;
    /** Groups in draw and slot order. Rows whose group is not listed are left out. */
    groups: ScatterGroup[];
    width: number;
    height: number;
    /** Dot radius of a plain scatter, px. Default 3.5. */
    pointRadius?: number;
    /** Smallest and largest bubble radius, px. Default [4, 22]. */
    sizeRange?: [number, number];
    /** Pinned axis ends. Default: round ticks around the data (an axis need not reach zero). */
    xMinValue?: number;
    xMaxValue?: number;
    minValue?: number;
    maxValue?: number;
    xFormatter?: Formatter;
    valueFormatter?: Formatter;
    xTickCount?: number;
    yTickCount?: number;
    showXAxis?: boolean;
    showYAxis?: boolean;
    xTitle?: string;
    yTitle?: string;
    /** Width of a label, px. Default: an estimate from its length. */
    measure?: Measure;
}

export interface ScatterPoint {
    /** Row in `data`. */
    row: number;
    /** Index into `groups`. */
    group: number;
    x: number;
    y: number;
    r: number;
    xValue: number;
    yValue: number;
    sizeValue: number | null;
}

export interface ScatterSeries extends ScatterGroup {
    /** Every point of the group as one path of circles. */
    path: string;
    /** Points in the group. */
    count: number;
    shape: PointShape;
}

export interface ScatterLayout {
    plot: { x: number; y: number; width: number; height: number };
    xScale: LinearScale;
    yScale: LinearScale;
    xTicks: Tick[];
    yTicks: Tick[];
    y2Ticks: Tick[];
    /** Every plotted point (rows with both values), biggest bubble first. */
    points: ScatterPoint[];
    series: ScatterSeries[];
    /** Circles in the paths: points that land on the same pixel as another of their group draw once. */
    drawn: number;
    xFormatter: Formatter;
    valueFormatter: Formatter;
}

const f = (n: number) => Math.round(n * 100) / 100;

/** One point centred on (x, y), every shape with about the ink of a circle of radius `r`. */
export function pointPath(shape: PointShape, x: number, y: number, r: number): string {
    if (shape === 'square')
        return `M${f(x - r * 0.89)} ${f(y - r * 0.89)}h${f(r * 1.78)}v${f(r * 1.78)}h${f(-r * 1.78)}Z`;
    if (shape === 'diamond') {
        const d = f(r * 1.25);
        return `M${f(x)} ${f(y - r * 1.25)}l${d} ${d}l${-d} ${d}l${-d} ${-d}Z`;
    }
    if (shape === 'triangle') return `M${f(x)} ${f(y - r * 1.35)}l${f(r * 1.35)} ${f(r * 2.3)}h${f(-r * 2.7)}Z`;
    if (shape === 'cross') {
        const a = f(r * 0.45);
        const b = f(r * 0.75);
        return `M${f(x - r * 0.45)} ${f(y - r * 1.2)}h${f(2 * a)}v${b}h${b}v${f(2 * a)}h${-b}v${b}h${f(-2 * a)}v${-b}h${-b}v${f(-2 * a)}h${b}Z`;
    }
    const q = f(r);
    return `M${f(x - r)} ${f(y)}a${q} ${q} 0 1 0 ${f(2 * r)} 0a${q} ${q} 0 1 0 ${f(-2 * r)} 0`;
}

/**
 * A scatter or bubble chart on two linear axes. Each group draws as one `<path>` of
 * circles, not an element a point, so 50,000 points cost one DOM node per colour; a
 * point on a pixel its group already covers adds nothing and is skipped. `points` keeps
 * every one for hover (see `scatterIndex`).
 */
export function computeScatter(options: ScatterOptions): ScatterLayout {
    const { data, x: xKey, y: yKey, size, groupBy, groups, width, height, pointRadius = 3.5 } = options;
    const [rMin, rMax] = options.sizeRange ?? [4, 22];
    const showX = options.showXAxis ?? true;
    const showY = options.showYAxis ?? true;
    const xFormatter: Formatter = options.xFormatter ?? ((v) => formatCompact(v));
    const valueFormatter: Formatter = options.valueFormatter ?? ((v) => formatCompact(v));
    const groupIndex = new Map(groups.map((g, i) => [g.key, i]));

    // 1. Rows with both coordinates, and the extents.
    const raw: { row: number; group: number; xv: number; yv: number; sv: number | null }[] = [];
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let sMax = 0;
    data.forEach((row, i) => {
        const xv = toNumber(row[xKey]);
        const yv = toNumber(row[yKey]);
        const g = groupIndex.get(options.groupOf ? options.groupOf(row) : groupBy ? String(row[groupBy] ?? '') : '');
        if (xv === null || yv === null || g === undefined) return;
        const sv = size ? toNumber(row[size]) : null;
        raw.push({ row: i, group: g, xv, yv, sv });
        if (xv < x0) x0 = xv;
        if (xv > x1) x1 = xv;
        if (yv < y0) y0 = yv;
        if (yv > y1) y1 = yv;
        if (sv !== null && sv > sMax) sMax = sv;
    });

    // 2. Axes and the plot box. Points are inset by the largest radius so none is cut at an edge.
    const xAxis = axisTicks(x0, x1, options.xMinValue, options.xMaxValue, options.xTickCount ?? 5);
    const yAxis = axisTicks(y0, y1, options.minValue, options.maxValue, options.yTickCount ?? 4);
    const xLabels = xAxis.ticks.map((t) => xFormatter(t));
    const yLabels = yAxis.ticks.map((t) => valueFormatter(t));
    const left = showY ? labelWidth(yLabels, options.measure) : 0;
    const top = showY ? 7 + (options.yTitle ? AXIS_TITLE : 0) : 0;
    const bottom = showX ? 22 + (options.xTitle ? AXIS_TITLE : 0) : 0;
    const plot = {
        x: left,
        y: top,
        width: Math.max(0, width - left),
        height: Math.max(0, height - top - bottom),
    };
    // Area, not radius, follows the value: radius goes with its square root.
    const rOf = (sv: number | null) =>
        size ? (sv === null || sv <= 0 || sMax <= 0 ? rMin : Math.max(rMin, rMax * Math.sqrt(sv / sMax))) : pointRadius;
    // Each side gives way by as much as the points beside it need, and no more: an axis stays next to its labels.
    const ends = (domain: [number, number], from: number, to: number, at: (p: (typeof raw)[number]) => number) => {
        const flat = linearScale(domain, [from, to]);
        const sign = Math.sign(to - from) || 1;
        let low = 0;
        let high = 0;
        for (const p of raw) {
            const v = at(p);
            if (v < domain[0] || v > domain[1]) continue;
            const r = rOf(p.sv) + 2;
            low = Math.max(low, r - (flat(v) - from) * sign);
            high = Math.max(high, r - (to - flat(v)) * sign);
        }
        const most = Math.abs(to - from) / 4;
        return linearScale(domain, [from + sign * Math.min(low, most), to - sign * Math.min(high, most)]);
    };
    const xScale = ends(xAxis.domain, plot.x, plot.x + plot.width, (p) => p.xv);
    const yScale = ends(yAxis.domain, plot.y + plot.height, plot.y, (p) => p.yv);

    // A pinned axis can cut the data: rows outside it are neither drawn over the axes nor hoverable.
    const [xd0, xd1] = xAxis.domain;
    const [yd0, yd1] = yAxis.domain;
    const inside = raw.filter((p) => p.xv >= xd0 && p.xv <= xd1 && p.yv >= yd0 && p.yv <= yd1);
    const points: ScatterPoint[] = inside.map((p) => ({
        row: p.row,
        group: p.group,
        x: xScale(p.xv),
        y: yScale(p.yv),
        r: rOf(p.sv),
        xValue: p.xv,
        yValue: p.yv,
        sizeValue: p.sv,
    }));
    // Big bubbles first, so small ones are drawn over them and stay reachable.
    if (size) points.sort((a, b) => b.r - a.r);

    // 3. One path per group, one circle per occupied pixel.
    const paths = groups.map(() => [] as string[]);
    const counts = groups.map(() => 0);
    // A bubble's size is its reading, so bubbles stay round.
    const shapeOf = (g: number): PointShape => (size ? 'dot' : (groups[g]?.shape ?? 'dot'));
    const seen = new Set<number>();
    let drawn = 0;
    for (const p of points) {
        counts[p.group] = (counts[p.group] ?? 0) + 1;
        const key = ((Math.round(p.x) * 8192 + Math.round(p.y)) * 64 + Math.round(p.r)) * 64 + p.group;
        if (seen.has(key)) continue;
        seen.add(key);
        drawn++;
        (paths[p.group] as string[]).push(pointPath(shapeOf(p.group), p.x, p.y, p.r));
    }

    return {
        plot,
        xScale,
        yScale,
        xTicks: showX ? toTicks(xAxis.ticks, xLabels, xScale).map((t) => anchoredTick(t, width, options.measure)) : [],
        yTicks: toTicks(yAxis.ticks, yLabels, yScale),
        y2Ticks: [],
        points,
        series: groups.map((g, i) => ({
            ...g,
            path: (paths[i] as string[]).join(''),
            count: counts[i] ?? 0,
            shape: shapeOf(i),
        })),
        drawn,
        xFormatter,
        valueFormatter,
    };
}

/**
 * Nearest-point lookup for hover over many points: a grid of buckets at least as wide
 * as the biggest bubble plus the hit radius, so a query reads the 3 × 3 cells around
 * the pointer instead of every point.
 */
export function scatterIndex(points: ScatterPoint[], hitRadius = 12) {
    const cell = Math.max(24, points.reduce((m, p) => Math.max(m, p.r), 0) + hitRadius);
    const grid = new Map<number, number[]>();
    const keyOf = (cx: number, cy: number) => cx * 100_003 + cy;
    points.forEach((p, i) => {
        const k = keyOf(Math.floor(p.x / cell), Math.floor(p.y / cell));
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
    });
    return {
        /** Index into `points` of the nearest point within `radius` px (plus its own radius), or -1. */
        nearest(x: number, y: number, radius = hitRadius): number {
            const cx = Math.floor(x / cell);
            const cy = Math.floor(y / cell);
            let best = -1;
            let bestD = Infinity;
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (const i of grid.get(keyOf(cx + dx, cy + dy)) ?? []) {
                        const p = points[i] as ScatterPoint;
                        // Inside a bubble counts as on it; the smallest bubble under the pointer wins.
                        const d = Math.hypot(p.x - x, p.y - y) - p.r;
                        if (
                            d <= radius &&
                            (d < bestD || (d <= 0 && bestD <= 0 && p.r < (points[best]?.r ?? Infinity)))
                        ) {
                            best = i;
                            bestD = d;
                        }
                    }
                }
            }
            return best;
        },
    };
}
