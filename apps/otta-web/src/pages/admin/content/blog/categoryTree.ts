/** Categories as the tree they are: each under its parent, siblings in their own order. */
export interface TreeItem {
    id: string;
    name: string;
    parentId: string | null;
    sortOrder: number | null;
}

export type Branch<T extends TreeItem> = T & { children: Branch<T>[] };

/** A category whose parent is gone, or that sits in a loop of parents, stands at the root rather than vanishing. */
export function buildTree<T extends TreeItem>(items: T[]): Branch<T>[] {
    const byId = new Map(items.map((item) => [item.id, { ...item, children: [] as Branch<T>[] } as Branch<T>]));
    const loops = (item: T): boolean => {
        const seen = new Set<string>([item.id]);
        for (let at = item.parentId; at; at = byId.get(at)?.parentId ?? null) {
            if (seen.has(at)) return true;
            seen.add(at);
        }
        return false;
    };
    const roots: Branch<T>[] = [];
    for (const item of items) {
        const node = byId.get(item.id)!;
        const parent = item.parentId ? byId.get(item.parentId) : undefined;
        (parent && !loops(item) ? parent.children : roots).push(node);
    }
    const sort = (nodes: Branch<T>[]) => {
        nodes.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
        nodes.forEach((node) => sort(node.children));
    };
    sort(roots);
    return roots;
}

/** Everything under a category, itself included: none of these can be its parent. */
export function withDescendants<T extends TreeItem>(items: T[], id: string): Set<string> {
    const found = new Set([id]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const item of items) {
            if (!item.parentId || found.has(item.id) || !found.has(item.parentId)) continue;
            found.add(item.id);
            grew = true;
        }
    }
    return found;
}

/** The categories that match, with the parents that lead to them. */
export function pruneTree<T extends TreeItem>(nodes: Branch<T>[], matches: (node: T) => boolean): Branch<T>[] {
    return nodes.flatMap((node) => {
        const children = pruneTree(node.children, matches);
        return matches(node) || children.length > 0 ? [{ ...node, children }] : [];
    });
}
