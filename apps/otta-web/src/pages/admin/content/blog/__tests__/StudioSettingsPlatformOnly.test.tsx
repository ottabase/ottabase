/**
 * In platform-blog mode (the default) the server lets only a platform administrator change the blog's
 * languages, themes and plugins (requireStudioAdminForScope, platform scope). A default sign-up holds
 * org:admin in their own workspace and nothing more; the studio must not offer them /studio/settings
 * or the Settings tab. Real session store and real routes; only the network is stubbed.
 */
import { ORG_OWNER_PERMISSIONS } from '@ottabase/ottaorm/models';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { getOttabaseConfig } from '@/ottabase/config';
import { globalStore, userAtom } from '@/ottabase/state/appState';
import { BlogAdminNav } from '../BlogAdminNav';
import { appRouteComponent, renderStudio, stubNetwork, type TestSessionUser } from './studioSessionHarness';

const signup: TestSessionUser = {
    id: 'u_sam',
    email: 'sam@example.test',
    name: 'Sam',
    organizationId: 'ws-sam',
    activeOrganizationId: 'ws-sam',
    roles: ['owner'],
    permissions: [...ORG_OWNER_PERMISSIONS],
    platformAdmin: false,
};

describe('Studio settings in platform-blog mode, for a workspace owner who is not a platform admin', () => {
    beforeEach(() => {
        localStorage.clear();
        expect(getOttabaseConfig().features.ottablog.mode).toBe('platform');
        stubNetwork(signup);
    });

    it('does not show the Settings tab in the studio nav', async () => {
        renderStudio(['/studio'], '/studio');
        // Positive anchor: the studio list rendered for this person, nav included.
        const nav = await screen.findByRole('navigation', { name: 'Blog admin sections' }, { timeout: 8000 });
        expect(nav).toHaveTextContent('Content');
        expect(screen.queryByRole('link', { name: /settings/i })).toBeNull();
    }, 30_000);

    it('does not open /studio/settings for them', async () => {
        renderStudio(['/studio/settings'], '/studio/settings');
        // Wait until the route has decided: either the privilege fallback or the settings page.
        await waitFor(
            () =>
                expect(
                    screen.queryByText(/missing privilege/i) ??
                        screen.queryByRole('heading', { name: 'Content settings' }),
                ).not.toBeNull(),
            { timeout: 8000 },
        );
        expect({
            settingsPage: screen.queryByRole('heading', { name: 'Content settings' }) !== null,
            saveLanguages: screen.queryByRole('button', { name: /save languages/i }) !== null,
        }).toEqual({ settingsPage: false, saveLanguages: false });
    }, 30_000);

    it('the blog nav under /admin/content/blog does not link them to the platform-only settings page either', async () => {
        // /admin/content/blog is org-scoped (a workspace owner reaches it) while
        // /admin/content/blog/settings is platform-scoped; the nav is the real BlogAdminNav.
        expect(appRouteComponent('/admin/content/blog/settings')).toBeTruthy();
        renderStudio(['/admin/content/blog'], '/admin/content/blog', { '/admin/content/blog': BlogAdminNav });
        const nav = await screen.findByRole('navigation', { name: 'Blog admin sections' }, { timeout: 8000 });
        // Positive anchor: the session has loaded into the app state and the nav rendered.
        await waitFor(() => expect((globalStore.get(userAtom) as { id?: string } | null)?.id).toBe('u_sam'), {
            timeout: 8000,
        });
        expect(nav).toHaveTextContent('Content');
        // The page this tab opens (/admin/content/blog/settings) refuses them with "Missing privilege".
        expect(screen.queryByRole('link', { name: /settings/i })).toBeNull();
    }, 30_000);
});
