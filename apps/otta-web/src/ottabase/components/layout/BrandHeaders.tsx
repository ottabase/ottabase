import { BrandName } from '@/components/BrandName';
import { CommandPaletteTrigger } from '@/components/CommandPalette';
import { useSession } from '@/lib/auth';
import { useBrand } from '@ottabase/brand-engine-react';
import type { ResolvedMenuSlotData } from '@ottabase/ottamenu/render';
import { MenuSlotRenderer } from '@ottabase/ottamenu/render';
import { useLayoutSlots } from '@ottabase/ottalayout/react';
import { Link, useLocation } from '@tanstack/react-router';
import { memo, useEffect, useState } from 'react';
import { AccountMenu } from './AccountMenu';
import { ControlsSection } from './ControlsSection';
import { HeaderLinks } from './NavLinks';

/** True once the page has moved: at the top the header is part of the page, after that it floats above it. */
function useScrolled(): boolean {
    const [scrolled, setScrolled] = useState(false);
    useEffect(() => {
        const read = () => setScrolled(window.scrollY > 4);
        read();
        window.addEventListener('scroll', read, { passive: true });
        return () => window.removeEventListener('scroll', read);
    }, []);
    return scrolled;
}

/** The links between the app's name and the controls: the bound `header-nav` menu, else the static links. */
function HeaderNav({ showNav, menuAlways }: { showNav: boolean; menuAlways: boolean }) {
    const { isAuthenticated } = useSession();
    const { pathname } = useLocation();
    const { config } = useBrand();
    const staticNav = showNav ? (
        <nav aria-label="Main" className="hidden min-w-0 flex-1 md:flex">
            <HeaderLinks />
        </nav>
    ) : null;

    if (!config?.menuSlots || !(menuAlways || showNav)) return staticNav;
    return (
        <MenuSlotRenderer
            slot="header-nav"
            menuSlots={config.menuSlots as Record<string, ResolvedMenuSlotData[]> | undefined}
            options={{ isAuthenticated: !!isAuthenticated, pathname }}
            fallback={staticNav}
            className="hidden min-w-0 flex-1 items-center gap-1 md:flex"
        />
    );
}

/**
 * One line across the whole window: the app, where you can go, and your tools. It never changes width, so nothing in it
 * moves when you go from page to page. In an area with a rail (admin, studio) the links make way for the trail, which is
 * the page's way back (the `breadcrumbs` slot).
 */
function HeaderFrame({
    leading,
    sticky,
    nav,
    account,
}: {
    leading?: React.ReactNode;
    sticky: boolean;
    nav: React.ReactNode;
    account: React.ReactNode;
}) {
    const scrolled = useScrolled();
    const trail = useLayoutSlots().slots.breadcrumbs;
    return (
        <header
            data-scrolled={scrolled || undefined}
            className={`@container/header z-40 border-b border-transparent bg-background transition duration-normal ease-theme data-[scrolled]:border-border ${sticky ? 'sticky top-0' : ''}`}
        >
            <div className="flex h-[var(--header-h)] items-center gap-2 px-3 md:px-5">
                {leading}
                {/* On a phone the mark stands alone: half a name is worse than none. The menu has the whole of it.
                    Container queries in rem, not breakpoints: text set to 200% needs the room of a phone half as wide. */}
                <Link
                    to="/"
                    className="group flex min-w-0 shrink items-center rounded-md px-0.5 md:max-w-[15rem] md:shrink-0"
                >
                    <BrandName nameClassName="@max-[27rem]/header:sr-only" />
                </Link>
                {trail ?? <div className="ml-1 flex min-w-0 flex-1 lg:ml-3">{nav}</div>}
                <div className="ml-auto flex shrink-0 items-center gap-1.5 @max-[15rem]/header:gap-0.5">
                    {/* What yields on the narrowest header is in the menu: DrawerNav */}
                    <CommandPaletteTrigger className="@max-[15rem]/header:hidden" />
                    <ControlsSection />
                    {account}
                </div>
            </div>
        </header>
    );
}

export const TopbarHeader = memo(function TopbarHeader({
    showNav,
    leading,
    sticky = true,
}: {
    showNav: boolean;
    leading?: React.ReactNode;
    sticky?: boolean;
}) {
    return (
        <HeaderFrame
            leading={leading}
            sticky={sticky}
            // A bound header-nav menu always shows, even when the layout keeps its navigation in the sidebar.
            nav={<HeaderNav showNav={showNav} menuAlways />}
            account={<AccountMenu />}
        />
    );
});

export const MinimalHeader = memo(function MinimalHeader({
    leading,
    showNav = false,
    sticky = true,
}: {
    leading?: React.ReactNode;
    sticky?: boolean;
    /** When true, render header-nav menu slot (or static nav) — e.g. homepage with navigation: topbar */
    showNav?: boolean;
}) {
    return (
        <HeaderFrame
            leading={leading}
            sticky={sticky}
            nav={<HeaderNav showNav={showNav} menuAlways={false} />}
            account={<AccountMenu variant="compact" />}
        />
    );
});
