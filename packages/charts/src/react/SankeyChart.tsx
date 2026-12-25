import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { resolveColor } from '../color';
import { formatCompact } from '../format';
import { computeSankey, type SankeyLink, type SankeyNode } from '../layout/sankey';
import type { ChartColor, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartEmpty, ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import {
    cx,
    DRAW,
    DRAW_EASE,
    fitText,
    MARK_RADII,
    stepIndex,
    textWidth,
    useElementWidth,
    useReveal,
    VALUE_LABEL_CLASS,
} from './utils';

export interface SankeyChartProps {
    data: {
        /** Unlisted colours take the slot of the node's position (1-8). */
        nodes: { name: string; color?: ChartColor }[];
        /** `source` and `target` are node names. */
        links: { source: string; target: string; value: number }[];
    };
    /** Default 300. */
    height?: number;
    /** Fixed width in px. Default: fill the container. */
    width?: number;
    /** Node bar width, px. Default 6. */
    nodeWidth?: number;
    /** Vertical gap between nodes in a column, px. Default 16. */
    nodePadding?: number;
    valueFormatter?: Formatter;
    /** Print each node's value after its name. Default on. */
    showValues?: boolean;
    animate?: boolean;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    title?: string;
    emptyText?: ReactNode;
    className?: string;
}

type Focus = { kind: 'node'; node: SankeyNode } | { kind: 'link'; link: SankeyLink };

/** Flow between stages: where traffic comes from, where budget goes, how users move between plans. */
export function SankeyChart({
    data,
    height = 300,
    width: fixedWidth,
    nodeWidth = 6,
    nodePadding = 16,
    valueFormatter = formatCompact,
    showValues = true,
    animate = true,
    radius = 'sm',
    title,
    emptyText = 'No data',
    className,
}: SankeyChartProps) {
    const [ref, measured] = useElementWidth<HTMLDivElement>(fixedWidth);
    const [focus, setFocus] = useState<Focus | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);
    const id = useId();
    const layout = useMemo(
        () =>
            computeSankey({
                nodes: data.nodes.map((n, i) => ({ name: n.name, color: resolveColor(n.color, i + 1) })),
                links: data.links,
                width: measured,
                height,
                nodeWidth,
                nodePadding,
            }),
        [data, measured, height, nodeWidth, nodePadding],
    );
    const empty = layout.links.length === 0;
    // Room for a name: from its node to the middle of the way to the next column.
    const labelRoom = measured / Math.max(1, layout.columns - 1) - nodeWidth - 24;
    // Two names share the space between two columns; with too little of it, the figures wait in the tooltip.
    const figures = showValues && labelRoom >= 150;

    // A focused node lights its own bands; a focused link lights itself and its two ends.
    const linkLit = (l: SankeyLink) =>
        !focus ||
        (focus.kind === 'link'
            ? focus.link.index === l.index
            : l.source.index === focus.node.index || l.target.index === focus.node.index);
    const nodeLit = (n: SankeyNode) =>
        !focus ||
        (focus.kind === 'node'
            ? focus.node.index === n.index ||
              layout.links.some(
                  (l) =>
                      (l.source.index === focus.node.index && l.target.index === n.index) ||
                      (l.target.index === focus.node.index && l.source.index === n.index),
              )
            : focus.link.source.index === n.index || focus.link.target.index === n.index);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const at = focus?.kind === 'node' ? layout.nodes.findIndex((n) => n.index === focus.node.index) : null;
        const next = stepIndex(e, at, layout.nodes.length);
        const node = next === null ? undefined : layout.nodes[next];
        if (node) {
            setPointer({ x: node.x + node.width, y: node.y + node.height / 2 });
            setFocus({ kind: 'node', node });
            setReadout(
                [
                    node.name,
                    node.valueIn > 0 ? `in ${valueFormatter(node.valueIn)}` : '',
                    node.valueOut > 0 ? `out ${valueFormatter(node.valueOut)}` : '',
                ]
                    .filter(Boolean)
                    .join(', '),
            );
        } else if (e.key === 'Escape') setFocus(null);
    };

    return (
        <div data-slot="sankey" className={cx('w-full min-w-0', className)}>
            <ChartRegion
                ref={ref}
                title={title}
                inert={empty}
                hint="Use the arrow keys to walk the stages."
                readout={readout}
                className="w-full"
                style={{ height }}
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setFocus(null);
                    setPointer(null);
                    setReadout('');
                }}
                onPointerMove={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    setPointer({ x: e.clientX - box.left, y: e.clientY - box.top });
                }}
                onPointerLeave={() => {
                    setFocus(null);
                    setPointer(null);
                }}
            >
                {empty && <ChartEmpty>{emptyText}</ChartEmpty>}
                {!empty && measured > 0 && (
                    <svg width={measured} height={height} aria-hidden="true" className="block overflow-visible">
                        {animate && (
                            <clipPath id={`${id}-clip`}>
                                <rect
                                    x={-4}
                                    y={-4}
                                    width={measured + 8}
                                    height={height + 8}
                                    style={{
                                        transformOrigin: '-4px 0px',
                                        transform: revealed ? 'scaleX(1)' : 'scaleX(0)',
                                        transition: `transform ${DRAW} ${DRAW_EASE}`,
                                    }}
                                />
                            </clipPath>
                        )}
                        <g clipPath={animate ? `url(#${id}-clip)` : undefined}>
                            {layout.links.map((l) => (
                                <path
                                    key={l.index}
                                    d={l.path}
                                    fill="none"
                                    style={{ stroke: l.source.color }}
                                    strokeWidth={Math.max(1, l.width)}
                                    strokeOpacity={focus ? (linkLit(l) ? 0.5 : 0.07) : 0.22}
                                    className="transition-[stroke-opacity] duration-fast ease-theme"
                                    onPointerEnter={() => setFocus({ kind: 'link', link: l })}
                                    onPointerLeave={() => setFocus(null)}
                                />
                            ))}
                            {layout.nodes.map((n) => {
                                // Labels point into the chart: right of the node, or left in the second half.
                                const right = n.x + n.width / 2 < measured / 2;
                                const value = figures ? valueFormatter(n.value) : '';
                                return (
                                    <g
                                        key={n.index}
                                        opacity={nodeLit(n) ? 1 : 0.35}
                                        className="transition-opacity duration-fast ease-theme"
                                        onPointerEnter={() => setFocus({ kind: 'node', node: n })}
                                        onPointerLeave={() => setFocus(null)}
                                    >
                                        {/* The bar is 6px; its hit area is not. */}
                                        <rect
                                            x={n.x - 8}
                                            y={n.y - 4}
                                            width={n.width + 16}
                                            height={Math.max(1, n.height) + 8}
                                            fill="transparent"
                                        />
                                        <rect
                                            data-slot="sankey-node"
                                            x={n.x}
                                            y={n.y}
                                            width={n.width}
                                            height={Math.max(1, n.height)}
                                            rx={MARK_RADII[radius]}
                                            style={{ fill: n.color }}
                                        />
                                        <text
                                            x={right ? n.x + n.width + 8 : n.x - 8}
                                            y={n.y + n.height / 2}
                                            textAnchor={right ? 'start' : 'end'}
                                            dominantBaseline="central"
                                            className="pointer-events-none fill-foreground text-xs"
                                        >
                                            {fitText(n.name, labelRoom - textWidth(value), (t) => textWidth(t) * 1.1)}
                                            {figures && (
                                                <tspan dx={6} className={VALUE_LABEL_CLASS}>
                                                    {value}
                                                </tspan>
                                            )}
                                        </text>
                                    </g>
                                );
                            })}
                        </g>
                    </svg>
                )}
                {focus && pointer && (
                    <ChartTooltip anchor={pointer} bounds={{ width: measured, height }}>
                        {focus.kind === 'link' ? (
                            <TooltipContent
                                title={`${focus.link.source.name} to ${focus.link.target.name}`}
                                items={[
                                    {
                                        key: 'value',
                                        label: 'Flow',
                                        color: focus.link.source.color,
                                        value: valueFormatter(focus.link.value),
                                    },
                                ]}
                            />
                        ) : (
                            <TooltipContent
                                title={focus.node.name}
                                items={[
                                    ...(focus.node.valueIn > 0
                                        ? [{ key: 'in', label: 'In', value: valueFormatter(focus.node.valueIn) }]
                                        : []),
                                    ...(focus.node.valueOut > 0
                                        ? [{ key: 'out', label: 'Out', value: valueFormatter(focus.node.valueOut) }]
                                        : []),
                                ]}
                            />
                        )}
                    </ChartTooltip>
                )}
            </ChartRegion>

            <SrTable caption={title}>
                <thead>
                    <tr>
                        <th scope="col">From</th>
                        <th scope="col">To</th>
                        <th scope="col">Value</th>
                    </tr>
                </thead>
                <tbody>
                    {layout.links.map((l) => (
                        <tr key={l.index}>
                            <td>{l.source.name}</td>
                            <td>{l.target.name}</td>
                            <td>{valueFormatter(l.value)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
