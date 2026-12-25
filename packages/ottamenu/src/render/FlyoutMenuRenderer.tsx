// ---------------------------------------------------------------------------
// Ottamenu – Flyout: one line of links; levels open beside each other
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { buildItemTree, currentItemId, isPlaceholderLink, type MenuItemTreeNode } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { MenuBar } from './MenuBar';
import { MenuCascade } from './MenuCascade';

export interface FlyoutMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    moreLabel?: string;
    label?: string;
}

/** The parent's own page leads its first column, as it does in the columns after it. */
const withOwnPage = (node: MenuItemTreeNode): MenuItemTreeNode[] =>
    isPlaceholderLink(node.item.link) ? node.children : [{ item: node.item, children: [] }, ...node.children];

/**
 * A horizontal bar for menus that go deep: resting on an item shows its children in the next column, as far down as the
 * menu goes. Where two columns do not fit, one takes the place of the other, with a way back.
 */
export function FlyoutMenuRenderer({ items, pathname, moreLabel, label }: FlyoutMenuRendererProps) {
    const tree = useMemo(() => buildItemTree(items), [items]);
    const current = useMemo(() => currentItemId(items, pathname), [items, pathname]);
    return (
        <MenuBar
            nodes={tree}
            current={current}
            pathname={pathname}
            moreLabel={moreLabel}
            label={label}
            panel={(node, room) => (
                <MenuCascade nodes={withOwnPage(node)} current={current} pathname={pathname} room={room} />
            )}
        />
    );
}
