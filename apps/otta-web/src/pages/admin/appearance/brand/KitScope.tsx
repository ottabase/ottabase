import { buildCSSVarMap, type ResolvedBrandTheme } from '@ottabase/brand-engine';
import { injectFont } from '@ottabase/brand-engine/dom';
import { cn } from '@ottabase/ui';
import { useEffect, useMemo, type CSSProperties, type HTMLAttributes } from 'react';
import type { Scheme } from './tokens';

/**
 * Variables a theme sets only when it has something to say. Inside a scope the app's own values would shine through
 * where the previewed kit is silent, so each is put back to "not set" first and the component's fallback applies.
 */
export const SPARSE_VARS = [
    ...['sm', 'md', 'lg', 'xl', '2xl', 'full'].map((size) => `--radius-${size}`),
    ...['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'].flatMap((step) => [
        `--text-${step}`,
        `--text-${step}-lh`,
        `--text-${step}-ls`,
    ]),
    '--border-width',
    '--border-width-strong',
    '--border-style',
    '--focus-ring-width',
    '--focus-ring-style',
    '--focus-ring-color',
    '--focus-ring-offset',
    '--hover-transform',
    '--hover-filter',
    '--press-transform',
    '--press-shadow',
    '--selection-bg',
    '--selection-fg',
    '--accent-color',
    '--caret-color',
    '--typography-heading-transform',
];
const UNSET = Object.fromEntries(SPARSE_VARS.map((name) => [name, 'initial']));

/** A theme's CSS variables as an inline style, for one element and everything in it. */
export function scopeStyle(theme: ResolvedBrandTheme, scheme: Scheme): CSSProperties {
    const { 'color-scheme': _native, ...vars } = buildCSSVarMap(theme, scheme);
    return { ...UNSET, ...vars, colorScheme: scheme } as CSSProperties;
}

const fontUrls = (theme: ResolvedBrandTheme) =>
    Object.values(theme.typography ?? {}).flatMap((role) => (role?.url ? [role.url] : []));

/** Load the faces a theme names, so a specimen is set in the real thing. */
export function useThemeFonts(theme: ResolvedBrandTheme) {
    const urls = fontUrls(theme).join('\n');
    useEffect(() => {
        if (urls) urls.split('\n').forEach(injectFont);
    }, [urls]);
}

/**
 * A room painted with a kit that is not the app's: everything inside is ordinary kit components reading the kit's own
 * variables. Keep anything that opens in a portal (menus, dialogs, tooltips) out of it: a portal leaves the room.
 */
export function KitScope({
    theme,
    scheme,
    className,
    style,
    ...props
}: { theme: ResolvedBrandTheme; scheme: Scheme } & HTMLAttributes<HTMLDivElement>) {
    useThemeFonts(theme);
    const vars = useMemo(() => scopeStyle(theme, scheme), [theme, scheme]);
    return (
        <div
            data-kit-scope={scheme}
            // Font and colour are named here because a variable changed on this element does not reach a value the page
            // has already computed and handed down.
            className={cn('bg-background font-sans text-foreground', scheme === 'dark' && 'dark', className)}
            style={{ ...vars, ...style }}
            {...props}
        />
    );
}
