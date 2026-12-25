import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    GlideMarker,
    OverflowList,
    useGlide,
} from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import { useCallback } from 'react';
import { getNavLinks } from './layout.constants';

type NavLink = ReturnType<typeof getNavLinks>[number];

/** `/blog` is current on `/blog/a-post`, but `/` only on itself. */
export function isCurrentPath(to: string, pathname: string): boolean {
    return pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));
}

const LINK =
    'inline-flex h-8 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground';

function PublicLink({
    link,
    onNavigate,
    className = '',
}: {
    link: NavLink;
    onNavigate?: () => void;
    className?: string;
}) {
    const { pathname } = useLocation();
    return (
        <Link
            to={link.to}
            data-glide-item=""
            // The router marks "/" current on every page unless the match is exact
            activeOptions={{ exact: true }}
            aria-current={isCurrentPath(link.to, pathname) ? 'page' : undefined}
            onClick={onNavigate}
            className={`${LINK} ${className}`}
        >
            {link.label}
        </Link>
    );
}

/**
 * The public links of a layout with no menu bound to the slot, for the sidebar and the drawer. One marker slides
 * between them: it rests on the current page and follows the pointer.
 */
export function NavLinks({
    className,
    itemClassName,
    onNavigate,
}: {
    className: string;
    itemClassName?: string;
    onNavigate?: () => void;
}) {
    const glide = useGlide<HTMLDivElement>();
    return (
        <div ref={glide} className={`relative isolate flex ${className}`}>
            <GlideMarker />
            {getNavLinks().map((link) => (
                <PublicLink key={link.to} link={link} onNavigate={onNavigate} className={itemClassName} />
            ))}
        </div>
    );
}

/** The same links in the header, on one line: those that do not fit are under "More". */
export function HeaderLinks() {
    const glide = useGlide<HTMLDivElement>();
    const { pathname } = useLocation();
    const renderItem = useCallback((link: NavLink) => <PublicLink link={link} />, []);
    const renderOverflow = useCallback(
        (hidden: NavLink[]) => (
            <DropdownMenu>
                <DropdownMenuTrigger
                    data-glide-item=""
                    data-glide-active={hidden.some((link) => isCurrentPath(link.to, pathname))}
                    className={`${LINK} gap-1 data-[glide-active=true]:text-accent-foreground`}
                >
                    More
                    <ChevronDown className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                    {hidden.map((link) => (
                        <DropdownMenuItem key={link.to} asChild>
                            <Link
                                to={link.to}
                                activeOptions={{ exact: true }}
                                aria-current={isCurrentPath(link.to, pathname) ? 'page' : undefined}
                            >
                                {link.label}
                            </Link>
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
        ),
        [pathname],
    );
    return (
        <div ref={glide} className="relative isolate min-w-0 flex-1">
            <GlideMarker />
            {/* The padding is room for the focus ring, which the list would clip */}
            <OverflowList
                items={getNavLinks()}
                renderItem={renderItem}
                renderOverflow={renderOverflow}
                className="-m-1 gap-0.5 p-1"
            />
        </div>
    );
}
