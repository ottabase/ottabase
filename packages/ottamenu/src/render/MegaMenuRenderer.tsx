// ---------------------------------------------------------------------------
// Ottamenu – Mega: one line of items; each opens its children as columns
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { buildItemTree, currentItemId, isPlaceholderLink, type MenuItemTreeNode } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { GlideList } from './GlideList';
import { MenuBar } from './MenuBar';
import { MenuItemImage } from './MenuItemImage';
import { MenuItemLink } from './MenuItemLink';
import { MenuList, OwnPage } from './MenuList';

export interface MegaMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    /** When true, renders all panels in the page instead of behind a press. Useful for previews. */
    expanded?: boolean;
    moreLabel?: string;
    label?: string;
}

/** Children in columns: one for each that has children, and one before them for the rest, so no link is left out. */
function columnsOf(node: MenuItemTreeNode): Array<{ head: MenuItemTreeNode | null; nodes: MenuItemTreeNode[] }> {
    const single = node.children.filter((child) => child.children.length === 0);
    const groups = node.children.filter((child) => child.children.length > 0);
    return [
        ...(single.length ? [{ head: null, nodes: single }] : []),
        ...groups.map((group) => ({ head: group, nodes: group.children })),
    ];
}

function MegaPanel({ node, current, pathname }: { node: MenuItemTreeNode; current: string | null; pathname: string }) {
    const columns = columnsOf(node);
    return (
        <GlideList className="p-2">
            <OwnPage node={node} current={current} pathname={pathname} />
            <div className="flex flex-wrap gap-x-3 gap-y-4 pt-1">
                {columns.map((column) => (
                    <div key={column.head?.item.id ?? 'rest'} data-level="0" className="flex w-60 min-w-0 flex-col">
                        {column.head && <ColumnHead node={column.head} current={current} pathname={pathname} />}
                        <MenuList nodes={column.nodes} current={current} pathname={pathname} strong />
                    </div>
                ))}
            </div>
        </GlideList>
    );
}

/** A column's name. It is a link when the item has a page of its own. */
function ColumnHead({ node, current, pathname }: { node: MenuItemTreeNode; current: string | null; pathname: string }) {
    const name = (
        <span className="flex items-center gap-2">
            <MenuItemImage image={node.item.image} className="size-4 shrink-0 rounded-[0.25rem] object-cover" />
            {node.item.name}
        </span>
    );
    const look = 'block rounded-sm px-2.5 py-1.5 text-[0.8125rem] font-medium';
    if (isPlaceholderLink(node.item.link)) return <span className={`${look} text-muted-foreground`}>{name}</span>;
    return (
        <MenuItemLink
            item={node.item}
            pathname={pathname}
            current={node.item.id === current}
            glide
            className={look}
            renderChildren={name}
        />
    );
}

/**
 * A horizontal bar with room to explain: the first level is the bar, the second the columns, the third the links in
 * them, with pictures and a line about each. Deeper levels are listed under their parent.
 */
export function MegaMenuRenderer({ items, pathname, expanded = false, moreLabel, label }: MegaMenuRendererProps) {
    const tree = useMemo(() => buildItemTree(items), [items]);
    const current = useMemo(() => currentItemId(items, pathname), [items, pathname]);

    if (expanded) {
        return (
            <nav aria-label={label} className="flex flex-col gap-5">
                {tree.map((node) =>
                    node.children.length > 0 ? (
                        <div key={node.item.id} className="flex flex-col gap-1.5">
                            {isPlaceholderLink(node.item.link) && (
                                <span className="text-sm font-medium">{node.item.name}</span>
                            )}
                            <div className="rounded-lg border bg-popover">
                                <MegaPanel node={node} current={current} pathname={pathname} />
                            </div>
                        </div>
                    ) : (
                        <MenuItemLink
                            key={node.item.id}
                            item={node.item}
                            pathname={pathname}
                            current={node.item.id === current}
                        />
                    ),
                )}
            </nav>
        );
    }
    return (
        <MenuBar
            nodes={tree}
            current={current}
            pathname={pathname}
            moreLabel={moreLabel}
            label={label}
            panel={(node) => <MegaPanel node={node} current={current} pathname={pathname} />}
        />
    );
}
