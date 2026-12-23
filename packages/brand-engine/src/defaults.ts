// ---------------------------------------------------------------------------
// BrandEngine – Default token values
//
// The defaults ARE the Ottabase Design System v1 (verdant): one green, cool
// neutrals with a trace of it, Sora over Inter + JetBrains Mono, a fixed
// status language. Every theme merges on top of these, so a kit that only sets
// `primary` still gets the system's surfaces, text ladder and tones.
// ---------------------------------------------------------------------------

import type { BrandTheme } from './theme';
import type { ResolvedMotion, TokenColors, TokenCursors, TokenSpacing, TokenTypographyRoles } from './tokens';

/**
 * Status tones, light. Fixed across every surface and every theme: green =
 * healthy / active / done, amber = grace / waiting / degraded, red = failed /
 * expired / unreachable, blue = running, smoke = quiet (disabled, unlicensed,
 * never polled), neutral = no state. Each tone: solid (dot, bar, icon),
 * -foreground (text ON the solid), -text (text on a surface, AA), -soft (fill),
 * -line (border). The brand green and the status green share a hue on purpose.
 */
const STATUS_TONES_LIGHT = {
    success: '156 74% 30%',
    'success-foreground': '0 0% 100%',
    'success-text': '157 78% 22%',
    'success-soft': '152 48% 91%',
    'success-line': '152 42% 75%',
    warning: '42 82.1% 46.1%',
    'warning-foreground': '158 30% 7%',
    'warning-text': '39.1 100% 27.1%',
    'warning-soft': '41.8 89.2% 92.7%',
    'warning-line': '43.4 75.7% 77.5%',
    destructive: '3.8 69.6% 51%',
    'destructive-foreground': '0 0% 100%',
    'destructive-text': '3.2 71.3% 41%',
    'destructive-soft': '6.3 82.6% 95.5%',
    'destructive-line': '4.7 71.8% 86.1%',
    info: '210.2 66.3% 50%',
    'info-foreground': '0 0% 100%',
    'info-text': '212.5 72.3% 39.6%',
    'info-soft': '213 76.9% 94.9%',
    'info-line': '212.9 73.9% 86.5%',
    smoke: '216.3 15.8% 52.9%',
    'smoke-foreground': '0 0% 100%',
    'smoke-text': '212 16% 36.9%',
    'smoke-soft': '210 21.4% 94.5%',
    'smoke-line': '210 21.1% 85.1%',
    neutral: '150 6.5% 57.6%',
    'neutral-foreground': '0 0% 100%',
    'neutral-text': '155 13% 25%',
    'neutral-soft': '150 13% 93.2%',
    'neutral-line': '150 12% 84%',
} as const;

/** Status tones, dark. */
const STATUS_TONES_DARK = {
    success: '155 54% 47%',
    'success-foreground': '157 70% 6%',
    'success-text': '153 56% 68%',
    'success-soft': '156 42% 12.5%',
    'success-line': '155 42% 25%',
    warning: '41 75% 51.4%',
    'warning-foreground': '157 70% 6%',
    'warning-text': '41.4 83.1% 65.1%',
    'warning-soft': '42.2 45.8% 11.6%',
    'warning-line': '41.9 56.8% 21.8%',
    destructive: '5 82.1% 62.7%',
    'destructive-foreground': '157 70% 6%',
    'destructive-text': '5.5 83.2% 76.7%',
    'destructive-soft': '6.2 39.7% 14.3%',
    'destructive-line': '5.2 43.9% 25.9%',
    info: '212.5 77.3% 60.2%',
    'info-foreground': '157 70% 6%',
    'info-text': '211.8 83.6% 76.1%',
    'info-soft': '214.1 46.8% 15.5%',
    'info-line': '215.5 50.4% 27.6%',
    smoke: '214.7 19.4% 61.6%',
    'smoke-foreground': '157 70% 6%',
    'smoke-text': '212.9 20.8% 70.8%',
    'smoke-soft': '212.3 18.8% 13.5%',
    'smoke-line': '211.2 19.7% 24.9%',
    neutral: '150 6.5% 57.6%',
    'neutral-foreground': '157 70% 6%',
    'neutral-text': '150 9% 76%',
    'neutral-soft': '154 14% 12.2%',
    'neutral-line': '154 12% 21%',
} as const;

/**
 * Charts, light. Categorical order is fixed: slots 1 to 8 are assigned in
 * order, never cycled. Grid, axis and label are the recessive chrome.
 */
