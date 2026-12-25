import { APP_META } from '@/ottabase/config';
import { UNNAMED_BRAND } from '@ottabase/brand-engine';
import { useBrand } from '@ottabase/brand-engine-react';

export interface AppBrand {
    /** The kit's brand name, or the app's own when the kit has none. */
    name: string;
    tagline?: string;
    /** A wordmark that takes the place of the mark and the name. `dark` is left out when one drawing serves both. */
    logo?: { light: string; dark?: string };
    icon?: string;
    /** Whether a visitor may choose light or dark. */
    canSwitchScheme: boolean;
    /** Whether the footer says what the app is built with. */
    showBuiltWith: boolean;
}

/** What people see for a kit's brand name: a kit nobody named goes by the app's own name. */
export const brandNameOf = (name: string | null | undefined): string =>
    name && name !== UNNAMED_BRAND ? name : APP_META.appName;

/** What the brand kit of this address says about the shell: the header, the footer, the sign-in pages and the tab. */
export function useAppBrand(): AppBrand {
    const { config } = useBrand();
    const { primary, dark, icon } = config?.logos ?? {};
    const light = primary ?? dark;
    return {
        name: brandNameOf(config?.brandName),
        tagline: config?.tagline || APP_META.tagline || undefined,
        logo: light ? { light, dark: dark === light ? undefined : dark } : undefined,
        icon,
        canSwitchScheme: config?.allowDarkModeToggle !== false,
        showBuiltWith: !config?.hideOttabaseBranding,
    };
}
