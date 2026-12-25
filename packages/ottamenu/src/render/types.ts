// ---------------------------------------------------------------------------
// Ottamenu – Render types
// ---------------------------------------------------------------------------

import type { MenuItemDto } from '../types';

export type { MenuRenderType } from '../types';

export interface RenderMenuOptions {
    /** Filter out authRequired items when false */
    isAuthenticated?: boolean;
    /** Current pathname for active state */
    pathname?: string;
    /** Render everything a dropdown holds in the page instead of behind a press (for print or a narrow preview) */
    expanded?: boolean;
    /** What the last item of a bar is called when it holds the ones that did not fit (default "More") */
    moreLabel?: string;
    /** Names the menu for screen readers, for a page with more than one */
    label?: string;
}

/** Menu data shape for rendering (items array) */
export interface MenuForRender {
    items: MenuItemDto[];
}
