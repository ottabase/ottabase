/**
 * AdminLayout
 *
 * The frame of every /admin/* page: the shared section frame (components/SectionShell) with a rail built from
 * `src/ottabase/config/admin-nav.ts`, the one list of admin pages. It is mounted once, by a layout route, and stays while
 * the pages inside it change: the rail keeps its scroll and its open areas, and its marker slides from page to page.
 *
 * - The rail is a list of areas that fold: the area you are in is open, the others are one row each, so forty pages read
 *   as eight. Typing in the filter opens whatever matches. The palette (Ctrl K) reaches every page by name.
 * - A parent page never stays lit when a nested sibling is active (longest href wins); when the current page's area is
 *   folded the marker rests on the area.
 * - The app header shows where you are (Admin / Infrastructure / Cron), so a page needs no "back" link of its own. A page
 *   about one record adds its name, and the list between them if the rail does not name it (hooks/usePageName).
 * - Adding an admin page takes a route in router.tsx and one entry in admin-nav.
 */

import { usePageNameValue } from '@/hooks/usePageName';
import { railRowClass, RailFilter, RailLink, RailList, SectionShell, type Crumb } from '@/components/SectionShell';
import { isOrgAdmin, isPlatformAdmin, useSession } from '@/lib/auth';
import { getEnabledAdminNav, type AdminNavGroup } from '@/ottabase/config/admin-nav';
import { cn, PremiumMark } from '@ottabase/ui';
import { useLocation } from '@tanstack/react-router';
import { ChevronRight, LayoutDashboard } from 'lucide-react';
import { memo, useEffect, useId, useMemo, useState, type ReactNode } from 'react';

interface AdminLayoutProps {
    children: ReactNode;
}

