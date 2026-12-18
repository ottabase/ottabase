/**
 * Who may change the blog's vocabulary (tags, categories, series) and its settings (languages,
 * themes, plugins), and who may put a post live, for the pages that show them. Kept apart from
 * blogAdminPaths so that file stays free of the session and the app config.
 */
import { isOrgAdmin, isPlatformAdmin, useSession } from '@/lib/auth';
import { getOttabaseConfig } from '@/ottabase/config';
import { hasGrantedPermission } from '@ottabase/utils/permissions';

/** What the vocabulary pages say to someone who may read the list and not change it. */
export const SHARED_VOCABULARY_NOTE = 'This list is shared by the whole app. A platform administrator manages it.';

/**
 * Whether this person may add to or change the blog's vocabulary (tags, categories, series). In
 * platform mode it is one list for the whole app and the server lets only a platform administrator
 * change it; in org mode each organization manages its own. A courtesy: the route decides, this
 * keeps the pages from offering a control that would be refused.
 */
export function useCanEditBlogVocabulary(): boolean {
    const { user } = useSession();
    return getOttabaseConfig().features.ottablog.mode === 'org' || isPlatformAdmin(user);
}

/** True when only a platform administrator may manage the blog's settings (platform mode). */
export function blogSettingsNeedPlatformAdmin(): boolean {
    return getOttabaseConfig().features.ottablog.mode === 'platform';
}

/**
 * Whether this person may manage the blog's settings (languages, themes, plugins). The server's
 * rule (requireStudioAdminForScope): in platform mode the blog is the platform's and only a
 * platform administrator manages it; in org mode an administrator of the organization does. A
 * courtesy, like the hook above: it keeps the Settings tab from offering a page that would be
 * refused.
 */
export function useCanManageBlogStudio(): boolean {
    const { user } = useSession();
    return blogSettingsNeedPlatformAdmin() ? isPlatformAdmin(user) : isOrgAdmin(user);
}

/**
 * Whether this person may put a post live (published or scheduled). The server's rule is
 * `mayPublishInMode` in @ottabase/ottablog: in platform mode only a platform administrator
 * publishes; in org mode `posts:publish` in the active organization (or platform admin) is enough.
 * A courtesy: the server decides, this keeps the editors from offering a button that is refused.
 */
export function useCanPublishBlogPosts(): boolean {
    const { user } = useSession();
    if (isPlatformAdmin(user)) return true;
    if (getOttabaseConfig().features.ottablog.mode === 'platform') return false;
    return hasGrantedPermission(user?.permissions, 'posts:publish');
}

/** What the editors say to someone who may write but not publish. */
export function whoPublishesNote(): string {
    return getOttabaseConfig().features.ottablog.mode === 'platform'
        ? 'A platform administrator publishes on this blog. You can save drafts.'
        : 'Someone with permission to publish puts posts live. You can save drafts.';
}
