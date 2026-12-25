import { ProviderUIMantine, type MantineThemePreset } from '@ottabase/ui-mantine';
import { atom, useAtomValue } from 'jotai';
import { useTheme } from 'next-themes';
import type { ReactNode } from 'react';

/** The element that carries Mantine's variables on the demo page, so its paints reach them. */
export const MANTINE_SCOPE = 'data-mantine-scope';

export const mantineThemePresetAtom = atom<MantineThemePreset>('app');

/** Mantine for one route. Nothing outside it loads Mantine or changes when it does. */
export function MantineLayout({ children }: { children: ReactNode }) {
    const { resolvedTheme } = useTheme();
    const preset = useAtomValue(mantineThemePresetAtom);

    return (
        <ProviderUIMantine
            colorScheme={resolvedTheme === 'dark' ? 'dark' : 'light'}
            baseTheme={preset}
            scope={`[${MANTINE_SCOPE}]`}
        >
            {children}
        </ProviderUIMantine>
    );
}
