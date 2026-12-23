'use client';

import * as React from 'react';

/** The buttons and links that show an icon and no words. */
const BARE = '[data-size^="icon"][aria-label], [data-icon-tip][aria-label]';
const DELAY = 450;
const GAP = 6;
const EDGE = 8;

/**
 * The name of an icon button, in one bubble for the whole page: it comes after a short rest of the pointer, at once when
 * the keyboard reaches the button, and follows from button to button without waiting again. Mount it once, near the root.
 *
 * It reads the button's `aria-label`, so a button needs nothing but the name it already has, and it takes the place of the
 * browser's own `title` (slow, unstyled and absent for the keyboard). A menu or popover that is open needs no name.
 */
function IconTips() {
    const bubble = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        const el = bubble.current;
        if (!el) return;
        let target: HTMLElement | null = null;
        let timer = 0;
        let shownAt = 0;

        const hide = () => {
            window.clearTimeout(timer);
            if (el.dataset.open !== undefined) shownAt = performance.now();
            delete el.dataset.open;
            target = null;
        };
        const show = () => {
            const name = target?.getAttribute('aria-label');
            if (!target?.isConnected || !name || target.getAttribute('aria-expanded') === 'true') return;
            el.textContent = name;
            const at = target.getBoundingClientRect();
            const { offsetWidth: width, offsetHeight: height } = el;
            const above = at.top - height - GAP >= EDGE;
            const left = Math.min(Math.max(EDGE, at.left + at.width / 2 - width / 2), innerWidth - width - EDGE);
            el.style.translate = `${Math.round(left)}px ${Math.round(above ? at.top - height - GAP : at.bottom + GAP)}px`;
            el.dataset.open = '';
        };
        const aim = (event: Event, wait: number) => {
            const next = event.target instanceof Element ? event.target.closest<HTMLElement>(BARE) : null;
            if (next === target) return;
            hide();
            if (!next) return;
            // Two names for one button, one of them the browser's
            if (next.title) next.removeAttribute('title');
            target = next;
            timer = window.setTimeout(show, performance.now() - shownAt < 300 ? 0 : wait);
        };

        const onOver = (event: PointerEvent) => {
            if (event.pointerType === 'mouse') aim(event, DELAY);
        };
        const onFocus = (event: FocusEvent) => {
            if (event.target instanceof Element && event.target.matches(':focus-visible')) aim(event, 0);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') hide();
        };

        document.addEventListener('pointerover', onOver);
        document.addEventListener('focusin', onFocus);
        document.addEventListener('focusout', hide);
        document.addEventListener('pointerdown', hide, true);
        document.addEventListener('keydown', onKey);
        window.addEventListener('scroll', hide, { capture: true, passive: true });
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('pointerover', onOver);
            document.removeEventListener('focusin', onFocus);
            document.removeEventListener('focusout', hide);
            document.removeEventListener('pointerdown', hide, true);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('scroll', hide, { capture: true });
        };
    }, []);

    return (
        <div
            ref={bubble}
            data-slot="icon-tip"
            // The button already says its name to a screen reader
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 z-[60] w-max max-w-64 rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium text-background opacity-0 shadow-md transition-opacity duration-fast ease-theme data-[open]:opacity-100"
        />
    );
}

export { IconTips };
