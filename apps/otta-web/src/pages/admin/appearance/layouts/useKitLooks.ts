import type { ResolvedBrandTheme } from '@ottabase/brand-engine';
import { useTheme } from 'next-themes';
import { useMemo } from 'react';
import type { BrandKitItem } from '../brand/brandApi';
import { effectiveTokens, themeOf, type Scheme } from '../brand/tokens';

/** Each kit's resolved look in the scheme you are in, so a drawing of a page can wear it. */
export function useKitLooks(kits: BrandKitItem[]): { scheme: Scheme; looks: Map<string, ResolvedBrandTheme> } {
    const scheme: Scheme = useTheme().resolvedTheme === 'dark' ? 'dark' : 'light';
    const looks = useMemo(
        () => new Map(kits.map((kit) => [kit.id, themeOf(effectiveTokens(kit, kits), scheme, kit.themePresetId)])),
        [kits, scheme],
    );
    return { scheme, looks };
}