const CHART_LIGHT = {
    'chart-1': '157 82% 26%',
    'chart-2': '210.2 66.3% 50%',
    'chart-3': '42 82.1% 46.1%',
    'chart-4': '264.1 55.5% 58.6%',
    'chart-5': '21.2 71.2% 52.4%',
    'chart-6': '182.2 72.5% 37.1%',
    'chart-7': '338 78% 54%',
    'chart-8': '216.3 15.8% 52.9%',
    'chart-grid': '150 12% 91%',
    'chart-axis': '152 9% 73%',
    'chart-label': '154 8% 36%',
} as const;

const CHART_DARK = {
    'chart-1': '155 54% 46.5%',
    'chart-2': '212.5 77.3% 60.2%',
    'chart-3': '41 75% 44.9%',
    'chart-4': '260.4 67.3% 70%',
    'chart-5': '20 80.4% 59%',
    'chart-6': '182.1 59.8% 44.9%',
    'chart-7': '338 78% 56%',
    'chart-8': '214.7 19.4% 61.6%',
    'chart-grid': '154 12% 16%',
    'chart-axis': '152 10% 27%',
    'chart-label': '152 7% 62%',
} as const;

/**
 * Default light-mode colour palette (Design System v1, verdant).
 * Surfaces: background = page, card/popover/sidebar = surface, muted = subtle
 * fill (table head, hover), secondary = pressed/selected neutral.
 * Text ladder: foreground, subtle-foreground, muted-foreground, faint-foreground.
 * 600 green is the action fill, 700 is text and links, 500 is the focus ring.
 */
export const DEFAULT_COLORS_LIGHT: TokenColors = {
    background: '150 14% 95.6%',
    foreground: '158 30% 7%',
    primary: '157 82% 26%',
    'primary-foreground': '0 0% 100%',
    'primary-hover': '158 84% 21%',
    'primary-active': '159 86% 17%',
    secondary: '150 11% 89%',
    'secondary-foreground': '158 30% 7%',
    muted: '150 13% 93.2%',
    'muted-foreground': '154 8% 36%',
    'subtle-foreground': '155 13% 25%',
    'faint-foreground': '152 6% 42%',
    accent: '152 48% 91%',
    'accent-foreground': '158 80% 19%',
    'accent-line': '152 42% 75%',
    border: '150 13% 87%',
    input: '152 10% 73%',
    ring: '156 72% 35%',
    card: '0 0% 100%',
    'card-foreground': '158 30% 7%',
    popover: '0 0% 100%',
    'popover-foreground': '158 30% 7%',
    'sidebar-background': '0 0% 100%',
    'sidebar-foreground': '155 13% 25%',
    'sidebar-border': '150 13% 87%',
    'sidebar-accent': '152 48% 91%',
    'sidebar-accent-foreground': '158 80% 19%',
    'sidebar-ring': '156 72% 35%',
    overlay: '158 30% 7%',
    ...STATUS_TONES_LIGHT,
    ...CHART_LIGHT,
};

/** Default dark-mode colour palette (Design System v1, verdant). 400 is text and links, 500 the fill. */
export const DEFAULT_COLORS_DARK: TokenColors = {
    background: '156 22% 5.2%',
    foreground: '150 20% 93%',
    primary: '155 54% 47%',
    'primary-foreground': '157 70% 6%',
    'primary-hover': '154 62% 57%',
    'primary-active': '156 62% 40%',
    secondary: '154 12% 17%',
    'secondary-foreground': '150 20% 93%',
    muted: '154 14% 12.2%',
    'muted-foreground': '152 7% 62%',
    'subtle-foreground': '150 9% 76%',
    'faint-foreground': '152 6% 50.5%',
    accent: '156 42% 12.5%',
    'accent-foreground': '154 56% 63%',
    'accent-line': '155 42% 25%',
    border: '154 12% 16%',
    input: '152 10% 27%',
    ring: '154 62% 57%',
    card: '154 18% 8.4%',
    'card-foreground': '150 20% 93%',
    popover: '154 17% 10%',
    'popover-foreground': '150 20% 93%',
    'sidebar-background': '154 18% 8.4%',
    'sidebar-foreground': '150 9% 76%',
    'sidebar-border': '154 12% 16%',
    'sidebar-accent': '156 42% 12.5%',
    'sidebar-accent-foreground': '154 56% 63%',
    'sidebar-ring': '154 62% 57%',
    overlay: '0 0% 0%',
    ...STATUS_TONES_DARK,
    ...CHART_DARK,
};

