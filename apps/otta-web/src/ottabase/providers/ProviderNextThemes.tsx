import { ReactNode, useEffect } from 'react';
import { useBrand } from '@ottabase/brand-engine-react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';

const STORAGE_KEY = 'ottabase.theme';

interface NextThemesWrapperProps {
    children: ReactNode;
    storagePrefix?: string;
}

/**
 * next-themes wrapper honoring the brand kit's dark-mode configuration:
 * `defaultColorScheme` ('light' | 'dark' | 'system') sets the default room.
 * A returning visitor's stored choice (storageKey) still wins — next-themes
 * only uses defaultTheme when no stored value exists.
 */
/** What this visitor chose, if they did. A browser that forbids storage has no choice to keep. */
function choice(): string | null {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

/**
 * next-themes reads its default once, on mount. A kit that loads after that and asks for light or dark is applied here.
 * `locked` is a kit whose visitors cannot switch: a choice stored earlier gives way to the kit's.
 */
function KitScheme({ scheme, locked }: { scheme: string | null | undefined; locked: boolean }) {
    const { theme, setTheme } = useTheme();
    useEffect(() => {
        if (!scheme || theme === scheme) return;
        const chosen = choice();
        if (!locked && (chosen || theme !== 'system')) return;
        setTheme(scheme);
        // setTheme writes it down as the visitor's own. It is the kit's: when the kit changes, so does their page.
        if (!chosen) localStorage.removeItem(STORAGE_KEY);
    }, [scheme, locked, theme, setTheme]);
    return null;
}

const ProviderNextThemes = ({ children }: NextThemesWrapperProps) => {
    const { config } = useBrand();
    // Until the kit is here, follow the device: a first visit in the dark must not open on a white page.
    const defaultScheme = config?.defaultColorScheme ?? 'system';

    return (
        <NextThemesProvider
            attribute="class"
            storageKey={STORAGE_KEY}
            defaultTheme={defaultScheme}
            enableSystem
            disableTransitionOnChange={false}
        >
            <KitScheme scheme={config?.defaultColorScheme} locked={config?.allowDarkModeToggle === false} />
            {children}
        </NextThemesProvider>
    );
};

export default ProviderNextThemes;
