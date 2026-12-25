/**
 * The brand kit studio's arithmetic: read and write design tokens, work out a whole set of brand colours from one, and
 * say plainly whether a pair of colours can be read. No React and no DOM, so all of it is tested.
 *
 * The rule that shapes this file: the server fills any key a kit leaves out from the kit's preset when it saves
 * (`expandPresetToTokens` in @ottabase/brand-engine). So an edit always writes every colour it implies. A hover colour
 * left out would come back as the preset's.
 */

import {
    DEFAULT_COLORS_DARK,
    DEFAULT_COLORS_LIGHT,
    PRESET_MAP,
    TOKEN_CATEGORY_KEYS,
    buildPreviewTheme,
    calculateContrastRatio,
    deepMerge,
    hslToHex,
    isModeSplit,
    pickMode,
    type PresetTheme,
    type ResolvedBrandTheme,
} from '@ottabase/brand-engine';

export type Scheme = 'light' | 'dark';
/** Which scheme an edit is for: one of them, or both at once. */
export type EditScope = Scheme | 'both';
export type Tokens = Record<string, unknown>;

export const SCHEMES: Scheme[] = ['light', 'dark'];

// ---------------------------------------------------------------------------
// JSON in and out
// ---------------------------------------------------------------------------

/** The tokens of a kit, or null when the text is not a JSON object. An empty text is an empty kit. */
export function parseTokens(json: string | null | undefined): Tokens | null {
    if (!json?.trim()) return {};
    try {
        const value: unknown = JSON.parse(json);
        return value && typeof value === 'object' && !Array.isArray(value) ? (value as Tokens) : null;
    } catch {
        return null;
    }
}

export const stringifyTokens = (tokens: Tokens) => JSON.stringify(tokens, null, 2);

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

// ---------------------------------------------------------------------------
// One category at a time. Each is either one value, or one per scheme.
// ---------------------------------------------------------------------------

export const isSplit = (tokens: Tokens, key: string) => isModeSplit(tokens[key]);

/** A category as one scheme sees it. */
export function readCategory<T>(tokens: Tokens, key: string, scheme: Scheme): T | undefined {
    return pickMode(tokens[key] as T | undefined, scheme);
}

const merge = (current: unknown, next: unknown) =>
    isRecord(current) && isRecord(next) ? { ...current, ...next } : next;

/**
 * Write part of a category. An object is merged into what is there; anything else replaces it. Editing one scheme of a
 * category that is shared gives each scheme its own copy first, and editing both writes to each.
 */
export function writeCategory(tokens: Tokens, key: string, scope: EditScope, value: unknown): Tokens {
    const current = tokens[key];
    if (scope === 'both' && !isModeSplit(current)) return { ...tokens, [key]: merge(current, value) };
    // A plain value (a radius) has nothing to merge into: the other scheme starts from the same one
    const start = current ?? (isRecord(value) ? {} : value);
    const split: Record<string, unknown> = isModeSplit(current) ? { ...current } : { light: start, dark: start };
    for (const scheme of scope === 'both' ? SCHEMES : [scope]) {
        split[scheme] = merge(split[scheme] ?? split.light, value);
    }
    return { ...tokens, [key]: split };
}

/** Give each scheme its own copy of a category, or go back to one (the light one). */
export function setSplit(tokens: Tokens, key: string, split: boolean): Tokens {
    const current = tokens[key];
    if (split === isModeSplit(current)) return tokens;
    if (split) return { ...tokens, [key]: { light: current ?? {}, dark: current ?? {} } };
    return { ...tokens, [key]: pickMode(current, 'light') ?? {} };
}

export function dropCategories(tokens: Tokens, ...keys: string[]): Tokens {
    const next = { ...tokens };
    for (const key of keys) delete next[key];
    return next;
}

/**
 * Write to a category of a kit that has a preset. The server takes a category whole, from the kit or from the preset, so
 * the first edit copies the preset's: a new heading face must not cost the kit its body face.
 */
export function writeOver(
    tokens: Tokens,
    presetId: string | null | undefined,
    key: string,
    scope: EditScope,
    value: unknown,
): Tokens {
    return writeCategory(seeded(tokens, presetId, key), key, scope, value);
}

