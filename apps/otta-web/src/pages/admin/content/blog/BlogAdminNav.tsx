/**
 * Blog Admin Navigation Bar
 *
 * Persistent navigation across all admin blog pages.
 * Highlights the current section based on the URL.
 */
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { Link, useLocation } from '@tanstack/react-router';
import { FileText, FolderTree, Layers, Settings, Tag } from 'lucide-react';
import { useBlogSurface } from './blogAdminPaths';
import { useCanManageBlogStudio } from './blogVocabulary';

export function BlogAdminNav() {
    const { pathname } = useLocation();
    const { user } = useSession();
    const canManageSettings = useCanManageBlogStudio();
    const surface = useBlogSurface();

    // Links resolve against the active surface (/admin/content/blog or /studio),
    // so the same nav serves both the control plane and the editorial studio.
    const NAV_ITEMS = [
        { to: surface.contentPath, label: 'Content', icon: FileText, exact: true },
        { to: surface.tagsPath, label: 'Tag', icon: Tag, exact: false },
        { to: surface.categoriesPath, label: 'Category', icon: FolderTree, exact: false },
        { to: surface.seriesPath, label: 'Series', icon: Layers, exact: false },
        // Language/theme/plugin management is studio-ADMIN only server-side: a platform admin in
        // platform mode, an org admin in org mode. Anyone else would see a tab whose page is
        // refused, so it is hidden for them. /admin/content/blog admits any org admin, but its
        // settings page is a platform-scoped admin route in every mode, so there the tab also
        // needs a platform admin (an org admin in org mode manages settings from /studio).
        ...(canManageSettings && (surface.inStudio || isPlatformAdmin(user))
            ? [{ to: surface.settingsPath, label: 'Settings', icon: Settings, exact: false }]
            : []),
    ] as const;

    const isActive = (to: string, exact?: boolean) => {
        if (exact) return pathname === to;
        return pathname.startsWith(to);
    };

    return (
        <nav
            aria-label="Blog admin sections"
            className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg bg-muted/40 p-1"
        >
            {NAV_ITEMS.map(({ to, label, icon: Icon, exact }) => {
                const active = isActive(to, exact);
                return (
                    <Link
                        key={to}
                        to={to}
                        aria-current={active ? 'page' : undefined}
                        className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium outline-hidden transition-colors duration-normal focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                                ? 'bg-background text-foreground ring-1 ring-border'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <Icon className="h-4 w-4" />
                        {label}
                    </Link>
                );
            })}
        </nav>
    );
}
