// ---------------------------------------------------------------------------
// Applies the brand theme to the document. Writes/replaces the SAME
// <style id="brand-critical"> / <style id="brand-effects"> elements the edge
// injects (dual light+dark blocks), so:
//   • mode toggling is pure CSS cascade (html.dark) — no JS re-application
//   • theme/effects/custom CSS never fight inline-style specificity
// Re-runs only when the path-scoped theme pair actually changes (admin edits,
// route token overrides, SPA navigation across differently-themed routes).
// ---------------------------------------------------------------------------

import { applyBrandTheme } from '@ottabase/brand-engine/dom';
import { useAppBrand } from '@/hooks/useAppBrand';
import { APP_META } from '@/ottabase/config';
import { useBrand } from '@ottabase/brand-engine-react';
import { useEffect } from 'react';

export function BrandThemeApplicator() {
    const { config } = useBrand();
    const themeLight = config?.themeLight;
    const themeDark = config?.themeDark;

    useEffect(() => {
        // Nothing to apply until the config is in: the stylesheet's own tokens show until then
        if (themeLight) applyBrandTheme(themeLight, themeDark ?? themeLight);
    }, [themeLight, themeDark]);

    // The tab, for a kit that arrives after the page: the Worker writes both into the document when it can
    const { name, icon } = useAppBrand();
    useEffect(() => {
        if (document.title === APP_META.appName) document.title = name;
    }, [name]);
    useEffect(() => {
        const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (!link || !icon || link.getAttribute('href') === icon) return;
        const own = { href: link.getAttribute('href')!, type: link.type };
        link.removeAttribute('type');
        link.href = icon;
        return () => {
            link.type = own.type;
            link.href = own.href;
        };
    }, [icon]);

    return null;
}