/** One area of the admin: a row that folds, and its pages on a thread below it. */
function AdminNavArea({
    group,
    activeHref,
    open,
    onToggle,
    onNavigate,
}: {
    group: AdminNavGroup;
    activeHref: string | null;
    open: boolean;
    onToggle: () => void;
    onNavigate?: () => void;
}) {
    const listId = useId();
    const holdsActive = group.items.some((item) => item.href === activeHref);
    return (
        <div>
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                aria-controls={listId}
                data-glide-item=""
                data-glide-active={holdsActive && !open}
                className={cn(railRowClass, 'text-subtle-foreground', holdsActive && 'text-foreground')}
            >
                <group.icon className="draw-line size-4 shrink-0" />
                <span className="truncate">{group.label}</span>
                <ChevronRight
                    aria-hidden="true"
                    className={cn(
                        'ml-auto size-3.5 shrink-0 text-faint-foreground transition duration-normal ease-theme',
                        open && 'rotate-90',
                    )}
                />
            </button>
            {/* 0fr to 1fr: the height animates without measuring it. Folded pages are inert, not just out of sight. */}
            <div
                id={listId}
                inert={!open}
                className={cn(
                    'grid transition-[grid-template-rows,opacity] duration-normal ease-theme',
                    open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                )}
            >
                <div className="relative min-h-0 overflow-hidden before:absolute before:bottom-2 before:left-5 before:top-0.5 before:-z-20 before:w-px before:bg-border">
                    {/* Rows start on the thread, so the marker's stroke lands on it */}
                    <div className="flex flex-col pb-2 pl-5 pt-0.5">
                        {group.items.map((item) => (
                            <RailLink
                                key={item.href}
                                to={item.href}
                                current={open && item.href === activeHref}
                                onNavigate={onNavigate}
                                className="pl-[18px]"
                                end={item.premium ? <PremiumMark iconOnly /> : undefined}
                            >
                                {item.title}
                            </RailLink>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

function AdminRail({
    groups,
    activeHref,
    pathname,
    onNavigate,
}: {
    groups: AdminNavGroup[];
    activeHref: string | null;
    pathname: string;
    onNavigate?: () => void;
}) {
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const shown = useMemo(
        () =>
            groups
                .map((group) => ({
                    ...group,
                    items: group.items.filter(
                        (item) =>
                            !item.external &&
                            // A tab of another page is found by name; the list shows the page it belongs to
                            (query || !item.tabOf) &&
                            (!query ||
                                item.title.toLowerCase().includes(query) ||
                                item.description.toLowerCase().includes(query) ||
                                group.label.toLowerCase().includes(query)),
                    ),
                }))
                .filter((group) => !query || group.items.length > 0),
        [groups, query],
    );
    const activeGroup = groups.find((group) => group.items.some((item) => item.href === activeHref))?.id;
    // What the person opened or closed by hand; the area they are in is open until they fold it.
    const [touched, setTouched] = useState<Record<string, boolean>>({});
    useEffect(() => {
        // Arriving somewhere opens that area, whatever was folded before
        if (activeGroup) setTouched((prev) => ({ ...prev, [activeGroup]: true }));
    }, [activeGroup]);

    return (
        <>
            <RailFilter label="Filter pages" value={search} onChange={setSearch} />
            <RailList>
                {!query && (
                    <RailLink
                        to="/admin"
                        current={pathname === '/admin'}
                        icon={LayoutDashboard}
                        onNavigate={onNavigate}
                    >
                        Overview
                    </RailLink>
                )}
                {shown.map((group) => {
                    const open = Boolean(query) || (touched[group.id] ?? group.id === activeGroup);
                    return (
                        <AdminNavArea
                            key={group.id}
                            group={group}
                            activeHref={activeHref}
                            open={open}
                            onToggle={() => setTouched((prev) => ({ ...prev, [group.id]: !open }))}
                            onNavigate={onNavigate}
                        />
                    );
                })}
                {query && shown.length === 0 && (
                    <p className="px-3 py-2 text-sm text-muted-foreground">No pages match</p>
                )}
            </RailList>
        </>
    );
}

export const AdminLayout = memo(function AdminLayout({ children }: AdminLayoutProps) {
    const { user } = useSession();
    // Show only the sections the caller can actually use: platform admins see everything, org
    // admins see just their own-tenant sections (rather than a wall of control-plane pages).
    const groups = useMemo(
        () => getEnabledAdminNav({ isPlatformAdmin: isPlatformAdmin(user), isOrgAdmin: isOrgAdmin(user) }),
        [user],
    );
    const { pathname } = useLocation();

    // Longest matching href wins, so a parent (/admin/content/blog) doesn't stay
    // highlighted when a nested sibling (/admin/content/blog/settings) is active.
    const active = useMemo(() => {
        let best: { group: AdminNavGroup; href: string; title: string } | null = null;
        for (const group of groups) {
            for (const item of group.items) {
                if (item.href === '/admin' || item.tabOf) continue;
                if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
                    if (!best || item.href.length > best.href.length) {
                        best = { group, href: item.href, title: item.title };
                    }
                }
            }
        }
        return best;
    }, [groups, pathname]);

    const { name: pageName, parent } = usePageNameValue();
    const trail = useMemo<Crumb[]>(() => {
        if (!active) return [{ label: 'Admin' }];
        // A record's own page sits under its list, which is the way back
        const area = { label: 'Admin', to: '/admin' };
        // A record can live on its list's own address (?table=posts)
        if (pathname === active.href && !pageName)
            return [area, { label: active.group.label }, { label: active.title }];
        const page = pageName ?? (pathname.endsWith('/new') ? 'New' : null);
        return [
            area,
            { label: active.title, to: active.href },
            ...(parent ? [parent] : []),
            ...(page ? [{ label: page }] : []),
        ];
    }, [active, pathname, pageName, parent]);

    return (
        <SectionShell
            label="Admin"
            current={pageName ?? active?.title ?? 'Overview'}
            trail={trail}
            rail={(onNavigate) => (
                <AdminRail
                    groups={groups}
                    activeHref={active?.href ?? null}
                    pathname={pathname}
                    onNavigate={onNavigate}
                />
            )}
        >
            {children}
        </SectionShell>
    );
});
