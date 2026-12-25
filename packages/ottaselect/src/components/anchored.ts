import { useLayoutEffect, type RefObject } from 'react';

const GAP = 4;
const MARGIN = 8;
const TALLEST = 320;

/**
 * Holds a menu under its field, or over it when there is more room there. The menu stays where it is in the DOM, so it
 * keeps its size variables, its theme scope and a dialog's focus trap, and is shown in the browser's top layer, so a
 * clipping or scrolling box around the field cannot cut it off. A browser without popovers gets a fixed box instead.
 */
export function useAnchoredPanel(
    anchorRef: RefObject<HTMLElement | null>,
    panelRef: RefObject<HTMLElement | null>,
    open: boolean,
): void {
    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        const panel = panelRef.current;
        if (!open || !anchor || !panel) return;

        if (typeof panel.showPopover === 'function') {
            panel.setAttribute('popover', 'manual');
            panel.showPopover();
        }

        let side: 'top' | 'bottom' | null = null;
        const place = () => {
            const box = anchor.getBoundingClientRect();
            const room = {
                bottom: window.innerHeight - box.bottom - GAP - MARGIN,
                top: box.top - GAP - MARGIN,
            };
            panel.style.maxHeight = `${TALLEST}px`;
            // Chosen once per opening, so the menu does not jump over the field while a search shortens it
            side ??= panel.offsetHeight > room.bottom && room.top > room.bottom ? 'top' : 'bottom';
            const width = Math.min(Math.max(box.width, 192), window.innerWidth - MARGIN * 2);
            panel.dataset.side = side;
            panel.style.maxHeight = `${Math.max(160, Math.min(TALLEST, room[side]))}px`;
            panel.style.width = `${width}px`;
            panel.style.left = `${Math.max(MARGIN, Math.min(box.left, window.innerWidth - width - MARGIN))}px`;
            panel.style.top = side === 'bottom' ? `${box.bottom + GAP}px` : 'auto';
            panel.style.bottom = side === 'top' ? `${window.innerHeight - box.top + GAP}px` : 'auto';
        };
        place();

        const onScroll = (event: Event) => {
            // The menu's own list scrolling moves nothing
            if (!(event.target instanceof Node && panel.contains(event.target))) place();
        };
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', place);
        const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
        sizes?.observe(anchor);
        return () => {
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', place);
            sizes?.disconnect();
        };
    }, [open, anchorRef, panelRef]);
}

/** What every menu of this package looks like: the kit's popover surface, entering from its field. */
export const PANEL_CLASS =
    'fixed inset-auto z-50 m-0 flex flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-lg duration-normal ease-theme animate-in fade-in-0 zoom-in-95 data-[side=bottom]:origin-top data-[side=bottom]:slide-in-from-top-2 data-[side=top]:origin-bottom data-[side=top]:slide-in-from-bottom-2';
