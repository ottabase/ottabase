/**
 * Putting things in order by hand: drag one over another and the row makes room for it, with the others sliding to
 * their new places. Pointer only; every list that uses it also has buttons or keys that move one step at a time.
 */
import { useLayoutEffect, useRef, useState, type DragEvent, type RefObject } from 'react';

/** `list` with the item at `from` moved to `to`. The same list when there is nothing to move. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}

/**
 * Slides the children of `ref` that carry `data-order-id` from where they were to where they are, whenever `order`
 * changes. The first render and people who asked for less motion get no movement.
 */
export function useSlideOnReorder(ref: RefObject<HTMLElement | null>, order: string) {
    const places = useRef(new Map<string, { x: number; y: number }>());
    useLayoutEffect(() => {
        const box = ref.current;
        if (!box) return;
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
        const next = new Map<string, { x: number; y: number }>();
        for (const item of box.querySelectorAll<HTMLElement>('[data-order-id]')) {
            const id = item.dataset.orderId ?? '';
            const place = { x: item.offsetLeft, y: item.offsetTop };
            next.set(id, place);
            const was = places.current.get(id);
            if (still || !was || (was.x === place.x && was.y === place.y)) continue;
            item.animate?.(
                [{ transform: `translate(${was.x - place.x}px, ${was.y - place.y}px)` }, { transform: 'none' }],
                { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
            );
        }
        places.current = next;
    }, [ref, order]);
}

/** Drag handlers for one list. `onMove` runs while dragging, `onDrop` once, when the item is let go. */
export function useReorder(onMove: (from: string, to: string) => void, onDrop?: () => void) {
    const [dragging, setDragging] = useState<string | null>(null);
    const itemProps = (id: string) => ({
        'data-order-id': id,
        'data-dragging': dragging === id || undefined,
        draggable: true,
        onDragStart: (event: DragEvent<HTMLElement>) => {
            // A list inside a list: only the innermost item is picked up
            event.stopPropagation();
            event.dataTransfer.effectAllowed = 'move';
            // Firefox starts a drag only when it carries something
            event.dataTransfer.setData('text/plain', id);
            setDragging(id);
        },
        onDragOver: (event: DragEvent<HTMLElement>) => {
            if (dragging === null) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (dragging === id) return;
            // Past the middle only, or two items of different sizes trade places forever
            const box = event.currentTarget.getBoundingClientRect();
            const list = [...(event.currentTarget.parentElement?.querySelectorAll('[data-order-id]') ?? [])];
            const from = list.findIndex((node) => (node as HTMLElement).dataset.orderId === dragging);
            const to = list.indexOf(event.currentTarget);
            const sameRow = Math.abs((list[from] as HTMLElement).offsetTop - event.currentTarget.offsetTop) < 4;
            const past = sameRow
                ? to > from
                    ? event.clientX > box.left + box.width / 2
                    : event.clientX < box.left + box.width / 2
                : to > from
                  ? event.clientY > box.top + box.height / 2
                  : event.clientY < box.top + box.height / 2;
            if (past) onMove(dragging, id);
        },
        onDrop: (event: DragEvent<HTMLElement>) => {
            if (dragging !== null) event.preventDefault();
        },
        onDragEnd: () => {
            if (dragging === null) return;
            setDragging(null);
            onDrop?.();
        },
    });
    return { dragging, itemProps };
}
