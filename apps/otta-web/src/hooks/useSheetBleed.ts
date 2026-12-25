import { useLayoutEffect, type RefObject } from 'react';

/**
 * Lets a tool run to the edges of the section sheet: a bar that sticks, a panel that docks, a grid as wide as it goes. The
 * shell pads and centres every page, so the difference is measured and taken back as margins.
 */
export function useSheetBleed(ref: RefObject<HTMLElement | null>, on = true) {
    useLayoutEffect(() => {
        const page = ref.current;
        const parent = page?.parentElement;
        const sheet = page?.closest<HTMLElement>('[data-slot="section-sheet"]');
        if (!on || !page || !parent || !sheet || typeof ResizeObserver === 'undefined') return;
        const measure = () => {
            const outer = sheet.getBoundingClientRect();
            const inner = parent.getBoundingClientRect();
            const pad = getComputedStyle(parent);
            const left = inner.left - outer.left - sheet.clientLeft + parseFloat(pad.paddingLeft);
            const right = outer.right - inner.right + parseFloat(pad.paddingRight);
            page.style.margin = `-${pad.paddingTop} -${right}px -${pad.paddingBottom} -${left}px`;
        };
        measure();
        const watch = new ResizeObserver(measure);
        watch.observe(sheet);
        return () => {
            watch.disconnect();
            page.style.margin = '';
        };
    }, [ref, on]);
}
