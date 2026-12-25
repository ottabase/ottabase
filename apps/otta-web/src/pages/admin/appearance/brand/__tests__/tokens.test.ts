import { PRESET_MAP } from '@ottabase/brand-engine';
import { describe, expect, it } from 'vitest';
import {
    applyBrandColour,
    brandLadder,
    channelsToHex,
    contrast,
    darkFrom,
    effectiveTokens,
    hexToChannels,
    LADDER_KEYS,
    lineHeightOf,
    mergeOverPreset,
    nearestReadable,
    parentChain,
    parseTokens,
    presetOf,
    readableChecks,
    readCategory,
    setDisabled,
    setSplit,
    solidOn,
    themeOf,
    tintNeutrals,
    trackingOf,
    writeCategory,
    writeOver,
} from '../tokens';

describe('reading and writing one category', () => {
    it('changes a shared radius while the shadows are set per scheme', () => {
        // The default preset is this shape. One switch for all three used to throw on it, and the radius never changed.
        const tokens = { radius: '0.75rem', shadow: { light: { sm: 'a' }, dark: { sm: 'b' } } };
        const next = writeCategory(tokens, 'radius', 'both', '1rem');
        expect(next.radius).toBe('1rem');
        expect(writeCategory(next, 'shadow', 'both', { sm: 'c' }).shadow).toEqual({
            light: { sm: 'c' },
            dark: { sm: 'c' },
        });
    });

    it('gives each scheme its own copy the first time only one is edited', () => {
        const next = writeCategory({ spacing: { card: '1rem' } }, 'spacing', 'dark', { card: '2rem' });
        expect(next.spacing).toEqual({ light: { card: '1rem' }, dark: { card: '2rem' } });
        expect(setSplit(next, 'spacing', false).spacing).toEqual({ card: '1rem' });
    });

    it('drops the disabled block with its last flag', () => {
        const off = setDisabled({}, 'motion', true);
        expect(off).toEqual({ disabled: { motion: true } });
        expect(setDisabled(off, 'motion', false)).toEqual({});
    });

    it('tells broken JSON from an empty kit', () => {
        expect(parseTokens('')).toEqual({});
        expect(parseTokens('{"radius":')).toBeNull();
        expect(parseTokens('[1]')).toBeNull();
    });
});

describe('one brand colour, the whole ladder', () => {
    const hexes = ['#0c7a53', '#e11d48', '#facc15', '#111111', '#f5f5f5', '#2563eb', '#7dd3fc'];

    it('keeps the exact hex a person typed', () => {
        for (const hex of hexes) expect(channelsToHex(hexToChannels(hex))).toBe(hex);
    });

    it.each(hexes)('writes every step for %s, and each can be read where it is used', (hex) => {
        for (const scheme of ['light', 'dark'] as const) {
            const primary = hexToChannels(hex)!;
            const ladder = brandLadder(scheme === 'dark' ? darkFrom(primary) : primary, scheme);
            expect(Object.keys(ladder).sort()).toEqual([...LADDER_KEYS].sort());
            expect(contrast(ladder['primary-foreground'], ladder.primary)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(ladder['accent-foreground'], ladder.accent)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(ladder.ring, scheme === 'dark' ? '0 0% 5%' : '0 0% 100%')).toBeGreaterThanOrEqual(2.9);
            expect(ladder['primary-hover']).not.toBe(ladder.primary);
        }
    });

    it('survives the server filling the gaps from the preset', () => {
        // A red kit on a green preset: anything the edit left out would come back green.
        const edited = applyBrandColour({}, hexToChannels('#e11d48')!, 'both');
        const stored = mergeOverPreset(edited, 'verdant');
        for (const scheme of ['light', 'dark'] as const) {
            const colours = themeOf(stored, scheme).colors as Record<string, string>;
            const own = readCategory<Record<string, string>>(edited, 'color', scheme)!;
            for (const key of LADDER_KEYS) expect(colours[key]).toBe(own[key]);
            for (const key of ['primary-hover', 'accent', 'ring', 'chart-1']) {
                expect(colours[key]).not.toBe(PRESET_MAP.verdant.colors[scheme][key]);
            }
        }
    });

    it('keeps the rest of a category the preset gave when one part of it is edited', () => {
        const next = writeOver({}, 'rose', 'typography', 'both', { heading: { fontFamily: 'Sora' } });
        const stored = themeOf(mergeOverPreset(next, 'rose'), 'light');
        expect(stored.typography.heading.fontFamily).toBe('Sora');
        expect(stored.typography.body.fontFamily).toBe('Nunito Sans');
    });

    it('leaves the light alone when only the dark is picked', () => {
        const next = applyBrandColour({}, hexToChannels('#e11d48')!, 'dark');
        expect(readCategory(next, 'color', 'light')).toEqual({});
        expect(readCategory<Record<string, string>>(next, 'color', 'dark')!.primary).toBe(hexToChannels('#e11d48'));
    });

    it('turns the greys to a hue without changing how light they are', () => {
        const next = readCategory<Record<string, string>>(tintNeutrals({}, 20), 'color', 'light')!;
        expect(next.border).toBe('20 13% 87%');
        expect(next.primary).toBeUndefined();
    });
});

