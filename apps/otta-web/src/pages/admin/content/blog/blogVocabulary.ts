/**
 * Who may change the blog's vocabulary (tags, categories, series), for the pages that show it.
 * Kept apart from blogAdminPaths so that file stays free of the session and the app config.
 */
import { isPlatformAdmin, useSession } from '@/lib/auth';
import { getOttabaseConfig } from '@/ottabase/config';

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
