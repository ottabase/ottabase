import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { CHART_SLOTS, resolveColor } from '../color';
import { groupOther } from '../data';
import { formatCompact, formatPercent } from '../format';
import type { ChartColor, Formatter, MarkRadius } from '../types';
import { SrTable } from './SrTable';
import { ChartLegend } from './ChartLegend';
import { ChartRegion } from './ChartRegion';
import { ChartTooltip, TooltipContent } from './ChartTooltip';
import { cx, DRAW, DRAW_EASE, MARK_RADII, stepIndex, useReveal } from './utils';

export interface CategoryBarItem {
    name: string;
    value: number;
    color?: ChartColor;
}

export interface CategoryBarProps {
    data: CategoryBarItem[];
    /** The bar's full length. Default: the sum of the items; larger leaves the rest empty (free space). */
    total?: number;
    valueFormatter?: Formatter;
    /** Bar height, px. Default 10. */
    height?: number;
    /** A tick at this value, e.g. a quota, with its label over the bar. */
    marker?: { value: number; label?: string };
    showLegend?: boolean;
    /** Each segment's share after its name in the legend, instead of its value. Default on. */
    showPercent?: boolean;
    animate?: boolean;
    /** Corner radius of the marks: `none` 0, `sm` 2px, `md` 4px, `lg` 8px. Default `sm`. */
    radius?: MarkRadius;
    title?: string;
    className?: string;
}

/** One bar split by category: storage by type, traffic by source, a budget by line. */
export function CategoryBar({
    data,
    total,
    valueFormatter = formatCompact,
    height = 10,
    marker,
    showLegend = true,
    showPercent = true,
    animate = true,
    radius = 'sm',
    title,
    className,
}: CategoryBarProps) {
    const [active, setActive] = useState<number | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
    const [bounds, setBounds] = useState({ width: 0, height: 0 });
    const [readout, setReadout] = useState('');
    const revealed = useReveal(animate);
    const drawn = revealed || !animate;
    const sum = data.reduce((s, d) => s + Math.max(0, d.value), 0);
    const full = total !== undefined && total > sum ? total : sum;
    // Slots never cycle: past eight segments the smallest fold into "Other", on the neutral slot.
    const folded = data.length > CHART_SLOTS;
    const segments: CategoryBarItem[] = folded
        ? groupOther(data, CHART_SLOTS - 1).map((d, i) =>
              i === CHART_SLOTS - 1 ? { ...d, color: CHART_SLOTS } : (data.find((x) => x.name === d.name) ?? d),
          )
        : data;
    const items = segments.map((d, i) => ({
        ...d,
        color: resolveColor(d.color, i + 1),
        share: full > 0 ? Math.max(0, d.value) / full : 0,
    }));
    const focus = active !== null ? items[active] : undefined;
    const markerAt = marker && full > 0 ? Math.min(100, Math.max(0, (marker.value / full) * 100)) : null;

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const next = stepIndex(e, active, items.length);
        if (next === null) {
            if (e.key === 'Escape') setActive(null);
            return;
        }
        const item = items[next];
        const width = e.currentTarget.clientWidth;
        const before = items.slice(0, next).reduce((s, i) => s + i.share, 0);
        setBounds({ width, height });
        setPointer({ x: (before + (item?.share ?? 0) / 2) * width, y: height / 2 });
        setActive(next);
        if (item) setReadout(`${item.name}: ${valueFormatter(item.value)}, ${formatPercent(item.share, 0)}`);
    };

    return (
        <div data-slot="category-bar" className={cx('flex flex-col gap-2', className)}>
            {marker?.label && markerAt !== null && (
                <div className="relative -mb-0.5 h-4 text-xs text-muted-foreground">
                    <span
                        className="absolute bottom-0 whitespace-nowrap"
                        // Past the middle the label hangs to the left of its tick, so it never leaves the bar.
                        style={markerAt > 50 ? { right: `${100 - markerAt}%` } : { left: `${markerAt}%` }}
                    >
                        {marker.label}
                    </span>
                </div>
            )}
            <ChartRegion
                title={title}
                inert={sum <= 0}
                hint="Use the arrow keys to read each part."
                readout={readout}
                className="w-full"
                onKeyDown={onKeyDown}
                onBlur={() => {
                    setActive(null);
                    setPointer(null);
                    setReadout('');
                }}
                onPointerMove={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    setBounds({ width: box.width, height: box.height });
                    setPointer({ x: e.clientX - box.left, y: e.clientY - box.top });
                }}
                onPointerLeave={() => {
                    setActive(null);
                    setPointer(null);
                }}
            >
                <div
                    className="flex w-full gap-[2px] overflow-hidden bg-chart-grid"
                    style={{ height, borderRadius: MARK_RADII[radius] }}
                    aria-hidden="true"
                >
                    <div
                        className="flex h-full w-full gap-[2px]"
                        style={{
                            clipPath: drawn ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
                            transition: animate ? `clip-path ${DRAW} ${DRAW_EASE}` : undefined,
                        }}
                    >
                        {items.map((item, i) =>
                            item.share > 0 ? (
                                <div
                                    key={item.name}
                                    className={cx(
                                        'h-full min-w-[2px] transition-[width,opacity] duration-slow ease-theme',
                                        active !== null && active !== i && 'opacity-40',
                                    )}
                                    style={{ width: `${item.share * 100}%`, backgroundColor: item.color }}
                                    onPointerEnter={() => setActive(i)}
                                />
                            ) : null,
                        )}
                    </div>
                </div>
                {markerAt !== null && (
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-1 -top-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
                        style={{ left: `${markerAt}%` }}
                    />
                )}
                {focus && pointer && (
                    <ChartTooltip anchor={pointer} bounds={{ ...bounds, height: Math.max(bounds.height, 56) }}>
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
                    </ChartTooltip>
                )}
            </ChartRegion>
            {showLegend && (
                <ChartLegend
                    items={items.map((item): { key: string; label: ReactNode; color: string; value?: ReactNode } => ({
                        key: item.name,
                        label: item.name,
                        color: item.color,
                        value: showPercent ? formatPercent(item.share, 0) : valueFormatter(item.value),
                    }))}
                    onHover={(key) => setActive(key === null ? null : items.findIndex((i) => i.name === key))}
                />
            )}
            <SrTable caption={title}>
                <tbody>
                    {items.map((item) => (
                        <tr key={item.name}>
                            <th scope="row">{item.name}</th>
                            <td>{valueFormatter(item.value)}</td>
                            <td>{formatPercent(item.share)}</td>
                        </tr>
                    ))}
                </tbody>
            </SrTable>
        </div>
    );
}