describe('the verdict on a pair of colours', () => {
    it('finds the smallest step that can be read', () => {
        const fixed = nearestReadable('48 96% 53%', '0 0% 100%')!;
        expect(contrast(fixed, '0 0% 100%')).toBeGreaterThanOrEqual(4.5);
        expect(fixed.startsWith('48 96%')).toBe(true);
    });

    it('names the pair that fails and moves the colour, not the label', () => {
        const checks = readableChecks({ primary: '48 96% 53%', 'primary-foreground': '0 0% 100%' });
        expect(checks).toHaveLength(1);
        expect(checks[0]).toMatchObject({ id: 'button', verdict: 'none', fix: { key: 'primary' } });
    });

    it('judges a see-through colour as it looks on the card', () => {
        // Midnight's soft fill is its brand colour at 10%: nearly white, not violet
        expect(channelsToHex(solidOn('252 56% 57% / 0.1', '0 0% 100%'))).toBe('#f0eefa');
        expect(solidOn('10 20% 30%', '0 0% 100%')).toBe('10 20% 30%');
    });

    it('has nothing to say about the default system', () => {
        const checks = readableChecks(themeOf({}, 'light').colors as Record<string, string>);
        expect(checks.map((check) => check.verdict)).toEqual(['all', 'all', 'all', 'all']);
    });
});

describe('presets and parents', () => {
    it('knows the default preset although it is stored as null', () => {
        const tokens = { color: PRESET_MAP.default.colors };
        expect(presetOf({ themePresetId: null }, tokens)).toEqual({ id: 'default', changed: false });
        expect(presetOf({ themePresetId: null }, {})).toEqual({ id: 'verdant', changed: false });
        expect(presetOf({ themePresetId: 'neo' }, applyBrandColour({}, '10 80% 40%', 'both'))).toEqual({
            id: 'neo',
            changed: true,
        });
    });

    it('lays a kit over its parents, oldest first, and stops at a loop', () => {
        const kits = [
            { id: 'root', tokensJson: '{"radius":"2px","spacing":{"card":"9px"}}' },
            { id: 'mid', parentBrandKitId: 'root', tokensJson: '{"radius":"4px"}' },
            { id: 'loop', parentBrandKitId: 'loop', tokensJson: '{}' },
        ];
        const kit = { id: 'leaf', parentBrandKitId: 'mid', tokensJson: '{}' };
        expect(parentChain(kit, kits).map((parent) => parent.id)).toEqual(['root', 'mid']);
        expect(effectiveTokens(kit, kits)).toEqual({ radius: '4px', spacing: { card: '9px' } });
        expect(parentChain(kits[2], kits)).toEqual([]);
    });
});

describe('type values', () => {
    it('reads the words the old editor stored as the CSS they meant', () => {
        expect(lineHeightOf('tight', '1.2')).toBe(1.1);
        expect(lineHeightOf(undefined, '1.2')).toBe(1.2);
        expect(trackingOf('wide')).toBe(0.025);
        expect(trackingOf('-0.03em')).toBe(-0.03);
    });
});
