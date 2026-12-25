/**
 * The blog's own sections. In admin they are tabs under the page's title; in the studio they are the rail
 * (pages/studio/StudioShell), so the row is not shown there a second time.
 */
import { LinkTabs } from '@/components/LinkTabs';
import { usePageName } from '@/hooks/usePageName';
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { PageHeader } from '@ottabase/ui';
import { useLocation } from '@tanstack/react-router';
import { FileText, FolderTree, Layers, Settings, Tag, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useBlogSurface } from './blogAdminPaths';
import { useCanManageBlogStudio } from './blogVocabulary';

export interface BlogSection {
    to: string;
    label: string;
    icon: LucideIcon;
    current: boolean;
}

export function useBlogSections(): BlogSection[] {
    const { pathname } = useLocation();
    const { user } = useSession();
    const canManageSettings = useCanManageBlogStudio();
    const surface = useBlogSurface();
    const under = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

    // Links resolve against the active surface (/admin/content/blog or /studio),
    // so the same nav serves both the control plane and the editorial studio.
    return [
        { to: surface.contentPath, label: 'Posts', icon: FileText, current: pathname === surface.contentPath },
        { to: surface.tagsPath, label: 'Tags', icon: Tag, current: under(surface.tagsPath) },
        { to: surface.categoriesPath, label: 'Categories', icon: FolderTree, current: under(surface.categoriesPath) },
        { to: surface.seriesPath, label: 'Series', icon: Layers, current: under(surface.seriesPath) },
        // Language/theme/plugin management is studio-ADMIN only server-side: a platform admin in
        // platform mode, an org admin in org mode. Anyone else would see a tab whose page is
        // refused, so it is hidden for them. /admin/content/blog admits any org admin, but its
        // settings page is a platform-scoped admin route in every mode, so there the tab also
        // needs a platform admin (an org admin in org mode manages settings from /studio).
        ...(canManageSettings && (surface.inStudio || isPlatformAdmin(user))
            ? [
                  {
                      to: surface.settingsPath,
                      label: 'Settings',
                      icon: Settings,
                      current: under(surface.settingsPath),
                  },
              ]
            : []),
    ];
}

/** The top of every page of the blog: what it is, what can be done there, and the way to the other pages. */
export function BlogHeader({
    title,
    description,
    actions,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
}) {
    const surface = useBlogSurface();
    const sections = useBlogSections();
    const { pathname } = useLocation();
    // The list of posts is the page the navigation knows; the others add their step to the trail
    usePageName(pathname === surface.contentPath ? null : title);
    return (
        <div className="flex flex-col gap-5">
            <PageHeader title={title} description={description} actions={actions} />
            {!surface.inStudio && <LinkTabs label="Blog" items={sections} />}
        </div>
    );
}
