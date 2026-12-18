import { useSession } from '@/lib/auth';
import { useBrand } from '@ottabase/brand-engine-react';
import type { ResolvedMenuSlotData } from '@ottabase/ottamenu/render';
import { MenuSlotRenderer } from '@ottabase/ottamenu/render';
import { APP_META } from '@/ottabase/config';
import { Button, Sheet, SheetContent, SheetTitle, SheetTrigger } from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import { AccountLinks } from './AccountMenu';
import { getNavLinks } from './layout.constants';

/**
 * `withAccount` is the headerless layout: the drawer is the only chrome, so it lists the account links too.
 * `forHeaderNav` is the phone menu of a layout whose links sit in the header: with no `mobile-nav` menu bound, the
 * drawer lists the `header-nav` menu, so a phone reaches the same links a desktop header shows.
 */
export function DrawerNav({
    withAccount = false,
    forHeaderNav = false,
}: {
    withAccount?: boolean;
    forHeaderNav?: boolean;
}) {
    const { isAuthenticated } = useSession();
    const location = useLocation();
    const { config } = useBrand();
    const [open, setOpen] = useState(false);

    const links = getNavLinks();
    const staticNav = links.map((link) => {
        const isActive = location.pathname === link.to || (link.to !== '/' && location.pathname.startsWith(link.to));
        return (
            <Link
                key={link.to}
                to={link.to}
                aria-current={isActive ? 'page' : undefined}
                className={`h-8 px-2.5 text-sm font-medium rounded-md inline-flex items-center transition duration-fast ease-theme ${
                    isActive
                        ? 'bg-accent font-semibold text-accent-foreground'
                        : 'text-subtle-foreground hover:bg-muted hover:text-foreground'
                }`}
                onClick={() => setOpen(false)}
            >
                {link.label}
            </Link>
        );
    });

    const menuSlots = config?.menuSlots as Record<string, ResolvedMenuSlotData[]> | undefined;
    const options = { isAuthenticated: !!isAuthenticated, pathname: location.pathname };
    const navContent = menuSlots ? (
        <MenuSlotRenderer
            slot="mobile-nav"
            menuSlots={menuSlots}
            options={options}
            fallback={
                forHeaderNav ? (
                    <MenuSlotRenderer
                        slot="header-nav"
                        menuSlots={menuSlots}
                        options={options}
                        renderType="sidebar"
                        fallback={staticNav}
                        className="flex flex-col gap-0.5"
                    />
                ) : (
                    staticNav
                )
            }
            className="flex flex-col gap-0.5"
        />
    ) : (
        staticNav
    );

    // A modal Sheet (portalled to <body>, so the sticky header's blur does not clip it): focus moves in on open, Tab
    // stays inside, Escape closes it, and the trigger gets focus back on close.
    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="sm" className="h-9 w-9 px-0" title="Open menu" aria-label="Open menu">
                    <Menu className="h-5 w-5" />
                </Button>
            </SheetTrigger>
            <SheetContent
                side="left"
                aria-describedby={undefined}
                className="w-64 gap-0 border-border/60 bg-sidebar p-0 sm:max-w-64"
            >
                <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                <div className="flex items-center p-4 pr-12 border-b border-border/60">
                    <span className="text-sm font-semibold">{APP_META.appName}</span>
                </div>
                {/* A link from a bound menu has no handler of its own: choosing any link closes the drawer. */}
                <nav
                    className="flex flex-col gap-0.5 p-3 overflow-y-auto flex-1"
                    onClick={(event) => {
                        if ((event.target as HTMLElement).closest('a')) setOpen(false);
                    }}
                >
                    {navContent}
                </nav>
                {withAccount && (
                    <div className="border-t border-border/60 p-3">
                        <AccountLinks onNavigate={() => setOpen(false)} />
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