export function seeded(tokens: Tokens, presetId: string | null | undefined, key: string): Tokens {
    const value = tokens[key] ?? mergeOverPreset(tokens, presetId)[key];
    return value === undefined ? tokens : { ...tokens, [key]: value };
}

/** Kit-level "off" switches: `disabled.fonts`, `.motion`, `.cursors`. The settings stay, the app stops applying them. */
export function isDisabled(tokens: Tokens, section: string): boolean {
    return isRecord(tokens.disabled) && tokens.disabled[section] === true;
}

export function setDisabled(tokens: Tokens, section: string, off: boolean): Tokens {
    const flags: Record<string, unknown> = isRecord(tokens.disabled) ? { ...tokens.disabled } : {};
    if (off) flags[section] = true;
    else delete flags[section];
    return Object.keys(flags).length ? { ...tokens, disabled: flags } : dropCategories(tokens, 'disabled');
}

// ---------------------------------------------------------------------------
// Presets and parents: what the app will really paint with
// ---------------------------------------------------------------------------

/** What the server stores for a kit that has a preset: the kit's values, with every gap filled from the preset. */
export function mergeOverPreset(tokens: Tokens, presetId: string | null | undefined): Tokens {
    const preset = presetId ? (PRESET_MAP[presetId] as (PresetTheme & Tokens) | undefined) : undefined;
    if (!preset) return tokens;
    const out: Tokens = { ...tokens };
    const own = isRecord(tokens.color) ? tokens.color : {};
    out.color = Object.fromEntries(
        SCHEMES.map((scheme) => [scheme, { ...preset.colors[scheme], ...(isRecord(own[scheme]) ? own[scheme] : {}) }]),
    );
    for (const key of [...TOKEN_CATEGORY_KEYS, 'cursors']) {
        if (key === 'color' || out[key] !== undefined) continue;
        const value = key === 'shadow' ? preset.shadows : preset[key];
        if (value !== undefined) out[key] = value;
    }
    return out;
}

export interface KitLike {
    id?: string;
    tokensJson?: string | null;
    themePresetId?: string | null;
    parentBrandKitId?: string | null;
}

/** A kit's parents, oldest first. Stops at a loop, and at five like the server does. */
export function parentChain<K extends KitLike>(kit: KitLike, kits: K[]): K[] {
    const chain: K[] = [];
    const seen = new Set([kit.id]);
    let parentId = kit.parentBrandKitId;
    while (parentId && !seen.has(parentId) && chain.length < 5) {
        const parent = kits.find((candidate) => candidate.id === parentId);
        if (!parent) break;
        seen.add(parent.id);
        chain.unshift(parent);
        parentId = parent.parentBrandKitId;
    }
    return chain;
}

/** Every token the app will use for a kit once it is saved: its parents, then its preset, then its own. */
export function effectiveTokens(kit: KitLike, kits: KitLike[] = []): Tokens {
    const inherited = parentChain(kit, kits).reduce<Tokens>(
        (merged, parent) => deepMerge(merged, parseTokens(parent.tokensJson) ?? {}),
        {},
    );
    return deepMerge(inherited, mergeOverPreset(parseTokens(kit.tokensJson) ?? {}, kit.themePresetId));
}

/** The resolved theme for a set of tokens, in one scheme. */
export function themeOf(tokens: Tokens, scheme: Scheme, name?: string | null): ResolvedBrandTheme {
    return buildPreviewTheme({ tokensJson: JSON.stringify(tokens), themePresetId: name ?? null }, scheme);
}

/**
 * Which preset a kit started from. "Default" is stored as null, so the id alone does not say: an empty kit is the
 * system itself (Verdant), and otherwise the preset whose colours these are.
 */
export function presetOf(kit: KitLike, tokens: Tokens): { id: string | null; changed: boolean } {
    const same = (id: string) => {
        const colours = PRESET_MAP[id].colors;
        const own = isRecord(tokens.color) ? tokens.color : null;
        return !own || SCHEMES.every((scheme) => sameValues(own[scheme], colours[scheme]));
    };
    if (kit.themePresetId && PRESET_MAP[kit.themePresetId]) {
        return { id: kit.themePresetId, changed: !same(kit.themePresetId) };
    }
    if (Object.keys(tokens).length === 0) return { id: kit.parentBrandKitId ? null : 'verdant', changed: false };
    const match = Object.keys(PRESET_MAP).find((id) => tokens.color !== undefined && same(id));
    return { id: match ?? null, changed: false };
}

