import type { CartesianLayout } from '../../layout/cartesian';
import type { ResolvedSeries } from '../../types';
import { lastValueIndex } from './Marks';

/** A label at the right-hand end of a line: what it is, where its line ends and where there was room to write it. */
export interface EndLabel {
    key: string;
    text: string;
    color: string;
    /** Where the line ends. Null for a hidden series, which has no line but keeps its label. */
    y: number | null;
    labelY: number;
}

/** Space between two labels, px: also the height of the button over each. */
export const END_GAP = 20;
/** Further from its line than this, a label no longer reads as the line's own. */
const MAX_SHIFT = 26;

/**
 * Place a label beside the end of each line, pushed apart where lines end close together. Null when that would take a
 * label too far from its line, or a line stops before the others do: the caller shows a legend instead.
 */
export function placeEnds(
    layout: CartesianLayout,
    all: ResolvedSeries[],
    { textOf, stacked, strict }: { textOf: (key: string) => string; stacked: boolean; strict: boolean },
): EndLabel[] | null {
    const { plot } = layout;
    const labels: EndLabel[] = [];
    for (const s of all) {
        const drawn = layout.series.find((g) => g.key === s.key);
        if (!drawn) {
            labels.push({ key: s.key, text: textOf(s.key), color: s.color, y: null, labelY: plot.y + plot.height });
            continue;
        }
        const last = lastValueIndex(drawn.values);
        const p = drawn.points[last];
        if (!p || (strict && last < drawn.values.length - 1)) return null;
        // In a stack the label belongs to the band, not to its upper edge.
        const y = stacked && drawn.type !== 'line' ? (p.y + p.y0) / 2 : p.y;
        labels.push({ key: s.key, text: textOf(s.key), color: s.color, y, labelY: y });
    }
    labels.sort((a, b) => a.labelY - b.labelY || Number(a.y === null) - Number(b.y === null));
    const bottom = plot.y + plot.height;
    for (let i = 1; i < labels.length; i++) {
        const above = labels[i - 1] as EndLabel;
        const label = labels[i] as EndLabel;
        label.labelY = Math.max(label.labelY, above.labelY + END_GAP);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
        const label = labels[i] as EndLabel;
        const below = labels[i + 1];
        label.labelY = Math.min(label.labelY, below ? below.labelY - END_GAP : bottom);
    }
    // Pushed down by one and up by another, a pair can share its shift.
    for (let i = 1; i < labels.length; i++) {
        const above = labels[i - 1] as EndLabel;
        const label = labels[i] as EndLabel;
        if (above.y === null || label.y === null || label.labelY - above.labelY > END_GAP) continue;
        const middle = (above.y + label.y) / 2;
        const shift = Math.min(0, middle - END_GAP / 2 - above.labelY);
        const room = i > 1 ? (labels[i - 2] as EndLabel).labelY + END_GAP - above.labelY : plot.y - above.labelY;
        const by = Math.max(shift, room);
        if (by < 0) {
            above.labelY += by;
            label.labelY = Math.max(label.y, above.labelY + END_GAP);
        }
    }
    const far = labels.some((l) => l.y !== null && Math.abs(l.labelY - l.y) > MAX_SHIFT);
    if (labels[0] && labels[0].labelY < plot.y - 4) return null;
    return strict && far ? null : labels;
}
