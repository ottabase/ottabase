// ---------------------------------------------------------------------------
// Ottamenu – Build tree from flat menu items (pure function, no ORM)
// ---------------------------------------------------------------------------

import type { MenuItemDto } from './types';

export interface MenuItemTreeNode {
    item: MenuItemDto;
    children: MenuItemTreeNode[];
}

/**
 * Build a tree from flat menu items.
 * Items with parentId=null are roots; children are nested by parentId.
 * Siblings sorted by sortOrder.
 * Orphaned items (parentId points to non-existent) and items in cycles are treated as roots.
 */
export function buildItemTree(items: MenuItemDto[]): MenuItemTreeNode[] {
    if (!items?.length) return [];

    const byId = new Map<string, MenuItemDto>();
    for (const it of items) byId.set(it.id, it);

    /** Detect if parentId chain from item leads back to item (cycle) */
    function isInCycle(itemId: string): boolean {
        const seen = new Set<string>();
        let id: string | null = itemId;
        while (id) {
            if (seen.has(id)) return true;
            seen.add(id);
            const item = byId.get(id);
            id = item?.parentId ?? null;
        }
        return false;
    }

    const byParent = new Map<string | null, MenuItemDto[]>();
    for (const it of items) {
        const pid = it.parentId ?? null;
        const parentExists = pid !== null && byId.has(pid);
        const wouldCycle = parentExists && isInCycle(it.id);
        const effectiveParent = parentExists && !wouldCycle ? pid : null;
        const arr = byParent.get(effectiveParent) ?? [];
        arr.push(it);
        byParent.set(effectiveParent, arr);
    }
    // Sort each group by sortOrder, then by name for stable ordering when tied
    for (const arr of byParent.values()) {
        arr.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''));
    }

    function build(parentId: string | null): MenuItemTreeNode[] {
        const list = byParent.get(parentId) ?? [];
        return list.map((item) => ({
            item,
            children: build(item.id),
        }));
    }

    const roots = build(null);
    // If no roots (e.g. all in cycles), treat all items as roots to avoid empty output
    if (roots.length === 0) {
        return items.map((item) => ({ item, children: [] }));
    }
    return roots;
}

/** A menu item that is only a label: no address, or a bare "#". */
export const isPlaceholderLink = (link: string | null | undefined): boolean =>
    !link || !link.trim() || link.trim() === '#';

/**
 * The items a visitor may see. A members-only item takes everything under it along: its children must not turn up at the
 * top of the menu because their parent is hidden.
 */
export function visibleItems<T extends MenuItemDto>(items: T[], isAuthenticated: boolean): T[] {
    if (isAuthenticated) return items;
    const byId = new Map(items.map((item) => [item.id, item]));
    const hidden = (item: T): boolean => {
        const seen = new Set<string>();
        for (
            let at: T | undefined = item;
            at && !seen.has(at.id);
            at = at.parentId ? byId.get(at.parentId) : undefined
        ) {
            if (at.authRequired) return true;
            seen.add(at.id);
        }
        return false;
    };
    return items.filter((item) => !hidden(item));
}

const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

/**
 * The one item that stands for the page you are on: its own link, else the closest one above it. `/docs/api` marks
 * "API" when the menu has it and "Docs" when it does not, never both.
 */
export function currentItemId(items: MenuItemDto[], pathname: string): string | null {
    const path = trim(pathname);
    let best: { id: string; length: number } | null = null;
    for (const item of items) {
        if (isPlaceholderLink(item.link)) continue;
        const link = trim(item.link.trim());
        if (link === path) return item.id;
        if (link !== '/' && path.startsWith(`${link}/`) && link.length > (best?.length ?? 0)) {
            best = { id: item.id, length: link.length };
        }
    }
    return best?.id ?? null;
}

/** True when `id` is this node or anywhere under it. */
export const holdsItem = (node: MenuItemTreeNode, id: string | null): boolean =>
    id !== null && (node.item.id === id || node.children.some((child) => holdsItem(child, id)));