/** True when `own` says nothing the preset does not say already. */
function sameValues(own: unknown, preset: Record<string, string>): boolean {
    return !isRecord(own) || Object.entries(own).every(([key, value]) => preset[key] === value);
}

// ---------------------------------------------------------------------------
// Colour. Tokens are HSL channels ("157 82% 26%"); people think in hex.
// ---------------------------------------------------------------------------

export interface Hsl {
    h: number;
    s: number;
    l: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

export const toChannels = ({ h, s, l }: Hsl) =>
    `${round(((h % 360) + 360) % 360)} ${round(clamp(s, 0, 100))}% ${round(clamp(l, 0, 100))}%`;

export function parseChannels(value: string | null | undefined): Hsl | null {
    const match = /^\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(value ?? '');
    return match ? { h: Number(match[1]), s: Number(match[2]), l: Number(match[3]) } : null;
}

/**
 * Hex to channels with decimals. The engine's `hexToHsl` rounds to whole numbers, which moves a person's brand colour:
 * #0c7a53 would come back as #0d7b54.
 */
export function hexToHslExact(hex: string): Hsl | null {
    const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
    if (!match) return null;
    const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l: round(l * 100, 2) };
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: round(h * 60, 2), s: round(s * 100, 2), l: round(l * 100, 2) };
}

/** Channels with the decimals a hex needs to survive the round trip. */
export function hexToChannels(hex: string): string | null {
    const hsl = hexToHslExact(hex);
    return hsl ? `${hsl.h} ${hsl.s}% ${hsl.l}%` : null;
}

export function channelsToHex(value: string | null | undefined): string {
    const hsl = parseChannels(value);
    return hsl ? hslToHex(hsl.h, hsl.s, hsl.l) : '#000000';
}

export const cssColor = (channels: string | undefined) => (channels ? `hsl(${channels})` : 'transparent');

const toRgb = (value: string | undefined) =>
    [1, 3, 5].map((at) => Number.parseInt(channelsToHex(value).slice(at, at + 2), 16));

/** A see-through colour ("252 56% 57% / 0.1") as the solid one a person sees when it lies on `surface`. */
export function solidOn(value: string, surface: string | undefined): string {
    const alpha = /\/\s*([\d.]+)(%?)/.exec(value);
    if (!alpha) return value;
    const share = Number(alpha[1]) / (alpha[2] ? 100 : 1);
    const under = toRgb(surface);
    const mixed = toRgb(value).map((part, index) => Math.round(part * share + under[index] * (1 - share)));
    return hexToChannels(`#${mixed.map((part) => part.toString(16).padStart(2, '0')).join('')}`) ?? value;
}

/** A palette with every see-through colour laid on the card, where almost all of them are used. */
export function solidColours(colours: Record<string, string | undefined>): Record<string, string> {
    return Object.fromEntries(
        Object.entries(colours).flatMap(([key, value]) => (value ? [[key, solidOn(value, colours.card)]] : [])),
    );
}

/** WCAG contrast of two channel strings, 1 to 21. */
export const contrast = (a: string | undefined, b: string | undefined) =>
    calculateContrastRatio(channelsToHex(a), channelsToHex(b));

export type Verdict = 'all' | 'large' | 'none';

/** Can this be read: at any size, only when it is large, or not at all. */
export const verdictOf = (ratio: number): Verdict => (ratio >= 4.5 ? 'all' : ratio >= 3 ? 'large' : 'none');

/**
 * The nearest shade of `colour` that reaches `target` against `other`: same hue and strength, lighter or darker,
 * whichever is closer. Null when neither end gets there.
 */
export function nearestReadable(colour: string, other: string, target = 4.5): string | null {
    const hsl = parseChannels(colour);
    if (!hsl) return null;
    for (let step = 0; step <= 200; step++) {
        for (const direction of [-1, 1]) {
            const l = hsl.l + direction * step * 0.5;
            if (l < 0 || l > 100) continue;
            const candidate = toChannels({ ...hsl, l });
            if (contrast(candidate, other) >= target) return candidate;
        }
    }
    return null;
}

