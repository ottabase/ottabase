import type { MediaLibraryItemLike } from '@ottabase/medialibrary';

/** Width over height for a tile. Very wide and very tall files are brought in, so a row never holds one sliver. */
export function tileRatio(item: Pick<MediaLibraryItemLike, 'width' | 'height' | 'mediaKind'>): number {
    if (item.width && item.height) return Math.min(2.4, Math.max(0.6, item.width / item.height));
    return item.mediaKind === 'video' ? 16 / 9 : 1;
}

export interface TileBox {
    left: number;
    top: number;
    width: number;
}

/**
 * The tile an arrow key leads to. Left and right follow the order; up and down go to the nearest tile in the next row,
 * since rows of pictures at their own widths have no columns.
 */
export function neighbour(boxes: TileBox[], from: number, key: string): number {
    const here = boxes[from];
    if (!here) return from;
    if (key === 'ArrowLeft') return Math.max(0, from - 1);
    if (key === 'ArrowRight') return Math.min(boxes.length - 1, from + 1);
    if (key === 'Home') return 0;
    if (key === 'End') return boxes.length - 1;
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return from;

    const tops = [...new Set(boxes.map((box) => box.top))].sort((a, b) => a - b);
    const row = tops[tops.indexOf(here.top) + (key === 'ArrowDown' ? 1 : -1)];
    if (row === undefined) return from;
    const middle = here.left + here.width / 2;
    let best = from;
    let nearest = Infinity;
    boxes.forEach((box, index) => {
        if (box.top !== row) return;
        const distance = Math.abs(box.left + box.width / 2 - middle);
        if (distance < nearest) {
            nearest = distance;
            best = index;
        }
    });
    return best;
}

/** "3 images and a video": what a selection is made of. */
export function countKinds(kinds: string[]): string {
    const counts = new Map<string, number>();
    for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const parts = [...counts].map(([kind, count]) =>
        kind === 'audio'
            ? `${count} audio ${count === 1 ? 'file' : 'files'}`
            : kind === 'other'
              ? `${count} other ${count === 1 ? 'file' : 'files'}`
              : `${count} ${kind}${count === 1 ? '' : 's'}`,
    );
    return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
