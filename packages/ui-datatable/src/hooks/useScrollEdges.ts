import { useEffect, type RefObject } from 'react';

/**
 * Marks a sideways scroller with where its content continues: `data-scrolled` once something has gone under the pinned
 * column, `data-more` while there is more to the right. Attributes, not state: scrolling renders nothing.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>): void {
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const mark = () => {
            el.toggleAttribute('data-scrolled', el.scrollLeft > 0);
            el.toggleAttribute('data-more', el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
        };
        mark();
        el.addEventListener('scroll', mark, { passive: true });
        const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
        sizes?.observe(el);
        if (el.firstElementChild) sizes?.observe(el.firstElementChild);
        return () => {
            el.removeEventListener('scroll', mark);
            sizes?.disconnect();
        };
    }, [ref]);
}