const WHITE = '0 0% 100%';

/** The label colour that can be read on `fill`: white when it can be, else ink of the same hue. */
export function labelOn(fill: string): string {
    const h = parseChannels(fill)?.h ?? 0;
    const ink = toChannels({ h, s: 60, l: 7 });
    const onWhite = contrast(WHITE, fill);
    return onWhite >= 4.5 || onWhite >= contrast(ink, fill) ? WHITE : ink;
}

/** The colours one brand colour implies. The names are the engine's token names. */
export const LADDER_KEYS = [
    'primary',
    'primary-foreground',
    'primary-hover',
    'primary-active',
    'accent',
    'accent-foreground',
    'accent-line',
    'ring',
    'sidebar-accent',
    'sidebar-accent-foreground',
    'sidebar-ring',
    'chart-1',
] as const;

/**
 * Work out every step of the brand from one colour, for one scheme: the fill, its hover and its pressed shade, the soft
 * fill of a selected row with the line and the text that go on it, and the focus ring. The proportions are the default
 * system's own (themes/verdant.json); text steps are walked until they can be read.
 */
export function brandLadder(primary: string, scheme: Scheme): Record<(typeof LADDER_KEYS)[number], string> {
    const { h, s, l } = parseChannels(primary) ?? { h: 0, s: 0, l: 50 };
    const dark = scheme === 'dark';
    // Away from the page: darker in the light, lighter in the dark. A colour already at that end turns back.
    const deep = l < 12;
    const hover = dark ? l + (l > 84 ? -8 : 9) : l + (deep ? 8 : -5);
    const active = dark ? l - 7 : l + (deep ? 14 : -9);

    const accent = toChannels(
        dark ? { h, s: Math.min(s * 0.78, 46), l: 12.5 } : { h, s: clamp(s * 0.6, Math.min(s, 12), 62), l: 91 },
    );
    const text = toChannels(dark ? { h, s: s * 0.95, l: Math.max(l + 16, 63) } : { h, s, l: Math.min(l * 0.75, 30) });
    const accentForeground = nearestReadable(text, accent, 7) ?? text;
    const accentLine = toChannels(dark ? { h, s: Math.min(s * 0.78, 44), l: 25 } : { h, s: s * 0.52, l: 75 });
    const page = dark ? DEFAULT_COLORS_DARK.background : WHITE;
    const ringStart = toChannels({ h, s: s * 0.9, l: dark ? Math.max(l + 9, 55) : clamp(l + 9, 30, 52) });
    const ring = nearestReadable(ringStart, page, 3) ?? ringStart;

    return {
        primary,
        'primary-foreground': labelOn(primary),
        'primary-hover': toChannels({ h, s, l: hover }),
        'primary-active': toChannels({ h, s, l: active }),
        accent,
        'accent-foreground': accentForeground,
        'accent-line': accentLine,
        ring,
        'sidebar-accent': accent,
        'sidebar-accent-foreground': accentForeground,
        'sidebar-ring': ring,
        'chart-1': primary,
    };
}

/** The dark scheme's version of a brand colour: brighter and a little calmer, so it holds on a dark page. */
export function darkFrom(primary: string): string {
    const hsl = parseChannels(primary);
    if (!hsl) return primary;
    const l = hsl.l < 50 ? Math.max(47, hsl.l + 12) : Math.min(hsl.l + 4, 78);
    const start = toChannels({ h: hsl.h, s: hsl.s * 0.8, l });
    return nearestReadable(start, DEFAULT_COLORS_DARK.card ?? '0 0% 8%', 4.5) ?? start;
}

/** Repaint a kit from one brand colour. `both` picks the colour for the light and works out the dark one from it. */
export function applyBrandColour(tokens: Tokens, primary: string, scope: EditScope): Tokens {
    let next = tokens;
    if (scope !== 'dark') next = writeCategory(next, 'color', 'light', brandLadder(primary, 'light'));
    if (scope !== 'light') {
        const dark = scope === 'both' ? darkFrom(primary) : primary;
        next = writeCategory(next, 'color', 'dark', brandLadder(dark, 'dark'));
    }
    return next;
}

