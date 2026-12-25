import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Above this many rows the movement stops explaining anything and starts costing frames. */
const MOST_ROWS = 60;

const quiet = (el: Element) =>
    typeof el.animate !== 'function' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Rows that are still here after a sort, a search or a delete travel to their new place, and new ones fade in, so a
 * person sees what the change did. A page with none of the old rows just appears.
 */
export function useRowMotion(body: RefObject<HTMLTableSectionElement | null>, signature: string): void {
    const tops = useRef(new Map<string, number>());

    useLayoutEffect(() => {
        const rows = [...(body.current?.querySelectorAll<HTMLTableRowElement>(':scope > tr[data-row-id]') ?? [])];
        const before = tops.current;
        const now = new Map(rows.map((row) => [row.dataset.rowId!, row.offsetTop]));
        tops.current = now;

        if (rows.length === 0 || rows.length > MOST_ROWS || quiet(rows[0])) return;
        if (![...now.keys()].some((id) => before.has(id))) return;

        for (const row of rows) {
            const id = row.dataset.rowId!;
            const was = before.get(id);
            const is = now.get(id)!;
            if (was === undefined) {
                row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
            } else if (was !== is) {
                row.animate([{ transform: `translateY(${was - is}px)` }, { transform: 'none' }], {
                    duration: 340,
                    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                });
            }
        }
    }, [body, signature]);
}

/** A row someone just acted on lights up and settles. With reduced motion the tint on the row says it instead. */
export function useRowFlash(
    body: RefObject<HTMLTableSectionElement | null>,
    ids: ReadonlySet<string> | undefined,
): void {
    const lit = useRef<ReadonlySet<string>>(new Set());

    useLayoutEffect(() => {
        const before = lit.current;
        lit.current = new Set(ids);
        for (const row of body.current?.querySelectorAll<HTMLTableRowElement>(':scope > tr[data-flash]') ?? []) {
            if (before.has(row.dataset.rowId!) || quiet(row)) continue;
            // One keyframe at 0: the cell's own colour, whatever state the row is in, is where it lands
            const from = 'color-mix(in srgb, hsl(var(--primary)) 20%, hsl(var(--card)))';
            for (const cell of row.cells) {
                cell.animate([{ backgroundColor: from, offset: 0 }], { duration: 1800, easing: 'ease-out' });
            }
        }
    }, [body, ids]);
}
