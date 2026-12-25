// ---------------------------------------------------------------------------
// Ottamenu – Single menu item link (internal, used by renderers)
// ---------------------------------------------------------------------------

import { cn } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { currentItemId, isPlaceholderLink } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { MenuItemImage } from './MenuItemImage';
import { NewTab } from './icons';

export interface MenuItemLinkProps {
    item: MenuItemDto;
    pathname: string;
    /** Additional classes for the link (e.g. block for flyout) */
    className?: string;
    /** Custom children to render inside the link instead of just item.name */
    renderChildren?: React.ReactNode;
    /**
     * Whether it is the current page. A renderer knows (only one item of a menu is); left out, the item decides on its
     * own from `pathname`.
     */
    current?: boolean;
    /** The list has a marker that slides to the current item, so this one paints no fill of its own. */
    glide?: boolean;
}

/**
 * Renders a single menu item as Link or external anchor.
 * Handles active state, newTab, tooltip.
 * Placeholder links (# or empty) render as span to avoid TanStack Router errors.
 */
export function MenuItemLink({ item, pathname, className = '', renderChildren, current, glide }: MenuItemLinkProps) {
    const placeholder = isPlaceholderLink(item.link);
    // Hash-only or empty links (used as parent-only placeholders) are never active
    const isActive = !placeholder && (current ?? currentItemId([item], pathname) === item.id);
    const base = cn('rounded-md px-3 py-1.5 text-sm transition duration-fast ease-theme', className);
    const title = item.tooltip ?? undefined;

    // Placeholder links: render as span (no navigation) to avoid Link to="#" errors
    if (placeholder) {
        return (
            <span className={cn(base, 'text-muted-foreground')} title={title}>
                {renderChildren ?? item.name}
            </span>
        );
    }

    const look = isActive
        ? glide
            ? 'text-accent-foreground font-medium'
            : 'bg-accent text-accent-foreground font-medium'
        : glide
          ? 'text-muted-foreground hover:text-foreground'
          : 'text-muted-foreground hover:bg-secondary hover:text-foreground';
    const shared = {
        className: cn(base, look),
        title,
        'aria-current': isActive ? ('page' as const) : undefined,
        'data-glide-item': glide ? '' : undefined,
    };

    if (item.newTab) {
        return (
            <a href={item.link} target="_blank" rel="noopener noreferrer" {...shared}>
                {renderChildren ?? item.name}
            </a>
        );
    }

    return (
        // The router marks "/" current on every page unless the match is exact
        <Link to={item.link} activeOptions={{ exact: true }} {...shared}>
            {renderChildren ?? item.name}
        </Link>
    );
}

/** What a row in a list or a panel says: its picture, its name, whether it leaves this tab, and one line about it. */
export function MenuItemBody({ item, strong }: { item: MenuItemDto; strong?: boolean }) {
    return (
        <span className="flex min-w-0 flex-1 items-start gap-2.5">
            <MenuItemImage
                image={item.image}
                className="mt-px size-[1.125rem] shrink-0 rounded-[0.25rem] object-cover"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
                <span
                    className={`flex items-center gap-1.5 leading-snug ${strong ? 'font-medium text-foreground' : ''}`}
                >
                    <span className="min-w-0 break-words">{item.name}</span>
                    {item.newTab && <NewTab />}
                </span>
                {item.description && (
                    <span className="text-pretty text-[0.8125rem] font-normal leading-snug text-muted-foreground">
                        {item.description}
                    </span>
                )}
            </span>
        </span>
    );
}
