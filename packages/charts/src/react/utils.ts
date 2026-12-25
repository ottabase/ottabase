import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

/** The corner radius scale behind every chart's `radius` prop: use it on custom marks so they match. */
export { MARK_RADII } from '../shape';

/** Join class names, skipping falsy ones. */
export function cx(...classes: (string | false | null | undefined)[]): string {
    return classes.filter(Boolean).join(' ');
}

/**
 * Track an element's content width. Charts draw in real pixels (no viewBox scaling),
 * so 2px lines stay 2px and labels stay 11px at every size. `fixed` skips measuring,
 * for SSR, tests and fixed-size slots.
 */
export function useElementWidth<T extends HTMLElement>(fixed?: number): [RefObject<T | null>, number] {
    const ref = useRef<T | null>(null);
    const [width, setWidth] = useState(fixed ?? 0);
    useEffect(() => {
        if (fixed !== undefined) {
            setWidth(fixed);
            return;
        }
        const el = ref.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        setWidth(el.clientWidth);
        const observer = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width;
            if (w !== undefined) setWidth(Math.floor(w));
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [fixed]);
    return [ref, width];
}

/**
 * False on the first paint, true one frame later: marks transition from their hidden
 * state to their drawn one. Durations are the design-system tokens, which collapse
 * to 0.01ms under `prefers-reduced-motion`.
 */
export function useReveal(enabled = true): boolean {
    const [shown, setShown] = useState(!enabled);
    useEffect(() => {
        if (!enabled) return;
        const id = requestAnimationFrame(() => setShown(true));
        return () => cancelAnimationFrame(id);
    }, [enabled]);
    return shown;
}

/**
 * True while a chart is being drawn at a size it was not painted at yet. A shape glides when its numbers change, never
 * when its box does: the axis is already at the new size, and a bar on its way there stands off its own zero.
 */
export function useResized(width: number, height: number): boolean {
    const size = `${width}x${height}`;
    const painted = useRef(size);
    useEffect(() => {
        painted.current = size;
    }, [size]);
    return painted.current !== size;
}

/**
 * How long a line takes to draw itself: long enough to follow, once. A multiple of the token rather
 * than a number, so reduced motion (which collapses the token) turns it off too.
 */
export const DRAW = 'calc(var(--duration-slow, 360ms) * 2.4)';
/** A pen's pace: it leaves at once and arrives gently. */
export const DRAW_EASE = 'cubic-bezier(0.45, 0, 0.15, 1)';
/** What appears when the line has arrived: its end dot, its label, the values. */
export const AFTER_DRAW = 'calc(var(--duration-slow, 360ms) * 1.9)';

/** Shared tick-label styling: small tabular figures in the recessive label colour. */
export const TICK_CLASS = 'fill-chart-label text-[11px] tabular-nums';

/** Data labels next to marks: the same figures in the readable foreground. */
export const VALUE_LABEL_CLASS = 'fill-foreground text-[11px] font-medium tabular-nums';

/** Rows a screen-reader data table lists; a longer one lists this many, spread evenly. */
export const SR_ROWS = 500;

/** What a tooltip and the data table say where there is no value. Never a dash, never a 0. */
export const NO_READING = 'No reading';

/** A data table's caption: the title, and when rows were left out, how many are listed. */
export function srCaption(title: string | undefined, listed: number, total: number): string | undefined {
    if (listed >= total) return title;
    const note = `${listed} of ${total} rows, evenly spaced`;
    return title ? `${title} (${note})` : note;
}

/** Resolve a row position given as an index number or as an index-column value. */
export function rowIndexOf(data: Record<string, unknown>[], index: string, at: number | string): number {
    if (typeof at === 'number') return at;
    return data.findIndex((row) => String(row[index] ?? '') === at);
}

/** Average width of a character at 11px, for when there is no canvas to measure on (a Worker, a test). */
const CHAR = 6.2;
let ruler: { context: OffscreenCanvasRenderingContext2D; font: string } | null = null;
let widths = new Map<string, number>();

/** Width in px of a label at 11px in the page's own font. */
export function textWidth(text: string): number {
    if (typeof OffscreenCanvas === 'undefined' || typeof document === 'undefined') return text.length * CHAR;
    const family = document.body ? getComputedStyle(document.body).fontFamily : '';
    const font = `500 11px ${family || 'sans-serif'}`;
    if (!ruler || ruler.font !== font) {
        const context = new OffscreenCanvas(1, 1).getContext('2d');
        if (!context) return text.length * CHAR;
        context.font = font;
        ruler = { context, font };
        widths = new Map();
    }
    let width = widths.get(text);
    if (width === undefined) {
        width = ruler.context.measureText(text).width;
        // A dashboard has a few hundred labels; a 50,000-row chart scrubbed end to end should not keep them all.
        if (widths.size > 5000) widths = new Map();
        widths.set(text, width);
    }
    return width;
}

/** The label, cut with an ellipsis to fit `max` px. Empty when not even two characters fit. */
export function fitText(text: string, max: number, measure: (text: string) => number = textWidth): string {
    if (measure(text) <= max) return text;
    let lo = 0;
    let hi = text.length - 1;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(`${text.slice(0, mid)}…`) <= max) lo = mid;
        else hi = mid - 1;
    }
    return lo < 2 ? '' : `${text.slice(0, lo).trimEnd()}…`;
}

/**
 * Where an arrow key moves the reading: the next index, or null when the key is not one of ours.
 * Charts without a direction of their own (a ring, a map) take both pairs of arrows and wrap round.
 */
export function stepIndex(
    e: KeyboardEvent,
    active: number | null,
    count: number,
    { wrap = true }: { wrap?: boolean } = {},
): number | null {
    if (count <= 0) return null;
    const last = count - 1;
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    let next: number;
    if (forward) next = active === null ? 0 : active + 1;
    else if (back) next = active === null ? last : active - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else return null;
    e.preventDefault();
    if (wrap) return (next + count) % count;
    return Math.min(Math.max(next, 0), last);
}
