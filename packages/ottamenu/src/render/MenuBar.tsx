// ---------------------------------------------------------------------------
// Ottamenu – the bar that navbar, mega and flyout share
//
// One line of items with one marker sliding between them. What does not fit is under "More". Items with children open
// one panel, and it is the same panel for all of them: going from one to the next moves and resizes it. The panel hangs
// from the bar and not from its item, because the list of items clips.
// ---------------------------------------------------------------------------

import { GlideMarker, OverflowList, useClickOutside, useGlide } from '@ottabase/ui';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { holdsItem, type MenuItemTreeNode } from '../treeUtils';
import { ChevronDown } from './icons';
import { MenuCascade } from './MenuCascade';
import { MenuItemImage } from './MenuItemImage';
import { MenuItemLink } from './MenuItemLink';

const MORE = '__more__';
/** Resting on an item opens it, but passing over it does not. */
const OPEN_AFTER = 90;
/** Time to cross the gap, or to come back after slipping off. */
const CLOSE_AFTER = 180;
const EDGE = 12;

const ITEM =
    'inline-flex h-9 max-w-64 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium md:h-8';

interface Open {
    id: string;
    /** Opened with a press or a key, so leaving with the pointer does not close it. */
    pinned: boolean;
    /** What "More" holds at the moment it was opened. */
    folded: MenuItemTreeNode[];
}

export interface MenuBarProps {
    nodes: MenuItemTreeNode[];
    current: string | null;
    pathname: string;
    /** What opens under an item. `room` is how wide it may get. */
    panel: (node: MenuItemTreeNode, room: number) => ReactNode;
    moreLabel?: string;
    label?: string;
}

/** The box the panel has to stay in: the window, or the nearest ancestor that clips. */
function bounds(node: HTMLElement): { left: number; right: number; bottom: number } {
    const clientWidth = document.documentElement.clientWidth || window.innerWidth;
    const clientHeight = document.documentElement.clientHeight || window.innerHeight;
    for (let at = node.parentElement; at && at !== document.body; at = at.parentElement) {
        if (/hidden|clip|auto|scroll/.test(getComputedStyle(at).overflowX)) {
            const box = at.getBoundingClientRect();
            return {
                left: Math.max(0, box.left),
                right: Math.min(clientWidth, box.right),
                bottom: Math.min(clientHeight, box.bottom),
            };
        }
    }
    return { left: 0, right: clientWidth, bottom: clientHeight };
}

