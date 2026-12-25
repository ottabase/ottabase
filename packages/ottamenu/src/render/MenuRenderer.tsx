// ---------------------------------------------------------------------------
// Ottamenu – renderMenu(menu, type) + MenuRenderer component
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { visibleItems } from '../treeUtils';
import { DropdownMenuRenderer } from './DropdownMenuRenderer';
import { FlyoutMenuRenderer } from './FlyoutMenuRenderer';
import { FooterMenuRenderer } from './FooterMenuRenderer';
import { MegaMenuRenderer } from './MegaMenuRenderer';
import { NavbarMenuRenderer } from './NavbarMenuRenderer';
import { SidebarMenuRenderer } from './SidebarMenuRenderer';
import type { MenuForRender, MenuRenderType, RenderMenuOptions } from './types';

export interface MenuRendererProps {
    menu: MenuForRender | null;
    type: MenuRenderType;
    options?: RenderMenuOptions;
}

/**
 * Component form of renderMenu. Uses useMemo for filtered items to avoid
 * unnecessary re-renders when menu/auth state is unchanged.
 */
export function MenuRenderer({ menu, type, options = {} }: MenuRendererProps) {
    const { isAuthenticated = false, pathname = '', expanded = false, moreLabel, label } = options;
    const items = useMemo(() => visibleItems(menu?.items ?? [], isAuthenticated), [menu, isAuthenticated]);

    if (!menu) return null;
    if (items.length === 0) return null;

    const shared = { items, pathname, label };
    switch (type) {
        case 'sidebar':
            return <SidebarMenuRenderer {...shared} />;
        case 'flyout':
            return <FlyoutMenuRenderer {...shared} moreLabel={moreLabel} />;
        case 'mega':
            return <MegaMenuRenderer {...shared} moreLabel={moreLabel} expanded={expanded} />;
        case 'navbar':
            return <NavbarMenuRenderer {...shared} moreLabel={moreLabel} expanded={expanded} />;
        case 'dropdown':
            return <DropdownMenuRenderer {...shared} />;
        case 'footer':
            return <FooterMenuRenderer {...shared} />;
        default:
            return null;
    }
}

/**
 * Render menu by type. Returns React nodes for the given menu and render type.
 * When menu is null, returns null (caller should use fallback e.g. static nav links).
 * Delegates to MenuRenderer for proper memoization.
 */
export function renderMenu(
    menu: MenuForRender | null,
    type: MenuRenderType,
    options: RenderMenuOptions = {},
): ReactNode {
    return <MenuRenderer menu={menu} type={type} options={options} />;
}
