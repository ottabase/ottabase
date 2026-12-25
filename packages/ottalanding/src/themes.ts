/**
 * Landing themes: complete visual layers over the same content.
 *
 * Each theme starts from a Brand Engine preset, lays its own look over it (`LOOKS`: the two
 * faces, both palettes and the corners) and draws every section its own way (in
 * `@ottabase/ottalanding/react`). Switching theme never touches content.
 */

import {
    buildCSSVarMap,
    calculateContrastRatio,
    getThemeByName,
    hexToHsl,
    hslToHex,
    registerBuiltInThemes,
    resolveTheme,
    type BrandTheme,
} from '@ottabase/brand-engine';

export const THEMES = [
    {
        id: 'launch',
        label: 'Launch',
        description: 'Cobalt on white. A row of bars climbs behind the headline.',
        preset: 'neo',
        scheme: 'light',
    },
    {
        id: 'editorial',
        label: 'Editorial',
        description: 'A magazine on rose paper. Contents down the side, prices set like a menu.',
        preset: 'rose',
        scheme: 'light',
    },
    {
        id: 'bold',
        label: 'Bold',
        description: 'A poster in aubergine and yellow. Type that widens when you touch it.',
        preset: 'midnight',
        scheme: 'dark',
    },
] as const;

export type LandingTheme = (typeof THEMES)[number];
export type ThemeId = LandingTheme['id'];

const googleFont = (family: string, axes: string) =>
    `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:${axes}&display=swap`;

type Palette = Record<
    | 'background'
    | 'foreground'
    | 'primary'
    | 'primary-foreground'
    | 'muted'
    | 'muted-foreground'
    | 'border'
    | 'input'
    | 'card'
    | 'destructive',
    string
>;
/** `fallback` is what the page is set in until the web font arrives: a serif for a serif. */
type Face = { fontFamily: string; url: string; fallback?: string };
type Look = {
    heading: Face;
    body: Face;
    radius: string;
    light: Palette;
    dark: Palette;
};

const ARCHIVO = { fontFamily: 'Archivo', url: googleFont('Archivo', 'wdth,wght@62..125,400..900') };
const NEWSREADER = {
    fontFamily: 'Newsreader',
    fallback: 'Georgia, "Times New Roman", serif',
    url: googleFont('Newsreader', 'ital,opsz,wght@0,6..72,300..700;1,6..72,300..700'),
};

/**
 * What each theme changes in its preset. The site is a brand of its own, not the app's kit in
 * another layout. `primary` is only ever a fill or a line, with `primary-foreground` on it: an
 * owner may put any brand color there, so no theme sets words in it.
 */
const LOOKS: Record<ThemeId, Look> = {
    launch: {
        heading: {
            fontFamily: 'Bricolage Grotesque',
            url: googleFont('Bricolage Grotesque', 'opsz,wdth,wght@12..96,75..100,400..800'),
        },
        body: { fontFamily: 'Instrument Sans', url: googleFont('Instrument Sans', 'wght@400..700') },
        radius: '0.875rem',
        light: {
            background: '0 0% 100%',
            foreground: '222 60% 9%',
            primary: '220 100% 48%',
            'primary-foreground': '0 0% 100%',
            muted: '216 45% 96%',
            'muted-foreground': '220 14% 38%',
            border: '216 28% 88%',
            input: '218 18% 68%',
            card: '0 0% 100%',
            destructive: '4 74% 42%',
        },
        dark: {
            background: '222 58% 7%',
            foreground: '214 40% 95%',
            primary: '213 100% 64%',
            'primary-foreground': '222 62% 8%',
            muted: '221 44% 12%',
            'muted-foreground': '215 22% 70%',
            border: '220 32% 20%',
            input: '218 22% 40%',
            card: '221 48% 10%',
            destructive: '4 88% 74%',
        },
    },
    editorial: {
        heading: NEWSREADER,
        body: NEWSREADER,
        radius: '0rem',
        light: {
            background: '352 62% 96%',
            foreground: '345 48% 11%',
            primary: '343 80% 33%',
            'primary-foreground': '352 70% 97%',
            muted: '350 46% 92%',
            'muted-foreground': '345 18% 35%',
            border: '347 28% 82%',
            input: '345 16% 56%',
            card: '352 70% 98%',
            destructive: '8 78% 36%',
        },
        dark: {
            background: '344 38% 8%',
            foreground: '350 46% 92%',
            primary: '346 88% 77%',
            'primary-foreground': '344 54% 10%',
            muted: '344 28% 13%',
            'muted-foreground': '346 18% 70%',
            border: '344 20% 23%',
            input: '345 14% 46%',
            card: '344 32% 11%',
            destructive: '10 90% 74%',
        },
    },
    bold: {
        heading: ARCHIVO,
        body: ARCHIVO,
        radius: '0rem',
        light: {
            background: '258 72% 96%',
            foreground: '262 62% 11%',
            primary: '47 100% 54%',
            'primary-foreground': '262 62% 11%',
            muted: '258 52% 91%',
            'muted-foreground': '260 22% 34%',
            border: '262 62% 11%',
            input: '262 62% 11%',
            card: '0 0% 100%',
            destructive: '350 88% 38%',
        },
        dark: {
            background: '262 60% 10%',
            foreground: '258 70% 96%',
            primary: '47 100% 58%',
            'primary-foreground': '262 62% 11%',
            muted: '262 46% 16%',
            'muted-foreground': '258 32% 78%',
            border: '260 40% 40%',
            input: '258 40% 64%',
            card: '262 50% 14%',
            destructive: '350 100% 78%',
        },
    },
};

