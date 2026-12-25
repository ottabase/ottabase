import { useMemo, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { CHART_SLOTS, resolveColor } from '../color';
import { toNumber } from '../data';
import { formatCompact, formatNumber, formatPercent } from '../format';
import { computeTreemap, type TreemapTile } from '../layout/treemap';
import type { ChartColor, ChartRow, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartLegend } from './ChartLegend';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartSkeleton } from './ChartSkeleton';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { cx, fitText, MARK_RADII, stepIndex, useElementWidth, useReveal } from './utils';

export interface TreemapChartProps {
    data: ChartRow[];
    /** Column naming each tile. Default `name`. */
    index?: string;
    /** Column with the tile's value. Default `value`. */
    category?: string;
    /** Column grouping tiles into blocks (a tenant, a folder); each group takes a slot. */
    groupBy?: string;
    /** Group colours by name or by position (first-seen order). Unlisted groups take the next slot. */
    colors?: Record<string, ChartColor> | ChartColor[];
    /** The colour of a flat treemap. Default slot 1. */
    color?: ChartColor;
    /** Default 280. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    valueFormatter?: Formatter;
    /** Tiles drawn; the smallest items of each group fold into "Other". Default 150. */
    maxTiles?: number;
    /** Groups drawn; the smallest fold into "Other". Default 8. */
    maxGroups?: number;
    /** Default: only when a group is too small to carry its own name. */
    showLegend?: boolean;
    onTileClick?: (tile: TreemapTile) => void;
    /** Corner radius of the tiles: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    animate?: boolean;
    loading?: boolean;
    title?: string;
    /** What the value is, in the tooltip and the data table. Default: the value column's name. */
    valueLabel?: string;
    emptyText?: ReactNode;
    className?: string;
}

/** A tile is a wash of its colour, so the same ink reads on every one of them, in the light and in the dark. */
const WASH = 0.17;
const WASH_FOLDED = 0.08;
const WASH_ON = 0.36;

