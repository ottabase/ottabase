import { SPARSE_VARS } from '@/pages/admin/appearance/brand/KitScope';
import { buildBrandStylesheet, type ResolvedBrandTheme } from '@ottabase/brand-engine';

const STYLE_ID = 'demo-paint';

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

/**
 * Paint this browser tab with a kit, or take the paint off again. It is one style element after the app's own, so the
 * saved kit is never touched and leaving the page is enough to undo it. The new look opens as a circle from the control
 * that asked for it, like the light and dark switch.
 */
export function paintApp(
    themes: { light: ResolvedBrandTheme; dark: ResolvedBrandTheme } | null,
    from?: Element | null,
) {
    const root = document.documentElement;
    const apply = () => {
        document.getElementById(STYLE_ID)?.remove();
        if (!themes) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        // What this kit does not set must not come from the app's kit underneath
        const unset = `:root{${SPARSE_VARS.map((name) => `${name}:initial`).join(';')}}`;
        style.textContent = `${unset}\n${buildBrandStylesheet(themes.light, themes.dark)}`;
        document.head.append(style);
    };
    const start = (document as ViewTransitionDocument).startViewTransition;
    if (!from || !start || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        apply();
        return;
    }
    const box = from.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    root.style.setProperty('--reveal-x', `${x}px`);
    root.style.setProperty('--reveal-y', `${y}px`);
    root.style.setProperty(
        '--reveal-r',
        `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`,
    );
    root.classList.add('theme-reveal');
    const done = () => root.classList.remove('theme-reveal');
    start.call(document, apply).finished.then(done, done);
}
