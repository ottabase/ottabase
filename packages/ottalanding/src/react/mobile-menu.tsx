'use client';

import { useRef } from 'react';
import { focusRing, SiteLink, type Action } from './shared';

export type MobileMenuClasses = {
    /** The button that opens it. */
    button: string;
    /** The sheet of links under the header. */
    panel: string;
    link: string;
    cta: string;
};

/**
 * The menu on small screens: a <details>, so it opens before any script has loaded. With the
 * script it also closes when a link in it is followed (an in-page link would otherwise stay
 * under the open menu) and on Escape.
 *
 * It takes the links and nothing else of the site: a client component's props are sent to every
 * visitor, and the settings hold the owner's notification address.
 */
export function MobileMenu({
    links = [],
    cta,
    currentPath,
    className = '',
    classes,
}: {
    links?: Action[];
    cta?: Action;
    currentPath?: string;
    className?: string;
    classes: MobileMenuClasses;
}) {
    const menu = useRef<HTMLDetailsElement>(null);
    if (!links.length && !cta) return null;
    const close = () => menu.current?.removeAttribute('open');
    return (
        <details
            ref={menu}
            className={`group ${className}`}
            onKeyDown={(e) => {
                if (e.key !== 'Escape' || !menu.current?.open) return;
                close();
                menu.current.querySelector('summary')?.focus();
            }}
        >
            <summary
                className={`flex h-11 cursor-pointer list-none items-center gap-2.5 select-none [&::-webkit-details-marker]:hidden ${focusRing} ${classes.button}`}
            >
                {/* Both words keep their room, so the button does not change width when it opens. */}
                <span className="grid">
                    <span className="[grid-area:1/1] group-open:invisible">Menu</span>
                    <span className="invisible [grid-area:1/1] group-open:visible">Close</span>
                </span>
                <span aria-hidden className="relative h-2 w-4">
                    <span className="absolute inset-x-0 top-0 h-0.5 bg-current transition-transform duration-200 group-open:translate-y-[3px] group-open:rotate-45 motion-reduce:transition-none" />
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-current transition-transform duration-200 group-open:-translate-y-[3px] group-open:-rotate-45 motion-reduce:transition-none" />
                </span>
            </summary>
            <nav aria-label="Menu" className={`absolute inset-x-0 top-full z-50 ${classes.panel}`}>
                {links.map((l, i) => (
                    <SiteLink
                        key={i}
                        href={l.href}
                        onClick={close}
                        aria-current={currentPath !== undefined && l.href === currentPath ? 'page' : undefined}
                        className={`${classes.link} ${focusRing}`}
                    >
                        {l.label}
                    </SiteLink>
                ))}
                {cta && (
                    <SiteLink href={cta.href} onClick={close} className={`${classes.cta} ${focusRing}`}>
                        {cta.label}
                    </SiteLink>
                )}
            </nav>
        </details>
    );
}
