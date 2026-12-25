/** What the studio's panels share: the kit being edited, how to change it, and what counts as a change to each part. */

import { PRESET_MAP, type PresetTheme, type ResolvedBrandTheme } from '@ottabase/brand-engine';
import { parseTokens, readCategory, type EditScope, type Scheme, type Tokens } from './tokens';

export interface Studio {
    /** The kit's own tokens: only what it says for itself. */
    tokens: Tokens;
    /** The same, with its parents and its preset under it: what the app will use. */
    effective: Tokens;
    /** `effective`, resolved, per scheme. */
    themes: Record<Scheme, ResolvedBrandTheme>;
    /** The preset it started from, and whether its colours have moved since. */
    preset: { id: string | null; changed: boolean };
    /** The kit it follows, when it has one. */
    parent: { id: string; name: string } | null;
    /** The scheme being looked at, which is also the one a per-scheme control edits. */
    scheme: Scheme;
    setScheme: (scheme: Scheme) => void;
    /** Write to one category, starting from the preset's when the kit has none of its own. */
    write: (key: string, scope: EditScope, value: unknown) => void;
    edit: (change: (tokens: Tokens) => Tokens) => void;
    /** Show tokens in the preview without choosing them; null goes back to the kit. */
    tryOn: (tokens: Tokens | null) => void;
    /** Play the preview's motion. */
    play: () => void;
}

/** The token categories each panel is about. */
export const PART_KEYS = {
    colour: ['color', 'palette', 'aliases'],
    type: ['typography', 'typeScale', 'textStyles', 'fontFaces'],
    shape: ['radius', 'shadow', 'spacing', 'border'],
    motion: ['motion', 'interaction'],
    pointer: ['cursors'],
} as const;
export type Part = keyof typeof PART_KEYS;

export const presetName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** A preset's value for a category, under the token's own name (the files say `shadows` and `colors`). */
export function presetValue(id: string, key: string): unknown {
    const preset = PRESET_MAP[id] as (PresetTheme & Record<string, unknown>) | undefined;
    if (!preset) return undefined;
    return key === 'color' ? preset.colors : key === 'shadow' ? preset.shadows : preset[key];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** True when the kit says something in this part that its preset does not. */
export function differsFromPreset(tokens: Tokens, presetId: string | null, part: Part): boolean {
    if (!presetId) return false;
    return PART_KEYS[part].some((key) => tokens[key] !== undefined && !same(tokens[key], presetValue(presetId, key)));
}

/** Put a part back to the preset's values. They are written out, because a kit from "Default" has no preset stored. */
export function resetToPreset(tokens: Tokens, presetId: string, part: Part): Tokens {
    const next = { ...tokens };
    for (const key of PART_KEYS[part]) {
        const value = presetValue(presetId, key);
        if (value === undefined) delete next[key];
        else next[key] = value;
    }
    return next;
}

/** The fields Save sends. Logos are not here: an upload is stored at once. */
export interface KitDraft {
    name: string;
    brandName: string;
    tagline: string;
    parentBrandKitId: string | null;
    tokensJson: string;
    themePresetId: string | null;
    defaultColorScheme: 'light' | 'dark' | 'system';
    allowDarkModeToggle: boolean;
    customCss: string;
    hideOttabaseBranding: boolean;
}

/** The parts of a kit that differ between two drafts, in words, for the save bar (`NotSaved`). */
export function changedParts(before: KitDraft, after: KitDraft): string[] {
    const parts: string[] = [];
    const add = (name: string, changed: boolean) => changed && parts.push(name);
    const moved = (...fields: Array<keyof KitDraft>) => fields.some((field) => before[field] !== after[field]);
    add('name', moved('name', 'brandName', 'tagline'));
    add('parent', moved('parentBrandKitId'));
    add('starting point', moved('themePresetId'));
    if (moved('tokensJson')) {
        const a = parseTokens(before.tokensJson) ?? {};
        const b = parseTokens(after.tokensJson);
        if (!b) add('raw tokens', true);
        else {
            const known = Object.values(PART_KEYS).flat() as string[];
            for (const part of Object.keys(PART_KEYS) as Part[]) {
                add(
                    part === 'pointer' ? 'cursors' : part,
                    PART_KEYS[part].some((key) => !same(a[key], b[key])),
                );
            }
            add(
                'other tokens',
                [...new Set([...Object.keys(a), ...Object.keys(b)])].some(
                    (key) => !known.includes(key) && !same(a[key], b[key]),
                ),
            );
        }
    }
    add('behaviour', moved('defaultColorScheme', 'allowDarkModeToggle', 'hideOttabaseBranding'));
    add('CSS', moved('customCss'));
    return parts;
}

/** One category as the preview's scheme sees it, or both schemes' when they share it. */
export const read = <T>(studio: Studio, key: string, scheme: Scheme = studio.scheme) =>
    readCategory<T>(studio.effective, key, scheme);
