import { GlideMarker, useGlide } from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { useLayoutEffect } from 'react';

/**
 * Tabs whose panels are pages of their own: one line, and the marker slides to where you are. They stand under the
 * `PageHeader`, without icons. `also` is a second address of the same page. Where they do not all fit, the line opens at
 * the one you are on.
 */
export function LinkTabs({ label, items }: { label: string; items: { to: string; label: string; also?: string }[] }) {
    const line = useGlide<HTMLElement>({ hover: false });
    const { pathname } = useLocation();

    useLayoutEffect(() => {
        const nav = line.current;
        const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
        // The line itself moves, never the page: scrollIntoView would move both
        if (nav && tab) nav.scrollLeft = tab.offsetLeft + tab.offsetWidth / 2 - nav.clientWidth / 2;
    }, [line, pathname]);

    return (
        <div className="flow-root shadow-[inset_0_-1px_0_hsl(var(--border))]">
            {/* A line that scrolls clips what sticks out of it: the padding is room for the focus ring */}
            <nav
                ref={line}
                aria-label={label}
                className="relative isolate -m-1 flex items-end gap-5 overflow-x-auto p-1 text-subtle-foreground [scrollbar-width:none]"
            >
                <GlideMarker variant="line" />
                {items.map((item) => (
                    <Link
                        key={item.to}
                        to={item.to as never}
                        activeOptions={{ exact: true }}
                        aria-current={pathname === item.to || pathname === item.also ? 'page' : undefined}
                        data-glide-item=""
                        className="inline-flex items-center whitespace-nowrap rounded-sm pb-3 pt-2.5 text-sm font-medium transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-foreground"
                    >
                        {item.label}
                    </Link>
                ))}
            </nav>
        </div>
    );
}
