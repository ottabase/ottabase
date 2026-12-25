import { useOrganizations } from '@/hooks/useRBAC';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { PLATFORM_ORG_SENTINEL } from '@ottabase/config';
import {
    Button,
    cn,
    Command,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Skeleton,
} from '@ottabase/ui';
import { useNavigate } from '@tanstack/react-router';
import { Building2, Check, ChevronsUpDown, Globe, Plus, Settings } from 'lucide-react';
import { useState } from 'react';

interface OrganizationSwitcherProps {
    currentOrgId?: string;
    onOrgChange?: (orgId: string) => void;
    /** In a header: the icon alone until there is room for the name. */
    compact?: boolean;
}

/** With fewer than this the list is read faster than it is searched. */
const SEARCH_FROM = 7;

/** Which organization you are working in, and the way into another. */
export function OrganizationSwitcher({ currentOrgId, onOrgChange, compact }: OrganizationSwitcherProps) {
    const navigate = useNavigate();
    const { data: orgs = [], isLoading } = useOrganizations();
    const { user } = useSession();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');

    // Platform admins can act in PLATFORM scope (organizationId NULL server-side): author and manage the platform's own
    // blog and other platform-owned rows.
    const showPlatform = isPlatformAdmin(user);
    const onPlatform = currentOrgId === PLATFORM_ORG_SENTINEL;
    const current = orgs.find((org) => org.id === currentOrgId);
    const label = onPlatform ? 'Platform' : (current?.name ?? 'Choose an organization');

    // By name only: the ids that keep two alike apart would match almost any search
    const wanted = search.trim().toLowerCase();
    const matches = (name: string) => name.toLowerCase().includes(wanted);
    const shownOrgs = orgs.filter((org) => matches(org.name));
    const platformShown = showPlatform && matches('Platform');
    const searchable = orgs.length >= SEARCH_FROM;

    const go = (to: string) => {
        setOpen(false);
        void navigate({ to });
    };
    const choose = (orgId: string) => {
        if (!onOrgChange) return go(`/admin/access/organizations/${orgId}/members`);
        setOpen(false);
        onOrgChange(orgId);
    };

    if (isLoading) {
        return (
            <Button variant="ghost" size="sm" disabled className="px-2.5">
                <Building2 />
                <Skeleton className={cn('h-3 w-24', compact && 'max-lg:hidden')} />
                <span className="sr-only">Loading organizations</span>
            </Button>
        );
    }

    if (orgs.length === 0 && !showPlatform) {
        return (
            <Button variant="outline" size="sm" onClick={() => go('/admin/access/organizations/new')}>
                <Plus className="draw-line" />
                New organization
            </Button>
        );
    }

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (next) setSearch('');
            }}
        >
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    role="combobox"
                    aria-expanded={open}
                    aria-label={`Organization: ${label}`}
                    className="max-w-full justify-start gap-2 px-2.5 md:max-w-[12rem]"
                >
                    {onPlatform ? <Globe className="draw-line" /> : <Building2 className="draw-line" />}
                    <span className={cn('truncate', compact && 'max-lg:hidden')}>{label}</span>
                    <ChevronsUpDown
                        className={cn('ml-auto size-3.5 text-faint-foreground', compact && 'max-lg:hidden')}
                    />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" aria-label="Organizations" className="w-72 p-0">
                {/* Filtered here, not by the list: its own filter would move the two actions above the matches */}
                <Command shouldFilter={false} loop defaultValue={currentOrgId ?? PLATFORM_ORG_SENTINEL}>
                    {/* It has the keyboard: the arrows go through everything below. A short list needs no search, so there
                        it is out of sight and takes no text. */}
                    <div className={cn(!searchable && 'sr-only')}>
                        <CommandInput
                            placeholder="Find an organization"
                            aria-label={searchable ? 'Find an organization' : 'Choose with the arrow keys'}
                            value={search}
                            onValueChange={(value) => searchable && setSearch(value)}
                            readOnly={!searchable}
                        />
                    </div>
                    <CommandList className="max-h-[min(26rem,60vh)]">
                        {platformShown && (
                            <CommandGroup>
                                <CommandItem
                                    value={PLATFORM_ORG_SENTINEL}
                                    onSelect={() => choose(PLATFORM_ORG_SENTINEL)}
                                >
                                    <Globe className="draw-line" />
                                    <span className="flex-1">Platform</span>
                                    {onPlatform && <Check className="draw-in text-primary" aria-label="Current" />}
                                </CommandItem>
                            </CommandGroup>
                        )}
                        {shownOrgs.length > 0 && (
                            <CommandGroup heading="Organizations">
                                {shownOrgs.map((org) => (
                                    // Two organizations may share a name; the id keeps them apart
                                    <CommandItem key={org.id} value={org.id} onSelect={() => choose(org.id)}>
                                        <Building2 className="draw-line" />
                                        <span className="min-w-0 flex-1 truncate">{org.name}</span>
                                        {org.id === currentOrgId && (
                                            <Check className="draw-in text-primary" aria-label="Current" />
                                        )}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                        {!platformShown && shownOrgs.length === 0 && (
                            <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                                No organization by that name
                            </p>
                        )}
                        {/* The way on stays at the foot while a long list runs behind it */}
                        <CommandGroup className="sticky bottom-0 border-t bg-popover">
                            {current && (
                                <CommandItem
                                    value="organization-settings"
                                    onSelect={() => go(`/admin/access/organizations/${current.id}/settings`)}
                                >
                                    <Settings className="draw-line" />
                                    <span className="min-w-0 truncate">Settings of {current.name}</span>
                                </CommandItem>
                            )}
                            <CommandItem
                                value="new-organization"
                                onSelect={() => go('/admin/access/organizations/new')}
                            >
                                <Plus className="draw-line" />
                                New organization
                            </CommandItem>
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
