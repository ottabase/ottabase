// ---------------------------------------------------------------------------
// Ottamenu – Footer: the top level on one line that wraps
// Children are ignored: a footer menu is single-level by design.
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { buildItemTree, currentItemId } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { MenuItemLink } from './MenuItemLink';
import { NewTab } from './icons';

export interface FooterMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    label?: string;
}

/** Quiet links in a row. Only the top level shows; use the sidebar or mega menu for a hierarchy. */
export function FooterMenuRenderer({ items, pathname, label }: FooterMenuRendererProps) {
    // Build tree only to get sorted top-level items
    const tree = useMemo(() => buildItemTree(items), [items]);
    // Judged among what shows: on a page whose own item is deeper, the top-level one above it stands in
    const current = useMemo(
        () =>
            currentItemId(
                tree.map((node) => node.item),
                pathname,
            ),
        [tree, pathname],
    );
    return (
        <nav aria-label={label} className="flex flex-wrap items-center gap-x-6 gap-y-1">
            {tree.map(({ item }) => (
                <MenuItemLink
                    key={item.id}
                    item={item}
                    pathname={pathname}
                    current={item.id === current}
                    glide
                    className="group/foot !px-0"
                    renderChildren={
                        <span className="inline-flex items-center gap-1.5">
                            <span className="link-line">{item.name}</span>
                            {item.newTab && <NewTab />}
                        </span>
                    }
                />
            ))}
        </nav>
    );
}
