import { useEffect, useRef, type RefObject } from 'react';
import { nameOfSlot } from './catalog';

const SETTLE_MS = 140;

/**
 * Points at pieces by name. Every piece of the kit leaves its name on the page (`data-slot`), so one line can follow the
 * pointer, or the keyboard, and say what is under it. It draws over `within` and takes no clicks.
 */
export function NamePointer({
    within,
    onName,
    tag = false,
}: {
    /** A positioned element: the line is drawn in its corner. */
    within: RefObject<HTMLElement | null>;
    /** Called once the pointer has settled on a piece, so a quick trip to the edge does not change the answer. */
    onName?: (name: string) => void;
    /** Write the name on the line itself. */
    tag?: boolean;
}) {
    const line = useRef<HTMLSpanElement>(null);
    const label = useRef<HTMLSpanElement>(null);
    const told = useRef(onName);
    told.current = onName;

    useEffect(() => {
        const root = within.current;
        const mark = line.current;
        if (!root || !mark) return;
        let aimed: Element | null = null;
        let settled = 0;

        const aim = (target: EventTarget | null) => {
            let element = target instanceof Element ? target.closest('[data-slot]') : null;
            let name: string | undefined;
            // Up from the target to the first stamp that is a piece of its own
            while (element && root.contains(element) && !(name = nameOfSlot(element.getAttribute('data-slot') ?? ''))) {
                element = element.parentElement?.closest('[data-slot]') ?? null;
            }
            if (!element || !name || !root.contains(element)) return;
            if (element === aimed) return;
            aimed = element;
            const box = element.getBoundingClientRect();
            const frame = root.getBoundingClientRect();
            mark.style.transform = `translate(${box.left - frame.left - 3}px, ${box.top - frame.top - 3}px)`;
            mark.style.width = `${box.width + 6}px`;
            mark.style.height = `${box.height + 6}px`;
            mark.style.opacity = '1';
            if (label.current) {
                label.current.textContent = name;
                label.current.dataset.at = box.top - frame.top < 28 ? 'below' : 'above';
            }
            const answer = name;
            window.clearTimeout(settled);
            settled = window.setTimeout(() => told.current?.(answer), SETTLE_MS);
        };
        const leave = () => {
            aimed = null;
            window.clearTimeout(settled);
            mark.style.opacity = '0';
        };
        const onOver = (event: PointerEvent) => aim(event.target);
        const onFocus = (event: FocusEvent) => aim(event.target);

        root.addEventListener('pointerover', onOver);
        root.addEventListener('pointerleave', leave);
        root.addEventListener('focusin', onFocus);
        window.addEventListener('scroll', leave, { passive: true });
        return () => {
            window.clearTimeout(settled);
            root.removeEventListener('pointerover', onOver);
            root.removeEventListener('pointerleave', leave);
            root.removeEventListener('focusin', onFocus);
            window.removeEventListener('scroll', leave);
        };
    }, [within]);

    return (
        <span
            ref={line}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-10 rounded-[calc(var(--radius)-2px)] border-[1.5px] border-primary opacity-0 transition-[transform,width,height,opacity] duration-normal ease-theme"
        >
            {tag && (
                <span
                    ref={label}
                    className="absolute left-0 whitespace-nowrap rounded-sm bg-primary px-1.5 py-1 font-mono text-[11px] font-medium leading-none text-primary-foreground data-[at=above]:bottom-[calc(100%+4px)] data-[at=below]:top-[calc(100%+4px)]"
                />
            )}
        </span>
    );
}
