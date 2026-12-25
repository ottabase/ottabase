import { cn } from '@ottabase/ui';
import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Not before this much of the page, in windows, has gone by: on a short page the way back is a flick. */
const AFTER = 1.25;

/**
 * The way back up a long page. It waits until there is something to go back over, its ring fills as the page is read, and
 * it stops above the footer instead of lying on its links. What rises from the foot of a page (`--foot-rise`) lifts it.
 * On a phone, where it has to lie over the words, it comes only when somebody turns back, or has reached the end.
 */
export function BackToTop() {
    const button = useRef<HTMLButtonElement>(null);
    const ring = useRef<SVGCircleElement>(null);
    const [shown, setShown] = useState(false);

    useEffect(() => {
        let frame = 0;
        let last = window.scrollY;
        let turned = false;
        const touch = window.matchMedia?.('(pointer: coarse)');
        const read = () => {
            frame = 0;
            const room = document.documentElement.scrollHeight - window.innerHeight;
            const y = window.scrollY;
            // A few pixels either way are a thumb at rest
            if (Math.abs(y - last) > 6) {
                turned = y < last;
                last = y;
            }
            setShown(y > window.innerHeight * AFTER && (!touch?.matches || turned || y > room - 80));
            if (ring.current) ring.current.style.strokeDashoffset = String(1 - Math.min(1, y / (room || 1)));
            const foot = document.querySelector('[data-slot="footer"]')?.getBoundingClientRect().top ?? Infinity;
            button.current?.style.setProperty('--dock', `${Math.max(0, window.innerHeight - foot)}px`);
        };
        const later = () => {
            frame ||= requestAnimationFrame(read);
        };
        read();
        window.addEventListener('scroll', later, { passive: true });
        window.addEventListener('resize', later);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', later);
            window.removeEventListener('resize', later);
        };
    }, []);

    return (
        <button
            ref={button}
            type="button"
            data-slot="back-to-top"
            aria-label="Back to top"
            inert={!shown}
            onClick={() => {
                const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
                // The button leaves on the way up, so the keyboard goes to the page it leads back to
                const page = document.getElementById('content');
                if (page && !page.hasAttribute('tabindex')) page.tabIndex = -1;
                page?.focus({ preventScroll: true });
            }}
            className={cn(
                'group fixed right-4 z-30 flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground shadow-md transition duration-slow ease-theme hover:text-foreground sm:right-6 sm:size-10 print:hidden',
                'bottom-[calc(1rem+var(--foot-rise,0px)+var(--dock,0px))] sm:bottom-[calc(1.5rem+var(--foot-rise,0px)+var(--dock,0px))]',
                shown ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0',
            )}
        >
            <svg aria-hidden="true" viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" fill="none">
                <circle cx="20" cy="20" r="19.25" className="stroke-border" strokeWidth="1.5" />
                <circle
                    ref={ring}
                    cx="20"
                    cy="20"
                    r="19.25"
                    pathLength={1}
                    className="stroke-primary [stroke-dasharray:1_2] [stroke-dashoffset:1]"
                    strokeWidth="1.5"
                />
            </svg>
            <ArrowUp className="draw-line size-4" />
        </button>
    );
}