/** Part of a whole when the parts are many: storage by tenant and bucket, spend by team and service. */
export function TreemapChart({
    data,
    index = 'name',
    category = 'value',
    groupBy,
    colors,
    color,
    height = 280,
    width: fixedWidth,
    valueFormatter = formatCompact,
    maxTiles,
    maxGroups,
    showLegend,
    onTileClick,
    radius = 'sm',
    animate = true,
    loading = false,
    title,
    valueLabel,
    emptyText = 'No data',
    className,
}: TreemapChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [active, setActive] = useState<number | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);

    const items = useMemo(
        () =>
            data.map((row) => ({
                name: String(row[index] ?? ''),
                value: toNumber(row[category]) ?? 0,
                group: groupBy ? String(row[groupBy] ?? '') : undefined,
            })),
        [data, index, category, groupBy],
    );
    // A group's slot follows its first appearance, so filtering the data never recolours the rest.
    const slotOf = useMemo(() => {
        const slots = new Map<string, number>();
        for (const item of items)
            if (item.group !== undefined && !slots.has(item.group)) slots.set(item.group, slots.size);
        return slots;
    }, [items]);
    const layout = useMemo(() => {
        if (measured <= 0) return null;
        return computeTreemap({
            items,
            width: measured,
            height,
            maxTiles,
            maxGroups,
            colorOf: (group) => {
                if (group === null) return resolveColor(color, 1);
                const slot = slotOf.get(group);
                // The folded "Other" group, or a group past the slots, is the neutral slot.
                if (slot === undefined) return resolveColor(undefined, CHART_SLOTS);
                const explicit = Array.isArray(colors) ? colors[slot] : colors?.[group];
                return resolveColor(explicit, Math.min(slot + 1, CHART_SLOTS));
            },
        });
    }, [items, measured, height, maxTiles, maxGroups, color, colors, slotOf]);

    const empty = !layout ? data.length === 0 : layout.total === 0;
    const focus = layout && active !== null ? layout.tiles[active] : undefined;
    const legend = showLegend ?? layout?.groups.some((g) => !g.header) ?? false;
    const rx = MARK_RADII[radius];

    const body = useMemo(() => {
        if (!layout) return null;
        return (
            <>
                {layout.groups.map((g) => (
                    <g key={`g-${g.name}`} data-slot="treemap-group">
                        {/* A group is the line over it, in its colour, and its name under the line. */}
                        <rect x={g.x} y={g.y} width={g.width} height={2} rx={1} style={{ fill: g.color }} />
                        {g.header && (
                            <text
                                x={g.x}
                                y={g.y + 15}
                                className="pointer-events-none fill-foreground text-[11px] font-medium"
                            >
                                {fitText(g.name, g.width - 44)}
                                <tspan dx={6} className="fill-muted-foreground font-normal tabular-nums">
                                    {valueFormatter(g.value)}
                                </tspan>
                            </text>
                        )}
                    </g>
                ))}
                {layout.tiles.map((t) => {
                    const name = t.width >= 36 && t.height >= 22 ? fitText(t.name, t.width - 14) : '';
                    // A folded tile is a sum of many: lighter, so it never reads as one big item.
                    const wash = t.folded ? WASH_FOLDED : WASH;
                    return (
                        <g
                            key={t.index}
                            data-slot="treemap-tile"
                            className="group/tile"
                            onPointerEnter={() => setActive(t.index)}
                        >
                            <rect
                                x={t.x}
                                y={t.y}
                                width={t.width}
                                height={t.height}
                                rx={Math.min(rx, t.width / 2, t.height / 2)}
                                style={{ fill: t.color, '--on': WASH_ON } as CSSProperties}
                                fillOpacity={wash}
                                className="transition-[fill-opacity] duration-fast ease-theme group-hover/tile:[fill-opacity:var(--on)]"
                            />
                            {name && (
                                <text
                                    x={t.x + 7}
                                    y={t.y + 16}
                                    className="pointer-events-none fill-foreground text-[11px] font-medium"
                                >
                                    {name}
                                </text>
                            )}
                            {name && t.height >= 38 && (
                                <text
                                    x={t.x + 7}
                                    y={t.y + 31}
                                    className="pointer-events-none fill-muted-foreground text-[11px] tabular-nums"
                                >
                                    {valueFormatter(t.value)}
                                </text>
                            )}
                        </g>
                    );
                })}
            </>
        );
    }, [layout, rx, valueFormatter]);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, layout?.tiles.length ?? 0);
        if (next !== null) {
            const t = layout?.tiles[next];
            setPointer(null);
            setActive(next);
            if (t) {
                setReadout(
                    `${t.name}${t.group ? `, ${t.group}` : ''}: ${valueFormatter(t.value)}, ${formatPercent(t.share)} of the total`,
                );
            }
        } else if (e.key === 'Escape') setActive(null);
        else if ((e.key === 'Enter' || e.key === ' ') && focus && onTileClick) {
            e.preventDefault();
            onTileClick(focus);
        }
    };

    return (
        <div data-slot="chart" className={cx('flex w-full min-w-0 flex-col gap-3', className)}>
            <ChartRegion
                ref={ref}
                title={title}
                loading={loading}
                inert={empty || loading}
                hint={`Use the arrow keys to go from tile to tile.${onTileClick ? ' Press Enter to open one.' : ''}`}
                readout={readout}
                onKeyDown={onKeyDown}
                onFocus={() => setActive((a) => a ?? 0)}
                onBlur={() => {
                    setActive(null);
                    setPointer(null);
                    setReadout('');
                }}
                className="w-full"
                style={{ height }}
            >
                {loading ? (
                    <ChartSkeleton />
                ) : empty ? (
                    <ChartEmpty>{emptyText}</ChartEmpty>
                ) : layout ? (
                    <svg
                        width={measured}
                        height={height}
                        aria-hidden="true"
                        className={cx('block select-none', onTileClick && 'cursor-pointer')}
                        style={{
                            opacity: revealed || !animate ? 1 : 0,
                            transition: animate
                                ? 'opacity calc(var(--duration-slow, 360ms) * 1.6) var(--ease, ease-out)'
                                : undefined,
                        }}
                        onPointerMove={(e) => {
                            const box = e.currentTarget.getBoundingClientRect();
                            setPointer({ x: e.clientX - box.left, y: e.clientY - box.top });
                        }}
                        onPointerLeave={() => {
                            setActive(null);
                            setPointer(null);
                        }}
                        onClick={() => focus && onTileClick?.(focus)}
                    >
                        {body}
                        {focus && (
                            <rect
                                x={focus.x + 0.5}
                                y={focus.y + 0.5}
                                width={Math.max(0, focus.width - 1)}
                                height={Math.max(0, focus.height - 1)}
                                rx={rx}
                                fill="none"
                                strokeWidth={1.5}
                                className="pointer-events-none stroke-foreground"
                            />
                        )}
                    </svg>
                ) : null}

                {focus && layout && (
                    <ChartTooltip
                        anchor={pointer ?? { x: focus.x + focus.width / 2, y: focus.y + focus.height / 2 }}
                        bounds={{ width: measured, height }}
                    >
                        <TooltipContent
                            title={focus.folded ? `${focus.name}, ${formatNumber(focus.folded)} items` : focus.name}
                            items={[
                                ...(focus.group !== null
                                    ? [
                                          {
                                              key: 'group',
                                              label: focus.group,
                                              color: focus.color,
                                              shape: 'square' as const,
                                              value: formatPercent(focus.groupShare),
                                          },
                                      ]
                                    : []),
                                {
                                    key: 'value',
                                    label: valueLabel ?? category,
                                    value: valueFormatter(focus.value),
                                },
                            ]}
                            footer={{ key: 'share', label: 'Of total', value: formatPercent(focus.share) }}
                        />
                    </ChartTooltip>
                )}
            </ChartRegion>
            {legend && layout && layout.groups.length > 0 && !loading && (
                <ChartLegend
                    items={layout.groups.map((g) => ({
                        key: g.name,
                        label: g.name,
                        color: g.color,
                        value: valueFormatter(g.value),
                    }))}
                    onHover={(key) => {
                        const first = key === null ? -1 : (layout.tiles.find((t) => t.group === key)?.index ?? -1);
                        setActive(first >= 0 ? first : null);
                        setPointer(null);
                    }}
                />
            )}

            <SrTable caption={title}>
                <thead>
                    <tr>
                        {groupBy && <th scope="col">{groupBy}</th>}
                        <th scope="col">{index}</th>
                        <th scope="col">{valueLabel ?? category}</th>
                        <th scope="col">Share</th>
                    </tr>
                </thead>
                <tbody>
                    {layout?.tiles.map((t) => (
                        <tr key={t.index}>
                            {groupBy && <td>{t.group}</td>}
                            <th scope="row">{t.folded ? `${t.name} (${t.folded} items)` : t.name}</th>
                            <td>{valueFormatter(t.value)}</td>
                            <td>{formatPercent(t.share)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
