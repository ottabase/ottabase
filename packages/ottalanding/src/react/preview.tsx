'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { getTheme, themeStyles, type ColorScheme } from '../themes';
import { LandingView, type LandingViewProps } from './view';

export type LandingPreviewProps = LandingViewProps & {
    /**
     * The width the page is laid out at before being scaled down to fit. The themes lay themselves
     * out by the page's own width, so 390 shows the phone page and 1280 the desktop one.
     */
    width?: number;
    className?: string;
    /** Preview in light or dark; defaults to the theme's own scheme. */
    scheme?: ColorScheme;
    /** The section being edited: framed in the preview, and brought into view when it changes. */
    focusId?: string;
    /** What scrolls around the preview. Only this element is moved to bring `focusId` into view. */
    scroller?: RefObject<HTMLElement | null>;
    /**
     * Makes the preview a way in: pointing at a section frames it, a click hands back its id. An
     * extra for the pointer; the list of sections beside it is the way in for the keyboard.
     */
    onPick?: (sectionId: string) => void;
    /** The name shown on a framed section, e.g. "Hero". */
    nameOf?: (sectionId: string) => string | undefined;
};

type Frame = { id: string; top: number; height: number };

/**
 * A non-interactive, scaled-to-fit preview of a page in its theme, with the theme's
 * tokens scoped to the preview, so it can sit inside any app without restyling it.
 */
export function LandingPreview({
    width = 1280,
    className = '',
    scheme,
    focusId,
    scroller,
    onPick,
    nameOf,
    ...view
}: LandingPreviewProps) {
    const outer = useRef<HTMLDivElement>(null);
    const inner = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const [height, setHeight] = useState(0);
    const [hovered, setHovered] = useState<string>();
    // Each preview scopes its theme to itself: several previews (e.g. the theme picker) share one page.
    const scope = useId();
    const { css, fonts } = useMemo(
        () => themeStyles(view.site.theme, `[data-landing-preview="${scope}"]`, view.site.brandColor),
        [view.site.theme, view.site.brandColor, scope],
    );

    useLayoutEffect(() => {
        if (!outer.current || !inner.current) return;
        const measure = () => {
            setScale(Math.min(1, (outer.current?.clientWidth ?? width) / width));
            setHeight(inner.current?.offsetHeight ?? 0);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(outer.current);
        observer.observe(inner.current);
        measure();
        return () => observer.disconnect();
    }, [width]);

    /** Every section's place in the preview, in the pixels it is shown at. */
    const frames = (): Frame[] => {
        const origin = outer.current?.getBoundingClientRect().top ?? 0;
        return [...(inner.current?.querySelectorAll<HTMLElement>('[data-section-id]') ?? [])].map((el) => {
            const box = el.getBoundingClientRect();
            return { id: el.dataset.sectionId!, top: box.top - origin, height: box.height };
        });
    };

    // Where the frames sit changes with every keystroke, so they are measured after each render that
    // could move them, and drawn over the page, outside the theme's own colours.
    const [framed, setFramed] = useState<Frame[]>([]);
    useLayoutEffect(() => {
        const ids = [focusId, hovered].filter(Boolean);
        const next = ids.length ? frames().filter((f) => ids.includes(f.id)) : [];
        setFramed((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }, [focusId, hovered, height, scale, view.sections]);

    useEffect(() => {
        const box = scroller?.current;
        const frame = focusId ? frames().find((f) => f.id === focusId) : undefined;
        if (!box || !frame) return;
        const top = box.scrollTop + (outer.current!.getBoundingClientRect().top - box.getBoundingClientRect().top);
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        box.scrollTo({ top: Math.max(0, top + frame.top - 24), behavior: calm ? 'auto' : 'smooth' });
        // Typing in the section must not pull the preview back: only a new section or a new layout does.
    }, [focusId, width, scroller]);

    const sectionAt = (clientY: number) => {
        const y = clientY - (outer.current?.getBoundingClientRect().top ?? 0);
        return frames().find((f) => y >= f.top && y < f.top + f.height)?.id;
    };

    return (
        <div
            ref={outer}
            className={`relative ${onPick ? 'cursor-pointer' : ''} ${className}`}
            style={{ overflow: 'hidden', width: `min(100%, ${width}px)`, height: height * scale || undefined }}
            {...(onPick && {
                onMouseMove: (e) => setHovered(sectionAt(e.clientY)),
                onMouseLeave: () => setHovered(undefined),
                onClick: (e) => {
                    const id = sectionAt(e.clientY);
                    if (id) onPick(id);
                },
            })}
        >
            <style>{css}</style>
            {fonts.map((href) => (
                <link key={href} rel="stylesheet" href={href} />
            ))}
            <div
                ref={inner}
                data-landing-preview={scope}
                data-scheme={scheme ?? getTheme(view.site.theme).scheme}
                inert
                style={{ width, transform: `scale(${scale})`, transformOrigin: 'top left' }}
            >
                <LandingView {...view} />
            </div>
            {framed.map((f) => (
                <span
                    key={f.id}
                    aria-hidden
                    className={`pointer-events-none absolute inset-x-0 z-50 border-2 border-ring ${f.id === focusId ? '' : 'border-dashed'}`}
                    style={{ top: f.top, height: f.height }}
                >
                    {nameOf?.(f.id) && (
                        <span className="absolute left-0 top-0 rounded-br-sm bg-ring px-2 py-0.5 text-xs font-medium text-background">
                            {nameOf(f.id)}
                        </span>
                    )}
                </span>
            ))}
        </div>
    );
}