/** Everything grey: pages, cards, lines and quiet text. */
export const NEUTRAL_KEYS = [
    'background',
    'foreground',
    'card',
    'card-foreground',
    'popover',
    'popover-foreground',
    'muted',
    'muted-foreground',
    'subtle-foreground',
    'faint-foreground',
    'secondary',
    'secondary-foreground',
    'border',
    'input',
    'sidebar-background',
    'sidebar-foreground',
    'sidebar-border',
    'neutral',
    'neutral-text',
    'neutral-soft',
    'neutral-line',
    'chart-grid',
    'chart-axis',
    'chart-label',
] as const;

/** Lean the greys toward a hue: the default system's greys, turned to it, in both schemes. */
export function tintNeutrals(tokens: Tokens, hue: number): Tokens {
    let next = tokens;
    for (const scheme of SCHEMES) {
        const greys = scheme === 'dark' ? DEFAULT_COLORS_DARK : DEFAULT_COLORS_LIGHT;
        const turned = Object.fromEntries(
            NEUTRAL_KEYS.flatMap((key) => {
                const hsl = parseChannels(greys[key]);
                return hsl ? [[key, toChannels({ ...hsl, h: hue })]] : [];
            }),
        );
        next = writeCategory(next, 'color', scheme, turned);
    }
    return next;
}

/** One pair of colours that meet on screen. */
export interface ReadableCheck {
    id: string;
    /** Where the two meet, in plain words. */
    label: string;
    text: string;
    surface: string;
    ratio: number;
    verdict: Verdict;
    /** The smallest change that makes it readable: which token, and its new value. */
    fix: { key: string; value: string } | null;
}

/** The pairs worth checking in one palette, worst news included, each with the smallest fix. */
export function readableChecks(palette: Record<string, string | undefined>): ReadableCheck[] {
    const colours: Record<string, string | undefined> = solidColours(palette);
    const pairs: Array<[id: string, label: string, text: string, surface: string, moves: 'text' | 'surface']> = [
        ['button', 'The label on a button', 'primary-foreground', 'primary', 'surface'],
        ['link', 'A link on a card', 'accent-foreground', 'card', 'text'],
        ['selected', 'A selected row', 'accent-foreground', 'accent', 'text'],
        ['quiet', 'Quiet text on the page', 'muted-foreground', 'background', 'text'],
    ];
    return pairs.flatMap(([id, label, textKey, surfaceKey, moves]) => {
        const text = colours[textKey];
        const surface = colours[surfaceKey];
        if (!text || !surface) return [];
        const ratio = contrast(text, surface);
        const verdict = verdictOf(ratio);
        const key = moves === 'text' ? textKey : surfaceKey;
        const value =
            verdict === 'all' ? null : nearestReadable(colours[key] as string, moves === 'text' ? surface : text);
        return [{ id, label, text, surface, ratio, verdict, fix: value ? { key, value } : null }];
    });
}

// ---------------------------------------------------------------------------
// Type. The old editor stored words ("tight") that are not CSS; read them, write values.
// ---------------------------------------------------------------------------

const LINE_HEIGHT_WORDS: Record<string, string> = { tight: '1.1', normal: '1.5', relaxed: '1.6', loose: '2' };
const TRACKING_WORDS: Record<string, string> = {
    tighter: '-0.05em',
    tight: '-0.025em',
    normal: '0em',
    wide: '0.025em',
    wider: '0.05em',
};
const WEIGHT_WORDS: Record<string, string> = {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    black: '900',
};

export const lineHeightOf = (value: string | undefined, fallback: string) =>
    Number.parseFloat(LINE_HEIGHT_WORDS[value ?? ''] ?? value ?? fallback) || Number.parseFloat(fallback);
export const trackingOf = (value: string | undefined) =>
    Number.parseFloat(TRACKING_WORDS[value ?? ''] ?? value ?? '0') || 0;
export const weightOf = (value: string | number | undefined, fallback: string) =>
    WEIGHT_WORDS[String(value)] ?? (value === undefined ? fallback : String(value));

/** The first face of a stack, without its quotes: `'Archivo', sans-serif` is Archivo. */
export const faceName = (family: string | undefined) => (family ?? 'Inter').split(',')[0].replace(/['"]/g, '').trim();
