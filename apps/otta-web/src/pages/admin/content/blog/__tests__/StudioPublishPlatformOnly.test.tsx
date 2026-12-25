/**
 * In platform-blog mode (the default) the server lets only a platform administrator put a post live
 * (mayPublishInMode in @ottabase/ottablog, asked by the posts CRUD gate and the blurb / photo-journal
 * handlers). A default sign-up owns a workspace (org:admin, posts:publish there) but is not a platform
 * admin, so the studio must offer them drafts only. Real session store and real /studio routes; only
 * the network is stubbed.
 */
import { ORG_OWNER_PERMISSIONS } from '@ottabase/ottaorm/models';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getOttabaseConfig } from '@/ottabase/config';
import { fetchCalls, renderStudio, stubNetwork, type TestSessionUser } from './studioSessionHarness';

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

const LIVE = /^(publish|publish now)$/i;
const liveStatusOptions = (select: HTMLElement) =>
    within(select)
        .queryAllByRole('option')
        .map((option) => option.getAttribute('value'))
        .filter((value) => value === 'published' || value === 'scheduled');

describe('Publishing controls in platform-blog mode, for a workspace owner who is not a platform admin', () => {
    // The editor is a large lazy route. Loaded here, its first import does not eat into the time a test waits for a button
    beforeAll(async () => {
        await import('../AdminBlogEditorPage');
    }, 120_000);

    beforeEach(() => {
        localStorage.clear();
        expect(getOttabaseConfig().features.ottablog.mode).toBe('platform');
    });

    it('the quick blurb box on /studio offers Save draft only', async () => {
        stubNetwork(signup);
        renderStudio(['/studio'], '/studio');
        const box = await screen.findByRole('region', { name: 'Share a thought' }, { timeout: 8000 });
        expect(within(box).getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
        expect(within(box).queryByRole('button', { name: LIVE })).toBeNull();
    }, 30_000);

    it('the article editor on /studio/new offers no Publish now and no live status', async () => {
        stubNetwork(signup);
        renderStudio(['/studio/new'], '/studio/new');
        expect(await screen.findByRole('button', { name: 'Save draft' }, { timeout: 8000 })).toBeInTheDocument();
        expect({
            publishNow: screen.queryByRole('button', { name: LIVE }) !== null,
            liveStatuses: liveStatusOptions(screen.getByLabelText('Post status')),
        }).toEqual({ publishNow: false, liveStatuses: [] });
    }, 30_000);

    it('the blurb editor offers no Publish and no live status', async () => {
        stubNetwork(signup);
        renderStudio(['/studio/new'], '/studio/new?contentType=blurb');
        expect(await screen.findByRole('button', { name: 'Save draft' }, { timeout: 8000 })).toBeInTheDocument();
        expect({
            publish: screen.queryByRole('button', { name: LIVE }) !== null,
            liveStatuses: liveStatusOptions(screen.getByLabelText('Status')),
        }).toEqual({ publish: false, liveStatuses: [] });
    }, 30_000);

    it('the photo journal editor offers no Publish and no live status', async () => {
        stubNetwork(signup);
        renderStudio(['/studio/new'], '/studio/new?contentType=photo');
        expect(await screen.findByRole('button', { name: 'Save draft' }, { timeout: 8000 })).toBeInTheDocument();
        expect({
            publish: screen.queryByRole('button', { name: LIVE }) !== null,
            liveStatuses: liveStatusOptions(screen.getByLabelText('Status')),
        }).toEqual({ publish: false, liveStatuses: [] });
    }, 30_000);

    it('when the server refuses a save with 403, the editor shows the server’s reason, not "try again"', async () => {
        // A refusal the posts CRUD gate really returns on the draft path (ottaorm-crud.ts, no active org).
        const reason = 'An active organization is required to create or edit posts';
        stubNetwork(signup, (call) =>
            call.url.includes('/api/ottaorm/posts') && call.method === 'POST'
                ? { status: 403, body: { success: false, error: reason, code: 'FORBIDDEN' } }
                : undefined,
        );
        renderStudio(['/studio/new'], '/studio/new');
        const saveDraft = await screen.findByRole('button', { name: 'Save draft' }, { timeout: 8000 });
        fireEvent.change(screen.getByLabelText(/^title/i), { target: { value: 'Hello world' } });
        await act(async () => {
            fireEvent.click(saveDraft);
        });
        await waitFor(
            () =>
                expect(fetchCalls.some((c) => c.url.includes('/api/ottaorm/posts') && c.method === 'POST')).toBe(true),
            { timeout: 8000 },
        );
        const dialog = await screen.findByRole('alertdialog', {}, { timeout: 8000 });
        expect(dialog).toHaveTextContent(reason);
        expect(dialog).not.toHaveTextContent('Please try again');
    }, 30_000);
});
