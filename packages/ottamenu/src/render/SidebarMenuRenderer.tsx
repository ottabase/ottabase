// ---------------------------------------------------------------------------
// Ottamenu – Sidebar: links under each other, as deep as the menu goes
// ---------------------------------------------------------------------------

import { useMemo, useState } from 'react';
import { buildItemTree, currentItemId, holdsItem, isPlaceholderLink, type MenuItemTreeNode } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { GlideList } from './GlideList';
import { ChevronRight, NewTab } from './icons';
import { MenuItemImage } from './MenuItemImage';
import { MenuItemLink } from './MenuItemLink';

export interface SidebarMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    label?: string;
}

/** A menu this short shows all of itself; a longer one opens at the branch you are in. */
const SHORT = 12;

const ROW = 'flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-sm font-medium';

/**
 * A vertical list for a side or a drawer, with one marker sliding between its rows. Groups fold, and the one that holds
 * the current page is open.
 */
export function SidebarMenuRenderer({ items, pathname, label }: SidebarMenuRendererProps) {
    const tree = useMemo(() => buildItemTree(items), [items]);
    const current = useMemo(() => currentItemId(items, pathname), [items, pathname]);
    // Only what someone folded or opened themselves; everything else follows the page
    const [chosen, setChosen] = useState<Record<string, boolean>>({});
    const isOpen = (node: MenuItemTreeNode) =>
        chosen[node.item.id] ?? (items.length <= SHORT || node.children.some((child) => holdsItem(child, current)));

    const branch = (nodes: MenuItemTreeNode[], depth: number) => (
        <ul
            className={
                depth > 0 ? 'ml-[1.375rem] flex flex-col gap-0.5 border-l pb-1 pl-2 pt-0.5' : 'flex flex-col gap-0.5'
            }
        >
            {nodes.map((node) => {
                const { item, children } = node;
                const open = isOpen(node);
                const toggle = () => setChosen((now) => ({ ...now, [item.id]: !open }));
                const body = (
                    <>
                        <MenuItemImage image={item.image} className="size-4 shrink-0 rounded-[0.25rem] object-cover" />
                        <span className="min-w-0 flex-1 break-words leading-snug">{item.name}</span>
                        {item.newTab && <NewTab />}
                    </>
                );
                if (!children.length) {
                    return (
                        <li key={item.id}>
                            <MenuItemLink
                                item={item}
                                pathname={pathname}
                                current={item.id === current}
                                glide
                                className={ROW}
                                renderChildren={body}
                            />
                        </li>
                    );
                }
                const chevron = (
                    <ChevronRight
                        className={`size-4 text-faint-foreground transition-transform duration-normal ease-theme ${open ? 'rotate-90' : ''}`}
                    />
                );
                // While it is folded, the row stands in for the page inside it
                const active = !open && holdsItem(node, current);
                return (
                    <li key={item.id}>
                        {isPlaceholderLink(item.link) ? (
                            <button
                                type="button"
                                data-glide-item=""
                                data-glide-active={active || undefined}
                                aria-expanded={open}
                                title={item.tooltip ?? undefined}
                                onClick={toggle}
                                className={`${ROW} text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-expanded:text-foreground data-[glide-active=true]:text-accent-foreground`}
                            >
                                {body}
                                {chevron}
                            </button>
                        ) : (
                            <div className="relative flex">
                                <MenuItemLink
                                    item={item}
                                    pathname={pathname}
                                    current={item.id === current || active}
                                    glide
                                    className={`${ROW} pr-10`}
                                    renderChildren={body}
                                />
                                <button
                                    type="button"
                                    aria-label={item.name}
                                    aria-expanded={open}
                                    onClick={toggle}
                                    className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-md hover:text-foreground"
                                >
                                    {chevron}
                                </button>
                            </div>
                        )}
                        {/* 0fr to 1fr: the height animates without measuring it */}
                        <div
                            inert={!open}
                            className={`grid transition-[grid-template-rows,opacity] duration-normal ease-theme ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
                        >
                            <div className="min-h-0 overflow-hidden">{branch(children, depth + 1)}</div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );

    return (
        <GlideList as="nav" variant="rail" label={label} className="w-full min-w-0">
            {branch(tree, 0)}
        </GlideList>
    );
}
