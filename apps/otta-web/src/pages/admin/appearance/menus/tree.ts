import { buildItemTree, isPlaceholderLink, type MenuItemDto, type MenuItemTreeNode } from '@ottabase/ottamenu';

/** The server's own limit. */
export const MAX_ITEMS = 100;

export interface TreeRow {
    item: MenuItemDto;
    depth: number;
    parentId: string | null;
    hasChildren: boolean;
}

/** The menu as one list of rows, in the order it reads. */
export function flatten(items: MenuItemDto[]): TreeRow[] {
    const rows: TreeRow[] = [];
    const walk = (nodes: MenuItemTreeNode[], depth: number, parentId: string | null) => {
        for (const { item, children } of nodes) {
            rows.push({ item, depth, parentId, hasChildren: children.length > 0 });
            walk(children, depth + 1, item.id);
        }
    };
    walk(buildItemTree(items), 0, null);
    return rows;
}

/** An item and everything under it. */
export function branchIds(items: MenuItemDto[], id: string): Set<string> {
    const branch = new Set([id]);
    for (const row of flatten(items)) if (row.parentId && branch.has(row.parentId)) branch.add(row.item.id);
    return branch;
}

/** Number every group of siblings from 0 in the order the rows stand, so the order is said and not left to a tie. */
function renumber(rows: TreeRow[], groups: Set<string | null>): MenuItemDto[] {
    const next = new Map<string | null, number>();
    return rows.map(({ item, parentId }) => {
        const index = next.get(parentId) ?? 0;
        next.set(parentId, index + 1);
        const placed = (item.parentId ?? null) === parentId ? item : { ...item, parentId };
        return groups.has(parentId) && placed.sortOrder !== index ? { ...placed, sortOrder: index } : placed;
    });
}

export interface Landing {
    parentId: string | null;
    depth: number;
    /** Which row of the rest it goes before. */
    gap: number;
}

/**
 * Where something dropped in the gap before row `gap` would land. `wanted` is how far to the right it is held; the rows
 * around the gap say how far it can go: at most one step into the row above, at least as far as the row below.
 */
export function landing(rest: TreeRow[], gap: number, wanted: number): Landing {
    const above = rest[gap - 1];
    const below = rest[gap];
    const depth = Math.max(below?.depth ?? 0, Math.min(wanted, above ? above.depth + 1 : 0));
    if (!above || depth === 0) return { parentId: null, depth: 0, gap };
    if (depth === above.depth + 1) return { parentId: above.item.id, depth, gap };
    // Climb from the row above until its level: they are siblings
    const byId = new Map(rest.map((row) => [row.item.id, row]));
    let sibling: TreeRow | undefined = above;
    while (sibling && sibling.depth > depth) sibling = sibling.parentId ? byId.get(sibling.parentId) : undefined;
    return { parentId: sibling?.parentId ?? null, depth, gap };
}

/** Move an item, with everything under it. */
export function moveTo(items: MenuItemDto[], id: string, to: Landing): MenuItemDto[] {
    const rows = flatten(items);
    const branch = branchIds(items, id);
    const moving = rows.filter((row) => branch.has(row.item.id));
    const rest = rows.filter((row) => !branch.has(row.item.id));
    const from = moving[0]?.parentId ?? null;
    moving[0] = { ...moving[0], parentId: to.parentId };
    return renumber([...rest.slice(0, to.gap), ...moving, ...rest.slice(to.gap)], new Set([from, to.parentId]));
}

export type Nudge = 'up' | 'down' | 'in' | 'out';

/** One step with the keyboard: past a sibling, into the one above, or out to its parent's level. Null: it cannot. */
export function nudge(items: MenuItemDto[], id: string, way: Nudge): MenuItemDto[] | null {
    const rows = flatten(items);
    const branch = branchIds(items, id);
    const at = rows.find((row) => row.item.id === id);
    if (!at) return null;
    const rest = rows.filter((row) => !branch.has(row.item.id));
    const siblings = rows.filter((row) => row.parentId === at.parentId);
    const index = siblings.indexOf(at);
    const before = siblings[index - 1];
    const after = siblings[index + 1];
    /** The gap just past a row and all that is under it. */
    const past = (row: TreeRow) => {
        const under = branchIds(items, row.item.id);
        return rest.reduce((gap, other, position) => (under.has(other.item.id) ? position + 1 : gap), 0);
    };
    const gapOf = (row: TreeRow) => rest.findIndex((other) => other.item.id === row.item.id);

    if (way === 'up') {
        return before ? moveTo(items, id, { parentId: at.parentId, depth: at.depth, gap: gapOf(before) }) : null;
    }
    if (way === 'down') {
        return after ? moveTo(items, id, { parentId: at.parentId, depth: at.depth, gap: past(after) }) : null;
    }
    if (way === 'in') {
        return before ? moveTo(items, id, { parentId: before.item.id, depth: at.depth + 1, gap: past(before) }) : null;
    }
    const parent = rows.find((row) => row.item.id === at.parentId);
    return parent ? moveTo(items, id, { parentId: parent.parentId, depth: parent.depth, gap: past(parent) }) : null;
}

let made = 0;
export const isNew = (id: string) => id.startsWith('new-');

