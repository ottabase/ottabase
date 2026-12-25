import type { HTMLAttributes, MouseEvent, ReactNode } from 'react';

export interface DocLinkProps extends HTMLAttributes<HTMLElement> {
    slug: string;
    /** Opens the page at this heading */
    heading?: string;
    hrefFor?: (slug: string) => string;
    onNavigate?: (slug: string, heading?: string) => void;
    children: ReactNode;
}

/** Whether a click asks the browser for a new tab or window rather than for this one to move. */
export const wantsNewTab = (event: MouseEvent) =>
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;

/** A way to another page: a real link where the host can say what its address is, a button where it cannot. */
export function DocLink({ slug, heading, hrefFor, onNavigate, children, ...props }: DocLinkProps) {
    if (!hrefFor) {
        return (
            <button type="button" {...props} onClick={() => onNavigate?.(slug, heading)}>
                {children}
            </button>
        );
    }
    return (
        <a
            {...props}
            href={`${hrefFor(slug)}${heading ? `#${heading}` : ''}`}
            onClick={(event) => {
                if (wantsNewTab(event) || !onNavigate) return;
                event.preventDefault();
                onNavigate(slug, heading);
            }}
        >
            {children}
        </a>
    );
}
