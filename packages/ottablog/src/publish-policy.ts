import type { SecurityContext } from '@ottabase/ottaorm';
import { hasGrantedPermission } from '@ottabase/utils/permissions';

/**
 * May this caller put a post at (or keep it at) a live status, published or scheduled?
 *
 * In platform mode the blog is one public surface for the whole app, so only a platform
 * administrator publishes to it: `posts:publish` inside an organization is not enough, because that
 * organization is not the public blog's owner and its post would otherwise surface on the shared
 * blog. In org mode each organization runs its own blog, so `posts:publish` there (or platform
 * admin) is enough, as before.
 *
 * The single rule shared by every write path: the generic CRUD posts gate in otta-web and the
 * editorial, translation and import handlers in this package.
 */
export function mayPublishInMode(securityContext: SecurityContext, mode: 'platform' | 'org'): boolean {
    if (securityContext.platformAdmin) return true;
    if (mode === 'platform') return false;
    return hasGrantedPermission(securityContext.permissions, 'posts:publish');
}
