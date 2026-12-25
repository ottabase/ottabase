import { act, fireEvent, render, screen } from '@testing-library/react';
import { useTheme } from 'next-themes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let config: { defaultColorScheme?: string; allowDarkModeToggle?: boolean } | null = null;
vi.mock('@ottabase/brand-engine-react', () => ({ useBrand: () => ({ config }) }));

import ProviderNextThemes from '../ProviderNextThemes';

const KEY = 'ottabase.theme';
function Page() {
    const { theme, setTheme } = useTheme();
    return <button onClick={() => setTheme('light')}>{theme}</button>;
}
const show = () => (
    <ProviderNextThemes>
        <Page />
    </ProviderNextThemes>
);

describe('the theme a brand kit asks for', () => {
    beforeEach(() => {
        localStorage.clear();
        config = null;
        vi.stubGlobal('matchMedia', () => ({
            matches: false,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('is applied when the kit arrives late, and is not written down as the visitor’s choice', () => {
        const { rerender } = render(show());
        expect(screen.getByRole('button').textContent).toBe('system');
        config = { defaultColorScheme: 'dark' };
        rerender(show());
        expect(screen.getByRole('button').textContent).toBe('dark');
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it('gives way to what the visitor chose', () => {
        config = { defaultColorScheme: 'dark' };
        const { rerender } = render(show());
        act(() => void fireEvent.click(screen.getByRole('button')));
        rerender(show());
        expect(screen.getByRole('button').textContent).toBe('light');
        expect(localStorage.getItem(KEY)).toBe('light');
    });

    it('overrules an old choice when visitors cannot switch', () => {
        localStorage.setItem(KEY, 'light');
        config = { defaultColorScheme: 'dark', allowDarkModeToggle: false };
        render(show());
        expect(screen.getByRole('button').textContent).toBe('dark');
    });
});
