// ---------------------------------------------------------------------------
// Ottamenu – levels side by side: resting on a parent opens its children in the next column
// ---------------------------------------------------------------------------

import { GlideMarker, useGlide } from '@ottabase/ui';
import { useRef, useState } from 'react';
import { holdsItem, type MenuItemTreeNode } from '../treeUtils';
import { ChevronLeft, ChevronRight } from './icons';
import { MenuItemBody, MenuItemLink } from './MenuItemLink';
import { OwnPage, ROW } from './MenuList';

/** Narrower than this and two columns do not fit, so one takes the place of the other. */
const TWO_COLUMNS = 460;

export function MenuCascade({
    nodes,
    current,
    pathname,
    room = Number.POSITIVE_INFINITY,
}: {
    nodes: MenuItemTreeNode[];
    current: string | null;
    pathname: string;
    /** How wide it may get, in pixels. */
    room?: number;
}) {
    const [path, setPath] = useState<string[]>([]);
    const intent = useRef<ReturnType<typeof setTimeout>>(undefined);

    const columns: Array<{ parent: MenuItemTreeNode | null; nodes: MenuItemTreeNode[] }> = [{ parent: null, nodes }];
    for (const id of path) {
        const parent = columns[columns.length - 1].nodes.find((node) => node.item.id === id);
        if (!parent?.children.length) break;
        columns.push({ parent, nodes: parent.children });
    }
    const narrow = room < TWO_COLUMNS;
    const shown = narrow ? columns.slice(-1) : columns;
    const first = columns.length - shown.length;

    const open = (level: number, id: string | null) =>
        setPath((now) => (id ? [...now.slice(0, level), id] : now.slice(0, level)));
    // A short wait: the way to the next column leads across other rows
    const aim = (level: number, id: string | null) => (event: React.PointerEvent) => {
        if (event.pointerType !== 'mouse' || narrow) return;
        clearTimeout(intent.current);
        intent.current = setTimeout(() => open(level, id), 90);
    };

    return (
        <div
            className="flex items-stretch divide-x"
            onPointerLeave={() => clearTimeout(intent.current)}
            onKeyDown={(event) => {
                const column = (event.target as HTMLElement).closest<HTMLElement>('[data-level]');
                const level = Number(column?.dataset.level);
                if (event.key === 'ArrowLeft' && column && level > 0) {
                    event.preventDefault();
                    const parent = path[level - 1];
                    const host = event.currentTarget;
                    if (narrow) open(level - 1, null);
                    requestAnimationFrame(() =>
                        host.querySelector<HTMLElement>(`[data-parent="${CSS.escape(parent)}"]`)?.focus(),
                    );
                }
            }}
        >
            {shown.map((column, index) => {
                const level = first + index;
                return (
                    <Column key={column.parent?.item.id ?? 'top'} level={level}>
                        {narrow && column.parent && (
                            <button
                                type="button"
                                data-glide-item=""
                                className={`${ROW} mb-1 items-center border-b text-sm font-medium text-foreground`}
                                onClick={() => open(level - 1, null)}
                            >
                                <ChevronLeft className="draw-line size-4 text-muted-foreground" />
                                {column.parent.item.name}
                            </button>
                        )}
                        {column.parent && <OwnPage node={column.parent} current={current} pathname={pathname} />}
                        <ul data-menu-column="" className="flex flex-col">
                            {column.nodes.map((node) =>
                                node.children.length > 0 ? (
                                    <li key={node.item.id} onPointerEnter={aim(level, node.item.id)}>
                                        <button
                                            type="button"
                                            data-glide-item=""
                                            data-parent={node.item.id}
                                            data-glide-active={holdsItem(node, current) || undefined}
                                            aria-expanded={path[level] === node.item.id}
                                            onClick={() => open(level, node.item.id)}
                                            onKeyDown={(event) => {
                                                if (event.key !== 'ArrowRight') return;
                                                event.preventDefault();
                                                const host = event.currentTarget.closest('[data-level]')?.parentElement;
                                                open(level, node.item.id);
                                                requestAnimationFrame(() =>
                                                    host
                                                        ?.querySelector<HTMLElement>(
                                                            `[data-level="${level + 1}"] :is(a, button)`,
                                                        )
                                                        ?.focus(),
                                                );
                                            }}
                                            className={`${ROW} text-sm text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-expanded:text-foreground data-[glide-active=true]:font-medium data-[glide-active=true]:text-accent-foreground`}
                                        >
                                            <MenuItemBody item={node.item} />
                                            <ChevronRight className="mt-0.5 size-4 text-faint-foreground" />
                                        </button>
                                    </li>
                                ) : (
                                    <li key={node.item.id} onPointerEnter={aim(level, null)}>
                                        <MenuItemLink
                                            item={node.item}
                                            pathname={pathname}
                                            current={node.item.id === current}
                                            glide
                                            className={ROW}
                                            renderChildren={<MenuItemBody item={node.item} />}
                                        />
                                    </li>
                                ),
                            )}
                        </ul>
                    </Column>
                );
            })}
        </div>
    );
}

function Column({ level, children }: { level: number; children: React.ReactNode }) {
    const glide = useGlide<HTMLDivElement>();
    return (
        <div
            ref={glide}
            data-level={level}
            className={`relative isolate w-56 shrink-0 p-1.5 ${level > 0 ? 'animate-in fade-in-0 slide-in-from-left-1 duration-normal ease-theme' : ''}`}
        >
            <GlideMarker />
            {children}
        </div>
    );
}
