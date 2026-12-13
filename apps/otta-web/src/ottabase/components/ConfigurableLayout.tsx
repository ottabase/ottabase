// ---------------------------------------------------------------------------
// ConfigurableLayout – Renders layout structure from LayoutConfig
// Uses expanded config fields + layout slots from @ottabase/ottalayout
// ---------------------------------------------------------------------------

import { ReferralTracker } from '@/components/ReferralTracker'; // otta:only referrals
import { PACKAGES_ENABLED } from '@/ottabase/config'; // otta:only referrals
import { useBrand } from '@ottabase/brand-engine-react';
import type { LayoutConfig } from '@ottabase/ottalayout';
import {
    accountPlacement,
    contentWidthClass,
    containerPaddingClass,
    densityPadding,
    sidebarWidthClass,
} from '@ottabase/ottalayout';
import { LayoutSlot } from '@ottabase/ottalayout/react';
import { memo, useMemo } from 'react';
import { AccountMenu } from './layout/AccountMenu';
import { BrandFooter } from './layout/BrandFooter';
import { MinimalHeader, TopbarHeader } from './layout/BrandHeaders';
import { DrawerNav } from './layout/DrawerNav';
import { SidebarNav } from './layout/SidebarNav';

export interface ConfigurableLayoutProps {
    config: LayoutConfig;
    children: React.ReactNode;
}

/**
 * Renders the app shell from LayoutConfig.
 * Used by @ottabase/brand-engine-react LayoutResolver.
 */
export const ConfigurableLayout = memo(function ConfigurableLayout({ config, children }: ConfigurableLayoutProps) {
    const header = config?.header ?? 'topbar';
    const navigation = config?.navigation ?? 'topbar';
    const cw = config?.contentWidth ?? 'lg';
    const showFooter = config?.footer ?? true;
    const density = config?.density ?? 'comfy';
    const sticky = config?.headerSticky ?? header === 'topbar';
    const center = config?.centerContent ?? false;
    const cPadding = config?.containerPadding ?? 'md';

    const cwClass = contentWidthClass(cw);
    const paddingClass = densityPadding(density);
    const cPaddingClass = containerPaddingClass(cPadding);

    const hasSidebar = navigation === 'sidebar';
    const hasDrawer = navigation === 'drawer';
    const navInHeader = navigation === 'topbar';
    // The account menu sits in the first chrome the layout has; without a header that is the sidebar or drawer.
    const account = accountPlacement({ header, navigation, floatingAccount: config?.floatingAccount });

    // The sidebar header shows links only from a header-nav menu the brand has bound.
    const { config: brand } = useBrand();
    const headerNavBound = Boolean((brand?.menuSlots as Record<string, unknown[]> | undefined)?.['header-nav']?.length);

    // Header links are hidden below md, so a layout that keeps its navigation in the header gets the drawer's
    // menu button there instead. A drawer layout shows the button at every width.
    const drawerTrigger = useMemo(() => {
        if (hasDrawer) return <DrawerNav />;
        if (!navInHeader) return undefined;
        return (
            <div className="md:hidden">
                <DrawerNav forHeaderNav />
            </div>
        );
    }, [hasDrawer, navInHeader]);

    return (
        <div className="min-h-screen bg-background font-sans flex flex-col">
            {/* otta:begin referrals */}
            {PACKAGES_ENABLED.referrals && <ReferralTracker />}
            {/* otta:end referrals */}

            {/* Announcement slot – pages can inject banners here */}
            <LayoutSlot name="announcement" />

            {header === 'topbar' && (
                <TopbarHeader showNav={navInHeader} containerClass={cwClass} leading={drawerTrigger} sticky={sticky} />
            )}
            {header === 'sidebar' && (
                // This header shows no default links, only a bound header-nav menu: without one there is
                // nothing for a phone menu to stand in for.
                <TopbarHeader
                    showNav={false}
                    containerClass={cwClass}
                    leading={hasDrawer || headerNavBound ? drawerTrigger : undefined}
                    sticky={sticky}
                />
            )}
            {header === 'minimal' && (
                <MinimalHeader containerClass={cwClass} leading={drawerTrigger} showNav={navInHeader} />
            )}
            {header === 'none' && hasDrawer && (
                <div className="fixed top-4 left-4 z-40">
                    <DrawerNav withAccount={account === 'drawer'} />
                </div>
            )}
            {account === 'floating' && (
                <div className="fixed top-4 right-4 z-40">
                    <AccountMenu variant="floating" />
                </div>
            )}

            <div className="flex flex-col md:flex-row flex-1">
                {hasSidebar && (
                    <SidebarNav
                        widthClass={sidebarWidthClass(config?.sidebarWidth)}
                        withAccount={account === 'sidebar'}
                    />
                )}

                <main
                    className={`flex-1 min-w-0 mx-auto ${cPaddingClass} ${paddingClass} ${hasSidebar ? 'max-w-none w-full' : cwClass}`}
                >
                    {/* Toolbar + breadcrumbs slots – pages can inject toolbars here */}
                    <LayoutSlot name="breadcrumbs" />
                    <LayoutSlot name="toolbar" />

                    {center ? (
                        <div className="flex flex-1 items-center justify-center min-h-[60vh]">{children}</div>
                    ) : (
                        children
                    )}
                </main>

                {/* Right sidebar slot – pages can inject panels here */}
                <LayoutSlot name="sidebar-right" />
            </div>

            {showFooter && <BrandFooter containerClass={cwClass} />}
        </div>
    );
});
