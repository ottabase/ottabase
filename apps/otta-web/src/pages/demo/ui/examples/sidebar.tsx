import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupAction,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInput,
    SidebarInset,
    SidebarMenu,
    SidebarMenuAction,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSkeleton,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarProvider,
    SidebarRail,
    SidebarSeparator,
    SidebarTrigger,
    useSidebar,
} from '@ottabase/ui';
import { Ellipsis, Layers, Plus, Printer, Settings, Stamp } from 'lucide-react';
import { useState } from 'react';

const PLACES = [
    { name: 'Orders', icon: Printer, count: 14 },
    { name: 'Proofs', icon: Stamp, count: 3 },
    { name: 'Paper', icon: Layers },
];

/** Reads the rail from anywhere under the provider. */
function Says() {
    const { state } = useSidebar();
    return (
        <p className="text-sm text-muted-foreground">
            {state === 'expanded' ? 'Press the button, or Ctrl B, to fold it.' : 'Each icon has its name in a tip.'}
        </p>
    );
}

export default function SidebarExample() {
    const [place, setPlace] = useState('Orders');
    return (
        // The rail is fixed to the window. A transform makes this frame its window instead.
        <SidebarProvider className="h-[27rem] min-h-0 w-full overflow-hidden rounded-xl border [transform:translateZ(0)]">
            <Sidebar collapsible="icon" className="h-full">
                <SidebarHeader>
                    <SidebarInput
                        aria-label="Find a place"
                        placeholder="Find a place"
                        className="group-data-[collapsible=icon]:hidden"
                    />
                </SidebarHeader>
                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupLabel>Shop</SidebarGroupLabel>
                        <SidebarGroupAction aria-label="Add a place">
                            <Plus />
                        </SidebarGroupAction>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {PLACES.map(({ name, icon: Icon, count }) => (
                                    <SidebarMenuItem key={name}>
                                        <SidebarMenuButton
                                            tooltip={name}
                                            isActive={place === name}
                                            onClick={() => setPlace(name)}
                                        >
                                            <Icon />
                                            <span>{name}</span>
                                        </SidebarMenuButton>
                                        {count ? <SidebarMenuBadge>{count}</SidebarMenuBadge> : null}
                                        {name === 'Paper' && (
                                            <>
                                                <SidebarMenuAction aria-label="More about paper">
                                                    <Ellipsis />
                                                </SidebarMenuAction>
                                                <SidebarMenuSub>
                                                    <SidebarMenuSubItem>
                                                        <SidebarMenuSubButton href="#sidebar">
                                                            Cotton
                                                        </SidebarMenuSubButton>
                                                    </SidebarMenuSubItem>
                                                    <SidebarMenuSubItem>
                                                        <SidebarMenuSubButton href="#sidebar">
                                                            Board
                                                        </SidebarMenuSubButton>
                                                    </SidebarMenuSubItem>
                                                </SidebarMenuSub>
                                            </>
                                        )}
                                    </SidebarMenuItem>
                                ))}
                                {/* A place that is still on its way */}
                                <SidebarMenuItem>
                                    <SidebarMenuSkeleton showIcon />
                                </SidebarMenuItem>
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                </SidebarContent>
                <SidebarSeparator />
                <SidebarFooter>
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <SidebarMenuButton tooltip="Settings">
                                <Settings />
                                <span>Settings</span>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarFooter>
                <SidebarRail />
            </Sidebar>
            <SidebarInset className="gap-4 bg-card p-5">
                <SidebarTrigger className="-ml-1.5 size-8" />
                <h4 className="text-2xl font-semibold tracking-[-0.04em]">{place}</h4>
                <Says />
            </SidebarInset>
        </SidebarProvider>
    );
}
