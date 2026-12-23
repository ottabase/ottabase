'use client';

import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/*
 * One marker for a whole list. Instead of every item painting its own active
 * and hover fill, a single element slides to whichever item is current, follows
 * the pointer (or keyboard focus) while someone is choosing, and returns home.
 *
 *   const glide = useGlide<HTMLElement>();
 *   <nav ref={glide} className="relative isolate">
 *       <GlideMarker variant="pill" />
 *       <Link data-glide-item aria-current="page">Home</Link>
 *       <Link data-glide-item>Docs</Link>
 *   </nav>
 *
 * The current item is read from the DOM (aria-current, a Radix data-state, or
 * data-glide-active), so the list keeps the accessible state it already has and
 * passes nothing twice. Position goes out as CSS variables; the looks live in
 * styles/ui.css under [data-slot='glide-marker'], where a theme can restyle them.
 */

const CURRENT =
    '[data-glide-item]:is([aria-current="page"], [aria-current="true"], [data-state="active"], [data-state="on"], [data-glide-active="true"])';

export interface UseGlideOptions {
    /** Follow the pointer and keyboard focus. Off for tabs, where the marker says "selected" and nothing else. */
    hover?: boolean;
}

export function useGlide<T extends HTMLElement>({ hover = true }: UseGlideOptions = {}): React.RefObject<T | null> {
    const ref = React.useRef<T>(null);

    React.useLayoutEffect(() => {
        const root = ref.current;
        const marker = root?.querySelector<HTMLElement>('[data-slot="glide-marker"]');
        if (!root || !marker) return;

        let aimed: HTMLElement | null = null;
        let frame = 0;

        const place = (instant: boolean) => {
            // An item in a folded (inert) group is not on screen: the group's own row stands in for it
            const current =
                [...root.querySelectorAll<HTMLElement>(CURRENT)].find((item) => !item.closest('[inert]')) ?? null;
            const target = aimed?.isConnected ? aimed : current;
            const box = target?.getBoundingClientRect();
            if (!target || !box || box.width === 0) {
                marker.dataset.at = 'none';
                return;
            }
            const frameBox = root.getBoundingClientRect();
            // A marker that was hidden appears in place; only a visible one travels.
            const jump = instant || marker.dataset.at === undefined || marker.dataset.at === 'none';
            if (jump) marker.style.transition = 'none';
            marker.style.setProperty('--glide-x', `${box.left - frameBox.left - root.clientLeft + root.scrollLeft}px`);
            marker.style.setProperty('--glide-y', `${box.top - frameBox.top - root.clientTop + root.scrollTop}px`);
            marker.style.setProperty('--glide-w', `${box.width}px`);
            marker.style.setProperty('--glide-h', `${box.height}px`);
            marker.dataset.at = target === current ? 'current' : 'hover';
            if (jump) {
                // Commit the jump before transitions come back.
                void marker.offsetWidth;
                marker.style.transition = '';
            }
        };
        const schedule = (instant = false) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => place(instant));
        };
        const aim = (next: HTMLElement | null) => {
            if (next === aimed) return;
            aimed = next;
            schedule();
        };
        const itemOf = (target: EventTarget | null) =>
            target instanceof Element ? target.closest<HTMLElement>('[data-glide-item]') : null;

        place(true);

        const onOver = (event: PointerEvent) => {
            if (event.pointerType === 'mouse') aim(itemOf(event.target) ?? aimed);
        };
        const onLeave = () => aim(null);
        const onFocusIn = (event: FocusEvent) => {
            const item = itemOf(event.target);
            if (item?.matches(':focus-visible')) aim(item);
        };
        if (hover) {
            root.addEventListener('pointerover', onOver);
            root.addEventListener('pointerleave', onLeave);
            root.addEventListener('focusin', onFocusIn);
            root.addEventListener('focusout', onLeave);
        }

        // The list reflowed under the marker (a group opened, a font arrived, an item grew): keep up, do not chase.
        const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule(true));
        const sized = new WeakSet<Element>();
        const watchSizes = () => {
            for (const element of [root, ...root.querySelectorAll('[data-glide-item]')]) {
                if (sized.has(element)) continue;
                sized.add(element);
                sizes?.observe(element);
            }
        };
        watchSizes();

        const changes = new MutationObserver((records) => {
            if (records.some((record) => record.type === 'childList')) watchSizes();
            schedule();
        });
        changes.observe(root, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['aria-current', 'data-state', 'data-glide-active'],
        });

        return () => {
            cancelAnimationFrame(frame);
            changes.disconnect();
            sizes?.disconnect();
            root.removeEventListener('pointerover', onOver);
            root.removeEventListener('pointerleave', onLeave);
            root.removeEventListener('focusin', onFocusIn);
            root.removeEventListener('focusout', onLeave);
        };
    }, [hover]);

    return ref;
}

export interface GlideMarkerProps extends React.HTMLAttributes<HTMLSpanElement> {
    /**
     * - `pill`: a soft fill behind the item (navigation).
     * - `rail`: the same fill with a short stroke on its leading edge (sidebars).
     * - `line`: a stroke along the bottom edge (tabs).
     * - `tile`: a raised surface (segmented controls).
     */
    variant?: 'pill' | 'rail' | 'line' | 'tile';
}

export function GlideMarker({ variant = 'pill', className, ...props }: GlideMarkerProps) {
    return (
        <span aria-hidden="true" data-slot="glide-marker" data-variant={variant} className={cn(className)} {...props} />
    );
}