/** A blank item: last under `parentId`, or right after `afterId`. */
export function addItem(
    items: MenuItemDto[],
    menuId: string,
    where: { parentId: string | null; afterId?: string },
): { items: MenuItemDto[]; id: string } {
    const id = `new-${(made += 1)}`;
    const blank: MenuItemDto = {
        id,
        menuId,
        parentId: where.parentId,
        name: '',
        link: '',
        newTab: false,
        authRequired: false,
        description: null,
        tooltip: null,
        image: null,
        sortOrder:
            Math.max(
                -1,
                ...items
                    .filter((item) => (item.parentId ?? null) === where.parentId)
                    .map((item) => item.sortOrder ?? 0),
            ) + 1,
    };
    let next = [...items, blank];
    if (where.afterId) {
        // From the end of its group up to the place right under the row it was made from
        for (;;) {
            const group = flatten(next).filter((row) => row.parentId === where.parentId);
            const at = group.findIndex((row) => row.item.id === id);
            if (at <= 0 || group[at - 1].item.id === where.afterId) break;
            const moved = nudge(next, id, 'up');
            if (!moved) break;
            next = moved;
        }
    }
    return { items: next, id };
}

export const removeItem = (items: MenuItemDto[], id: string): MenuItemDto[] => {
    const branch = branchIds(items, id);
    return items.filter((item) => !branch.has(item.id));
};

/** The members-only item a visitor would have to get past to see this one; the item itself when it is one. */
export function closedBy(items: MenuItemDto[], id: string): MenuItemDto | null {
    const byId = new Map(items.map((item) => [item.id, item]));
    const seen = new Set<string>();
    for (let at = byId.get(id); at && !seen.has(at.id); at = at.parentId ? byId.get(at.parentId) : undefined) {
        if (at.authRequired) return at;
        seen.add(at.id);
    }
    return null;
}

/** What is wrong with an item, or null. `stops` is a reason not to save. */
export function problemOf(item: MenuItemDto, hasChildren: boolean): { text: string; stops: boolean } | null {
    if (!item.name.trim()) return { text: 'Give it a name.', stops: true };
    const link = item.link.trim();
    if (isPlaceholderLink(link)) {
        if (hasChildren) return null;
        return link
            ? { text: 'It has no address and nothing under it, so it does nothing.', stops: false }
            : { text: 'It has no address yet, so it goes to the home page.', stops: false };
    }
    if (!/^(\/|#|[a-z][\w+.-]*:)/i.test(link)) {
        return {
            text: 'Start the address with a slash for a page here, or with https:// for one elsewhere.',
            stops: false,
        };
    }
    return null;
}

const FIELDS = [
    'parentId',
    'name',
    'link',
    'newTab',
    'authRequired',
    'description',
    'image',
    'tooltip',
    'sortOrder',
] as const;
const CONTENT = FIELDS.filter((field) => field !== 'parentId' && field !== 'sortOrder');

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What of an item goes to the server. An address left empty is a label when it holds others, else the home page. */
const clean = (item: MenuItemDto, hasChildren: boolean): MenuItemDto => ({
    ...item,
    name: item.name.trim(),
    link: item.link.trim() || (hasChildren ? '#' : '/'),
    description: item.description?.trim() || null,
    tooltip: item.tooltip?.trim() || null,
});

export type SaveStep =
    | { do: 'create'; item: MenuItemDto }
    | { do: 'update'; id: string; change: Partial<MenuItemDto> }
    | { do: 'delete'; id: string };

/**
 * The requests that turn the saved menu into the one on screen. New items first and parents before children, since a
 * moved item may now be under one; then what changed, only the fields that did; deletes last and children first, when
 * nothing that stays is under them any more.
 */
export function planSave(saved: MenuItemDto[], draft: MenuItemDto[]): SaveStep[] {
    const rows = flatten(draft).map((row) => ({ ...row, item: clean(row.item, row.hasChildren) }));
    // Both sides tidied the same way, so nothing counts as a change that nobody made
    const before = new Map(flatten(saved).map((row) => [row.item.id, clean(row.item, row.hasChildren)]));
    const kept = new Set(draft.map((item) => item.id));
    const creates: SaveStep[] = [];
    const updates: SaveStep[] = [];
    for (const { item } of rows) {
        const old = before.get(item.id);
        if (!old) {
            creates.push({ do: 'create', item });
            continue;
        }
        const change = Object.fromEntries(
            FIELDS.filter((field) => !same(old[field], item[field])).map((field) => [field, item[field] ?? null]),
        );
        if (Object.keys(change).length) updates.push({ do: 'update', id: item.id, change });
    }
    const deletes: SaveStep[] = flatten(saved)
        .reverse()
        .filter((row) => !kept.has(row.item.id))
        .map((row) => ({ do: 'delete', id: row.item.id }));
    return [...creates, ...updates, ...deletes];
}

/** The same, in words for the save bar: "2 new items", "1 changed", "the order". */
export function sayMenuChanges(saved: MenuItemDto[], draft: MenuItemDto[]): string[] {
    const plan = planSave(saved, draft);
    const count = (kind: SaveStep['do']) => plan.filter((step) => step.do === kind).length;
    const updates = plan.filter((step) => step.do === 'update');
    const edited = updates.filter((step) => CONTENT.some((field) => field in step.change)).length;
    const moved = updates.some((step) => 'parentId' in step.change || 'sortOrder' in step.change);
    const said: string[] = [];
    const say = (number: number, what: string) =>
        number > 0 && said.push(`${number} ${what}${said.length ? '' : number === 1 ? ' item' : ' items'}`);
    say(count('create'), 'new');
    say(edited, 'changed');
    say(count('delete'), 'deleted');
    if (moved) said.push('the order');
    return said;
}

export function slugOf(name: string): string {
    return name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