export function getTheme(id: string): LandingTheme {
    return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export type ColorScheme = 'light' | 'dark';

/** Text color for a brand-colored surface: whichever of white or near-black reads better on it. */
export function readableOn(hex: string): '#ffffff' | '#111111' {
    return calculateContrastRatio('#ffffff', hex) >= calculateContrastRatio('#111111', hex) ? '#ffffff' : '#111111';
}

/** The accent an owner chose (`#rrggbb`) as tokens, or nothing for empty and unparseable input. */
function brandTokens(brandColor?: string): Partial<Palette> {
    const hsl = brandColor ? hexToHsl(brandColor) : null;
    if (!brandColor || !hsl) return {};
    return {
        primary: `${hsl.h} ${hsl.s}% ${hsl.l}%`,
        'primary-foreground': readableOn(brandColor) === '#ffffff' ? '0 0% 100%' : '0 0% 7%',
    };
}

/**
 * The theme's look as Brand Engine overrides, with the owner's accent in both schemes. The focus
 * ring is the ink, not the accent: a pale brand color would leave it invisible on the page.
 */
function themeOverrides(id: ThemeId, brandColor?: string): Partial<BrandTheme> {
    const look = LOOKS[id];
    const stack = ({ fontFamily, url, fallback = 'system-ui, sans-serif' }: Face) => ({
        fontFamily: `"${fontFamily}", ${fallback}`,
        url,
    });
    const palette = (scheme: Palette) => ({ ...scheme, ring: scheme.foreground, ...brandTokens(brandColor) });
    return {
        tokens: {
            color: { light: palette(look.light), dark: palette(look.dark) },
            typography: { heading: stack(look.heading), body: stack(look.body) },
            radius: look.radius,
        },
    } as unknown as Partial<BrandTheme>;
}

/** The theme's own accent as `#rrggbb` (light scheme): what a brand color replaces, and the card default. */
export function themeAccent(id: string): string {
    const [h, s, l] = LOOKS[getTheme(id).id].light.primary.match(/[\d.]+/g)!.map(Number);
    return hslToHex(h, s, l);
}

/** The fonts a theme sets headings and body text in (CSS family names), for drawing outside the DOM. */
export function themeFonts(id: string): { heading: string; body: string; urls: string[] } {
    const { heading, body } = LOOKS[getTheme(id).id];
    return { heading: heading.fontFamily, body: body.fontFamily, urls: [...new Set([heading.url, body.url])] };
}

/**
 * The theme's design tokens for both color schemes, plus the font stylesheets it needs.
 *
 * `selector` gets the theme's default scheme; `selector[data-scheme="light|dark"]` pins
 * either one (the visitor's toggle sets that attribute). Use `:root` for the live site and
 * a scoping selector for previews. `brandColor` replaces the theme's accent.
 */
export function themeStyles(id: string, selector = ':root', brandColor?: string): { css: string; fonts: string[] } {
    const theme = getTheme(id);
    registerBuiltInThemes();
    const base = getThemeByName(theme.preset);
    if (!base) return { css: '', fonts: [] };

    const tenantOverrides = themeOverrides(theme.id, brandColor);
    const fonts = new Set<string>();
    const rule = (mode: ColorScheme, selectors: string) => {
        const resolved = resolveTheme({ base, tenantOverrides, mode });
        // The two faces the themes set; the preset's handwriting and mono faces are never drawn.
        for (const role of ['heading', 'body'] as const) {
            const url = resolved.typography?.[role]?.url;
            if (url) fonts.add(url);
        }
        const declarations = Object.entries(buildCSSVarMap(resolved, mode))
            .map(([prop, value]) => `${prop}:${value}`)
            .join(';');
        return `${selectors}{color-scheme:${mode};${declarations}}`;
    };
    const other: ColorScheme = theme.scheme === 'dark' ? 'light' : 'dark';
    const css =
        rule(theme.scheme, `${selector},${selector}[data-scheme="${theme.scheme}"]`) +
        rule(other, `${selector}[data-scheme="${other}"]`);
    return { css, fonts: [...fonts] };
}
