import { useLayoutMeta } from '@ottabase/ottalayout/react';
import { cn, TableOfContents, type TableOfContentsItem } from '@ottabase/ui';
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from 'react';
import './reading.css';

/*
 * The frame of every page a visitor reads: the blog, What's new, the policies. No rail here, so the sheet lies whole on
 * the tinted frame with all its corners, and the public links stay in the header.
 *
 * It is also the measure of what is on it: the page is a size container, and `--otta-bleed` says how far a picture may
 * pass its column before it reaches the sheet's edge.
 */
export function ReadingSheet({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
    const page = useRef<HTMLDivElement>(null);
    useLayoutMeta({ contentWidth: 'full', containerPadding: 'none' });

    // The one entrance, the same as the sheets with a rail
    useEffect(() => {
        const el = page.current;
        if (!el || typeof el.animate !== 'function') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        el.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1 }], {
            duration: 360,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
    }, []);

    return (
        <div className="reading-sheet">
            <div ref={page} className={cn('reading-sheet__page', className)} {...props}>
                {children}
            </div>
        </div>
    );
}

/** The headings inside `root`, kept up to date while the content filters, translates or unlocks. */
export function useHeadings(root: RefObject<HTMLElement | null>, selector: string, key?: unknown) {
    const [items, setItems] = useState<TableOfContentsItem[]>([]);
    useEffect(() => {
        const el = root.current;
        if (!el) return setItems([]);
        const read = () => {
            const found = [...el.querySelectorAll<HTMLElement>(selector)]
                .filter((heading) => heading.id && heading.textContent?.trim())
                .map((heading) => ({
                    id: heading.id,
                    label: heading.textContent!.trim(),
                    depth: Number(heading.tagName[1]) || 2,
                }));
            setItems((now) =>
                now.length === found.length &&
                now.every((item, i) => item.id === found[i].id && item.label === found[i].label)
                    ? now
                    : found,
            );
        };
        read();
        if (typeof MutationObserver === 'undefined') return;
        const watch = new MutationObserver(read);
        watch.observe(el, { childList: true, subtree: true });
        return () => watch.disconnect();
    }, [root, selector, key]);
    return items;
}

/**
 * The page's sections beside it, on one line. A stroke on the line marks the section being read and slides on as the
 * reader does.
 */
export function ContentsLine({
    items,
    selector,
    title = 'On this page',
    footer,
    className,
}: {
    items: TableOfContentsItem[];
    selector: string;
    title?: string;
    footer?: ReactNode;
    className?: string;
}) {
    if (items.length === 0) return null;
    return (
        <div className={cn('contents-line', className)}>
            <TableOfContents items={items} selector={selector} rescanKey={items} offset={88} title={title} unstyled />
            {footer}
        </div>
    );
}
