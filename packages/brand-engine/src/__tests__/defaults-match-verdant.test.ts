import { describe, expect, it } from 'vitest';
import { buildCSSVarMap, getThemeByName, registerBuiltInThemes, resolveTheme, type BrandTheme } from '../index';

describe('the engine without a theme', () => {
    // A kit that says nothing falls back to these. If they drift from Verdant, an app changes its corners or its
    // colours the moment the kit's stylesheet lands on top of the first paint.
    it.each(['light', 'dark'] as const)('draws Verdant in %s', (mode) => {
        registerBuiltInThemes();
        const verdant = buildCSSVarMap(resolveTheme({ base: getThemeByName('verdant')!, mode }), mode);
        const bare = buildCSSVarMap(resolveTheme({ base: { name: 'bare', tokens: {} } as BrandTheme, mode }), mode);
        // The theme's colours did arrive: the comparison below is not a set of defaults with itself
        expect(getThemeByName('verdant')!.tokens.color).toBeDefined();
        delete bare['--layout-navigation']; // not a look: the frame of a page comes from its layout rule
        // What a theme may leave out (links, selection, scrollbars) comes from @ottabase/ui's stylesheet instead
        expect(verdant).toMatchObject(bare);
    });
});
