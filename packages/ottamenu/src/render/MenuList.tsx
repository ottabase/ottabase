// ---------------------------------------------------------------------------
// Ottamenu – the rows inside a panel: a list, however deep it goes
// ---------------------------------------------------------------------------

import type { MenuItemTreeNode } from '../treeUtils';
import { isPlaceholderLink } from '../treeUtils';
import { MenuItemBody, MenuItemLink } from './MenuItemLink';

export interface MenuListProps {
    nodes: MenuItemTreeNode[];
    current: string | null;
    pathname: string;
    depth?: number;
    strong?: boolean;
}

export const ROW = 'flex w-full items-start gap-2.5 rounded-sm px-2.5 py-2 text-left';

/** Nested rows under each other, each level behind a hairline. A parent with no address of its own is a heading. */
export function MenuList({ nodes, current, pathname, depth = 0, strong }: MenuListProps) {
    return (
        <ul data-menu-column="" className={depth > 0 ? 'mb-1 ml-[1.125rem] border-l pl-2' : 'flex flex-col'}>
            {nodes.map(({ item, children }) => (
                <li key={item.id}>
                    {children.length > 0 && isPlaceholderLink(item.link) ? (
                        <span className="block px-2.5 pb-1 pt-2.5 text-[0.8125rem] font-medium text-foreground">
                            {item.name}
                        </span>
                    ) : (
                        <MenuItemLink
                            item={item}
                            pathname={pathname}
                            current={item.id === current}
                            glide
                            className={ROW}
                            renderChildren={<MenuItemBody item={item} strong={strong} />}
                        />
                    )}
                    {children.length > 0 && (
                        <MenuList nodes={children} current={current} pathname={pathname} depth={depth + 1} />
                    )}
                </li>
            ))}
        </ul>
    );
}

/**
 * The parent's own page, first in its panel: pressing the parent opens the panel, so this is the only way to it. Nothing
 * when the parent has no address.
 */
export function OwnPage({
    node,
    current,
    pathname,
}: {
    node: MenuItemTreeNode;
    current: string | null;
    pathname: string;
}) {
    if (isPlaceholderLink(node.item.link)) return null;
    return (
        <div className="mb-1 border-b pb-1">
            <MenuItemLink
                item={node.item}
                pathname={pathname}
                current={node.item.id === current}
                glide
                className={ROW}
                renderChildren={<MenuItemBody item={node.item} strong />}
            />
        </div>
    );
}
