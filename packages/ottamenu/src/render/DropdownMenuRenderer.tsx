// ---------------------------------------------------------------------------
// Ottamenu – Dropdown: the panel itself, already open. Put it behind a button of your own.
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { buildItemTree, currentItemId } from '../treeUtils';
import type { MenuItemDto } from '../types';
import { GlideList } from './GlideList';
import { MenuList } from './MenuList';

export interface DropdownMenuRendererProps {
    items: MenuItemDto[];
    pathname: string;
    label?: string;
}

/** One column with pictures and descriptions, every level listed. It draws no trigger: whatever opens it is yours. */
export function DropdownMenuRenderer({ items, pathname, label }: DropdownMenuRendererProps) {
    const tree = useMemo(() => buildItemTree(items), [items]);
    const current = useMemo(() => currentItemId(items, pathname), [items, pathname]);
    return (
        <GlideList
            as="nav"
            label={label}
            className="max-h-[min(30rem,75dvh)] w-max min-w-52 max-w-[min(20rem,100%)] overflow-y-auto overscroll-contain rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-md"
        >
            <MenuList nodes={tree} current={current} pathname={pathname} />
        </GlideList>
    );
}
