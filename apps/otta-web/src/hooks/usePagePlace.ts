import { useLocation } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';

/** How far down each entry of the browser's history was left. */
const places = new Map<string, number>();
/** The first page of a visit is the browser's to place: a reload, a link to a heading. */
let arrived = false;

/**
 * Opens a page at its top and, on the way back, where the reader left it. A list that is still loading is not tall
 * enough to go back into, so it waits for the height, until the reader moves the page themselves. It stays a moment
 * longer: a page often shrinks to its skeleton once more after the first paint.
 */
export function usePagePlace() {
    const { pathname, href, state } = useLocation();
    // The router's own name for this step. `window.history` may still hold the one before while a page renders.
    const entry = useRef('');
    entry.current = (state as { __TSR_key?: string }).__TSR_key ?? href;

    useLayoutEffect(() => {
        const place = places.get(entry.current);
        const first = !arrived;
        arrived = true;

        let waiting = false;
        const root = document.documentElement;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settle = () => {
            if (!waiting || root.scrollHeight - window.innerHeight < place!) return;
            window.scrollTo({ top: place, behavior: 'instant' });
            timer ??= setTimeout(stop, 800);
        };
        const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle);
        const stop = () => {
            waiting = false;
            clearTimeout(timer);
            watch?.disconnect();
        };

        if (place) {
            waiting = true;
            watch?.observe(document.body);
            settle();
        } else if (!first && !window.location.hash) {
            window.scrollTo({ top: 0, behavior: 'instant' });
        }

        const remember = () => {
            // The page after this one may already have the address while this one is still on screen
            if (!waiting && window.location.pathname === pathname) places.set(entry.current, window.scrollY);
        };
        const byHand = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
        byHand.forEach((type) => window.addEventListener(type, stop, { passive: true }));
        window.addEventListener('scroll', remember, { passive: true });
        return () => {
            stop();
            byHand.forEach((type) => window.removeEventListener(type, stop));
            window.removeEventListener('scroll', remember);
        };
    }, [pathname]);
}