export function MenuBar({ nodes, current, pathname, panel, moreLabel = 'More', label }: MenuBarProps) {
    const root = useRef<HTMLElement>(null);
    // The marker is the bar's alone: a panel has one of its own
    const bar = useGlide<HTMLDivElement>();
    const panelId = useId();
    const inner = useRef<HTMLDivElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const [open, setOpen] = useState<Open | null>(null);
    // The panel keeps what it showed while it fades out
    const [last, setLast] = useState<Open | null>(null);
    const [box, setBox] = useState({ left: 0, width: 0, height: 0, room: 960, tall: 544, moving: false });

    const show = useCallback((next: Open) => {
        clearTimeout(timer.current);
        setOpen(next);
        setLast(next);
    }, []);
    const close = useCallback(() => {
        clearTimeout(timer.current);
        setOpen(null);
    }, []);
    useClickOutside(root, close, open !== null);
    useEffect(() => close, [pathname, close]);
    useEffect(() => () => clearTimeout(timer.current), []);

    const triggerOf = useCallback(
        (id: string) =>
            [...(root.current?.querySelectorAll<HTMLElement>('[data-menu-trigger]') ?? [])].find(
                // The row that measures what fits holds a copy of every item
                (node) => node.dataset.menuTrigger === id && !node.closest('[inert]'),
            ),
        [root],
    );
    const intoPanel = useCallback(() => {
        requestAnimationFrame(() => inner.current?.querySelector<HTMLElement>('a, button')?.focus());
    }, []);

    // Where the panel hangs, and how big it is: its content decides, the window limits
    const wasOpen = useRef(false);
    const openId = open?.id;
    useLayoutEffect(() => {
        if (!openId) {
            wasOpen.current = false;
            return;
        }
        const nav = root.current;
        const content = inner.current;
        const trigger = triggerOf(openId);
        if (!nav || !content || !trigger) return;
        const moving = wasOpen.current;
        wasOpen.current = true;
        const place = () => {
            const limit = bounds(nav);
            const room = limit.right - limit.left - EDGE * 2;
            const width = Math.min(content.offsetWidth, room);
            // The panel's text lines up with the item's: 12px of padding there, 16 here
            const wanted = trigger.getBoundingClientRect().left - 4;
            const at = nav.getBoundingClientRect();
            const left = Math.max(limit.left + EDGE, Math.min(wanted, limit.right - EDGE - width));
            setBox({
                left: left - at.left,
                width,
                height: content.offsetHeight,
                room,
                // Never so short that it cannot be used, even at the foot of a window
                tall: Math.max(200, Math.min(544, limit.bottom - at.bottom - 8 - EDGE)),
                moving,
            });
        };
        place();
        if (typeof ResizeObserver === 'undefined') return;
        const watch = new ResizeObserver(place);
        watch.observe(content);
        return () => watch.disconnect();
    }, [openId, root, triggerOf]);
    // Another width folds other items: whatever was open may not be there any more
    useEffect(() => {
        const width = { now: window.innerWidth };
        const onResize = () => {
            if (window.innerWidth !== width.now) close();
            width.now = window.innerWidth;
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [close]);

    const trigger = (id: string, name: ReactNode, active: boolean, folded: MenuItemTreeNode[] = []) => {
        const isOpen = openId === id;
        return (
            <button
                type="button"
                data-menu-trigger={id}
                data-glide-item=""
                data-glide-active={active || undefined}
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                onPointerEnter={(event) => {
                    // A finger "enters" just before it presses: opening here would make the press close it again
                    if (event.pointerType !== 'mouse') return;
                    clearTimeout(timer.current);
                    if (open?.pinned && isOpen) return;
                    const next = { id, folded, pinned: open?.pinned ?? false };
                    // Once one is open, the next one follows the pointer at once
                    if (open) show(next);
                    else timer.current = setTimeout(() => show(next), OPEN_AFTER);
                }}
                onClick={() => (isOpen && open?.pinned ? close() : show({ id, folded, pinned: true }))}
                onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey && isOpen)) {
                        event.preventDefault();
                        if (!isOpen) show({ id, folded, pinned: true });
                        intoPanel();
                    }
                }}
                className={`${ITEM} text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-expanded:text-foreground data-[glide-active=true]:text-accent-foreground`}
            >
                {name}
                <ChevronDown
                    className={`size-3.5 transition-transform duration-normal ease-theme ${isOpen ? 'rotate-180' : ''}`}
                />
            </button>
        );
    };

    const renderItem = (node: MenuItemTreeNode) => {
        const body = (
            <>
                <MenuItemImage image={node.item.image} className="size-4 shrink-0 rounded-[0.25rem] object-cover" />
                <span className="truncate" title={node.item.name.length > 28 ? node.item.name : undefined}>
                    {node.item.name}
                </span>
            </>
        );
        if (node.children.length > 0) return trigger(node.item.id, body, holdsItem(node, current));
        return (
            <MenuItemLink
                item={node.item}
                pathname={pathname}
                current={node.item.id === current}
                glide
                className={ITEM}
                renderChildren={body}
            />
        );
    };
    const renderOverflow = (folded: MenuItemTreeNode[]) =>
        trigger(
            MORE,
            moreLabel,
            folded.some((node) => holdsItem(node, current)),
            folded,
        );

    const shown = open ?? last;
    const shownNode = nodes.find((node) => node.item.id === shown?.id);

    return (
        <nav
            ref={root}
            aria-label={label}
            className="relative w-full min-w-0 flex-1"
            onPointerEnter={(event) => event.pointerType === 'mouse' && open && clearTimeout(timer.current)}
            onPointerLeave={(event) => {
                if (event.pointerType !== 'mouse') return;
                clearTimeout(timer.current);
                if (open && !open.pinned) timer.current = setTimeout(close, CLOSE_AFTER);
            }}
            onBlur={(event) => {
                const next = event.relatedTarget;
                if (open && next instanceof Node && !event.currentTarget.contains(next)) close();
            }}
            onKeyDown={(event) => {
                if (event.key === 'Escape' && open) {
                    event.stopPropagation();
                    const back = triggerOf(open.id);
                    close();
                    back?.focus();
                }
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                const target = event.target as HTMLElement;
                if (inner.current?.contains(target)) return;
                const items = [
                    ...event.currentTarget.querySelectorAll<HTMLElement>(
                        '[data-slot="overflow-list"] [data-glide-item]',
                    ),
                ].filter((item) => !item.closest('[inert]'));
                const at = items.indexOf(target);
                if (at < 0) return;
                event.preventDefault();
                items[(at + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length]?.focus();
            }}
        >
            <div ref={bar} className="relative isolate">
                <GlideMarker />
                {/* The padding is room for the focus ring, which the list would clip */}
                <OverflowList
                    items={nodes}
                    renderItem={renderItem}
                    renderOverflow={renderOverflow}
                    className="-m-1 gap-0.5 p-1"
                />
            </div>
            {shown && (
                <div
                    className="absolute top-full z-50 pt-2"
                    style={{ left: box.left, pointerEvents: open ? undefined : 'none' }}
                    inert={!open}
                >
                    <div
                        id={panelId}
                        data-slot="menu-panel"
                        data-state={open ? 'open' : 'closed'}
                        className={`overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg ease-theme data-[state=closed]:-translate-y-1 data-[state=closed]:opacity-0 ${
                            box.moving
                                ? 'transition-all duration-normal'
                                : 'transition-[opacity,transform] duration-normal'
                        }`}
                        // The border is outside what the content measures
                        style={box.width ? { width: box.width + 2, height: box.height + 2 } : undefined}
                        onClick={(event) => (event.target as HTMLElement).closest('a') && close()}
                        onKeyDown={(event) => walk(event, triggerOf(shown.id), close)}
                    >
                        <div
                            ref={inner}
                            key={shown.id}
                            className="w-max overflow-y-auto overscroll-contain duration-normal ease-theme animate-in fade-in-0 slide-in-from-top-1"
                            style={{ maxWidth: box.room, maxHeight: box.tall }}
                        >
                            {shown.id === MORE ? (
                                <MenuCascade
                                    nodes={shown.folded}
                                    current={current}
                                    pathname={pathname}
                                    room={box.room}
                                />
                            ) : (
                                shownNode && panel(shownNode, box.room)
                            )}
                        </div>
                    </div>
                </div>
            )}
        </nav>
    );
}

/** Up and down go through a column; past either end of the panel Tab goes back to the bar, not over it. */
function walk(event: React.KeyboardEvent<HTMLElement>, trigger: HTMLElement | undefined, close: () => void) {
    const target = event.target as HTMLElement;
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('a, button')];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const column = target.closest<HTMLElement>('[data-level]') ?? event.currentTarget;
        const rows = [...column.querySelectorAll<HTMLElement>('a, button')];
        const at = rows.indexOf(target);
        event.preventDefault();
        if (event.key === 'ArrowUp' && at === 0) trigger?.focus();
        else rows[Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
    }
    if (event.key === 'Tab' && (event.shiftKey ? target === all[0] : target === all[all.length - 1])) {
        const bar = trigger?.closest('nav');
        const items = [
            ...(bar?.querySelectorAll<HTMLElement>('[data-slot="overflow-list"] [data-glide-item]') ?? []),
        ].filter((item) => !item.closest('[inert]'));
        const next = event.shiftKey ? trigger : items[items.indexOf(trigger as HTMLElement) + 1];
        close();
        // Past the last item the browser goes on by itself, from the trigger
        if (!next) {
            trigger?.focus();
            return;
        }
        event.preventDefault();
        next.focus();
    }
}
