import { cn } from '@ottabase/ui';
import { X } from 'lucide-react';
import React, { useLayoutEffect, useRef, type RefObject } from 'react';

/** One picked thing in a field: the kit's Tag with a way to take it out. Shared by OttaSelect and OttaTagsInput. */
export function Chip({
    id,
    label,
    children,
    onRemove,
    active,
    className,
}: {
    id: string;
    /** Its name, for the remove button. */
    label: string;
    children: React.ReactNode;
    onRemove?: () => void;
    /** The one the keyboard is on. */
    active?: boolean;
    className?: string;
}) {
    return (
        <span
            data-slot="chip"
            data-chip-id={id}
            data-active={active ? '' : undefined}
            className={cn(
                'inline-flex h-[22px] min-w-0 max-w-full items-center gap-0.5 whitespace-nowrap rounded-sm border pl-1.5 text-xs font-medium transition duration-fast ease-theme',
                onRemove ? 'pr-0.5' : 'pr-1.5',
                active
                    ? 'border-[color:var(--focus-ring-color,hsl(var(--ring)))] bg-accent text-accent-foreground'
                    : 'border-border bg-muted text-subtle-foreground',
                className,
            )}
        >
            <span className="min-w-0 truncate">{children}</span>
            {onRemove && (
                <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Remove ${label}`}
                    // The field keeps the caret, and the menu under it does not take this as a press
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                        event.stopPropagation();
                        onRemove();
                    }}
                    // The mark is small; its target reaches past it
                    className="pointer-events-auto relative grid size-[18px] shrink-0 place-items-center rounded-[5px] text-muted-foreground transition duration-fast ease-theme after:absolute after:-inset-x-0.5 after:-inset-y-1.5 hover:bg-secondary hover:text-foreground active:scale-90"
                >
                    <X aria-hidden="true" className="size-3 [stroke-width:2.25]" />
                </button>
            )}
        </span>
    );
}

const still = (el: Element) =>
    typeof el.animate !== 'function' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The chips on screen, without the copies OverflowList keeps to measure. */
const chipsIn = (host: HTMLElement) =>
    [...host.querySelectorAll<HTMLElement>('[data-chip-id]')].filter((chip) => !chip.closest('[inert]'));

/**
 * What a change to the chips looks like: a new one pops in, the ones after a removed one close the gap, and the removed
 * one goes where it stood. `leaving(id)` is called just before the change, while the chip is still there to copy.
 */
export function useChipMotion(host: RefObject<HTMLElement | null>, signature: string) {
    const places = useRef<Map<string, DOMRect> | null>(null);

    useLayoutEffect(() => {
        const root = host.current;
        if (!root) return;
        const before = places.current;
        const now = new Map(chipsIn(root).map((chip) => [chip.dataset.chipId!, chip.getBoundingClientRect()]));
        places.current = now;
        if (!before || still(root)) return;

        for (const chip of chipsIn(root)) {
            const id = chip.dataset.chipId!;
            const was = before.get(id);
            const is = now.get(id)!;
            if (!was) {
                chip.animate(
                    [
                        { transform: 'scale(0.8)', opacity: 0 },
                        { transform: 'none', opacity: 1 },
                    ],
                    { duration: 200, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' },
                );
            } else if (was.left !== is.left && was.top === is.top) {
                chip.animate([{ transform: `translateX(${was.left - is.left}px)` }, { transform: 'none' }], {
                    duration: 220,
                    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                });
            }
        }
    }, [host, signature]);

    const leaving = (id: string) => {
        const root = host.current;
        const chip = root && chipsIn(root).find((el) => el.dataset.chipId === id);
        if (!root || !chip || still(root)) return;
        const at = chip.getBoundingClientRect();
        const frame = root.getBoundingClientRect();
        const ghost = chip.cloneNode(true) as HTMLElement;
        ghost.removeAttribute('data-chip-id');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        ghost.style.cssText = `position:absolute;z-index:2;margin:0;pointer-events:none;width:${at.width}px;left:${at.left - frame.left - root.clientLeft}px;top:${at.top - frame.top - root.clientTop}px`;
        root.append(ghost);
        const exit = ghost.animate(
            [
                { transform: 'none', opacity: 1 },
                { transform: 'scale(0.7)', opacity: 0 },
            ],
            { duration: 140, easing: 'ease-in', fill: 'forwards' },
        );
        exit.onfinish = () => ghost.remove();
        exit.oncancel = () => ghost.remove();
    };

    return { leaving };
}