/** Default shadow elevation scale (light). Borders do the work; shadows lift only what floats. */
export const DEFAULT_SHADOWS: Record<string, string> = {
    xs: '0 1px 2px rgb(12 22 18 / 0.07)',
    sm: '0 1px 2px rgb(12 22 18 / 0.05), 0 6px 14px -4px rgb(12 22 18 / 0.08)',
    md: '0 2px 6px -1px rgb(12 22 18 / 0.08), 0 16px 32px -10px rgb(12 22 18 / 0.18)',
    lg: '0 6px 18px -6px rgb(12 22 18 / 0.12), 0 32px 64px -18px rgb(12 22 18 / 0.32)',
    xl: '0 12px 32px -10px rgb(12 22 18 / 0.18), 0 56px 104px -28px rgb(12 22 18 / 0.42)',
};

/** Default shadow elevation scale (dark) – must match @ottabase/ui styles/ui.css .dark */
export const DEFAULT_SHADOWS_DARK: Record<string, string> = {
    xs: 'inset 0 1px 0 rgb(255 255 255 / 0.05), 0 1px 2px rgb(0 0 0 / 0.4)',
    sm: 'inset 0 1px 0 rgb(255 255 255 / 0.05), 0 6px 14px -4px rgb(0 0 0 / 0.5)',
    md: 'inset 0 1px 0 rgb(255 255 255 / 0.06), 0 16px 32px -10px rgb(0 0 0 / 0.7)',
    lg: 'inset 0 1px 0 rgb(255 255 255 / 0.07), 0 32px 64px -18px rgb(0 0 0 / 0.85)',
    xl: 'inset 0 1px 0 rgb(255 255 255 / 0.07), 0 56px 104px -28px rgb(0 0 0 / 0.9)',
};

/**
 * Default motion: three durations, one curve. Controls answer in 120ms, page
 * content enters in 360ms, the theme eases every colour for 320ms when it flips.
 * Nothing bounces; exits are linear and shorter.
 */
export const DEFAULT_MOTION: ResolvedMotion = {
    durationFast: '120ms',
    durationNormal: '200ms',
    durationSlow: '360ms',
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    easingEnter: 'cubic-bezier(0.16, 1, 0.3, 1)',
    easingExit: 'cubic-bezier(0.4, 0, 1, 1)',
    easingSpring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    disableAnimations: false,
    durations: { theme: '320ms' },
};

/** Default cursor map */
export const DEFAULT_CURSORS: TokenCursors = {
    default: 'auto',
    pointer: 'pointer',
    text: 'text',
};

/** What a kit is called before anyone names its brand. An app shows its own name instead of this one. */
export const UNNAMED_BRAND = 'My App';

/** The corner of a card. Controls, dialogs and the rest are worked out from it. */
export const DEFAULT_RADIUS = '0.75rem';

/** Default spacing tokens: a 4px grid. */
export const DEFAULT_SPACING: TokenSpacing = {
    section: '2rem',
    card: '1.25rem',
    element: '0.5rem',
};

/**
 * Default typography: Sora for headings (the marketing site's voice), Inter for
 * everything read, JetBrains Mono for everything copied (keys, ids, env names,
 * cron expressions, versions, CLI lines).
 * heading/body/handwriting/mono are ALWAYS present after resolution; themes
 * may add arbitrary extra roles (display, ticker, …) → --font-{role}.
 */
export const DEFAULT_TYPOGRAPHY: TokenTypographyRoles = {
    heading: {
        fontFamily: 'Sora',
        letterSpacing: '-0.025em',
        url: 'https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&display=swap',
    },
    body: {
        fontFamily: 'Inter',
        url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
    },
    handwriting: {
        fontFamily: 'Indie Flower',
        url: 'https://fonts.googleapis.com/css2?family=Indie+Flower&display=swap',
    },
    mono: {
        fontFamily: 'JetBrains Mono',
        url: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap',
    },
};

/**
 * System-font stacks used when a kit disables custom fonts (`disabled.fonts`).
 * No `url` fields → zero web-font downloads, no FOUC.
 */
export const SYSTEM_TYPOGRAPHY: TokenTypographyRoles = {
    heading: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
    body: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
    handwriting: { fontFamily: 'cursive' },
    mono: { fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace' },
};

/**
 * Built-in default BrandTheme used when no theme is registered.
 * Used by brandSettingsToConfig for resolveTheme base.
 */
export const DEFAULT_BRAND_THEME: BrandTheme = {
    name: 'verdant',
    tokens: {
        color: {
            light: DEFAULT_COLORS_LIGHT,
            dark: DEFAULT_COLORS_DARK,
        },
        typography: DEFAULT_TYPOGRAPHY,
        spacing: DEFAULT_SPACING,
        radius: DEFAULT_RADIUS,
        shadow: {
            light: DEFAULT_SHADOWS,
            dark: DEFAULT_SHADOWS_DARK,
        },
        motion: DEFAULT_MOTION,
    },
    layout: undefined,
    cursors: DEFAULT_CURSORS,
};
