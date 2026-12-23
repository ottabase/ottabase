import { describe, expect, it } from 'vitest';
import { buildCSSVarMap, getThemeByName, PRESET_MAP, registerBuiltInThemes, resolveTheme } from '../index';
import { calculateContrastRatio, hslToHex, parseHslChannels } from '../colors';

/** What is read on what in the kit. A preset that fails one of these makes a part of the app unreadable. */
const TEXT_ON: [text: string, ground: string][] = [
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'card'],
    ['muted-foreground', 'muted'],
    ['faint-foreground', 'background'], // placeholders, the hint beside a label
    ['faint-foreground', 'card'],
    ['faint-foreground', 'popover'],
    ['secondary-foreground', 'secondary'],
    ['primary-foreground', 'primary'],
    ['accent-foreground', 'accent'], // a selected item
    ['accent-foreground', 'background'], // a link
    ['accent-foreground', 'card'],
    ['sidebar-foreground', 'sidebar-background'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
    ...['success', 'warning', 'destructive', 'info', 'smoke', 'neutral'].map((tone): [string, string] => [
        `${tone}-text`,
        `${tone}-soft`,
    ]),
];

/** A colour as it is seen: a tint (`… / 0.1`) is mixed with what lies under it. */
function seen(value: string, under: string): string {
    const { h, s, l, alpha } = parseHslChannels(value)!;
    const top = hslToHex(h, s, l);
    if (alpha === undefined) return top;
    const share = alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha);
    const channel = (at: number) =>
        Math.round(parseInt(top.slice(at, at + 2), 16) * share + parseInt(under.slice(at, at + 2), 16) * (1 - share));
    return `#${[1, 3, 5].map((at) => channel(at).toString(16).padStart(2, '0')).join('')}`;
}

describe.each(Object.keys(PRESET_MAP))('the %s preset', (name) => {
    registerBuiltInThemes();

    it.each(['light', 'dark'] as const)('can be read in %s', (mode) => {
        const vars = buildCSSVarMap(resolveTheme({ base: getThemeByName(name)!, mode }), mode);
        const page = seen(vars['--background'], '#ffffff');
        const tooClose = TEXT_ON.map(([text, ground]) => {
            const under = seen(vars[`--${ground}`], page);
            return {
                pair: `${text} on ${ground}`,
                ratio: calculateContrastRatio(seen(vars[`--${text}`], under), under),
            };
        }).filter(({ ratio }) => ratio < 4.5);
        expect(tooClose).toEqual([]);
    });
});
