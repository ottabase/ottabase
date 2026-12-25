import { BrandName } from '@/components/BrandName';
import { CommandPaletteTrigger } from '@/components/CommandPalette';
import { useSession } from '@/lib/auth';
import { useBrand } from '@ottabase/brand-engine-react';
import type { ResolvedMenuSlotData } from '@ottabase/ottamenu/render';
import { MenuSlotRenderer } from '@ottabase/ottamenu/render';
import { Button, Sheet, SheetContent, SheetTitle, SheetTrigger } from '@ottabase/ui';
import { useLocation } from '@tanstack/react-router';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import { AccountLinks } from './AccountMenu';
import { MenuControls } from './ControlsSection';
import { NavLinks } from './NavLinks';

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

    const staticNav = (
        <NavLinks
            className="flex-col gap-0.5"
            itemClassName="h-12 px-3.5 !text-xl font-heading tracking-[-0.03em]"
            onNavigate={() => setOpen(false)}
        />
    );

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

    // A modal Sheet: focus moves to the panel on open, so the first Tab is the first thing in it and not a control at its
    // foot. Tab stays inside, Escape closes it, and the trigger gets focus back on close.
    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="sm" className="h-9 w-9 px-0" aria-label="Open menu">
                    <Menu className="h-5 w-5" />
                </Button>
            </SheetTrigger>
            <SheetContent
                side="left"
                aria-describedby={undefined}
                // Never wider than the window, however large the text: the way out is at its right edge
                className="w-72 max-w-[calc(100vw-1.5rem)] gap-0 overflow-hidden bg-sidebar p-0 sm:max-w-72"
            >
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <div className="flex items-center gap-2.5 p-4 pr-12">
                    <BrandName />
                </div>
                <div className="px-3">
                    <CommandPaletteTrigger wide onOpen={() => setOpen(false)} />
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
                <MenuControls />
                {withAccount && (
                    <div className="border-t p-3">
                        <AccountLinks onNavigate={() => setOpen(false)} />
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
