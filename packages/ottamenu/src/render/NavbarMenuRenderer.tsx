// ---------------------------------------------------------------------------
// Ottamenu – Navbar: one line of links; an item with children opens a list
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { buildItemTree, currentItemId } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { MenuBar } from './MenuBar';
import { MenuList, OwnPage } from './MenuList';
import { GlideList } from './GlideList';

export interface NavbarMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    /** When true, renders everything in the page instead of behind a press. Useful for previews. */
    expanded?: boolean;
    moreLabel?: string;
    label?: string;
}

/**
 * A horizontal bar for a header. Items that do not fit are under "More". An item with children opens one column that
 * holds every level under it, with the item's own page first.
 */
export function NavbarMenuRenderer({ items, pathname, expanded = false, moreLabel, label }: NavbarMenuRendererProps) {
    const tree = useMemo(() => buildItemTree(items), [items]);
    const current = useMemo(() => currentItemId(items, pathname), [items, pathname]);

    if (expanded) {
        return (
            <GlideList as="nav" label={label}>
                <MenuList nodes={tree} current={current} pathname={pathname} strong />
            </GlideList>
        );
    }
    return (
        <MenuBar
            nodes={tree}
            current={current}
            pathname={pathname}
            moreLabel={moreLabel}
            label={label}
            panel={(node) => (
                <GlideList className="min-w-52 max-w-72 p-1.5">
                    <OwnPage node={node} current={current} pathname={pathname} />
                    <MenuList nodes={node.children} current={current} pathname={pathname} />
                </GlideList>
            )}
        />
    );
}
