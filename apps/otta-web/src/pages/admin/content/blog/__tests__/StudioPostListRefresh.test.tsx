/**
 * The studio posts list (AdminBlogListPage) reads through useApiQuery and writes through the posts
 * model hooks. After a successful delete or highlight the list on screen must match the server.
 * Real session store, real /studio route, real OttaQueryProvider + QueryClient, real model hooks;
 * only `fetch` is stubbed, by a small stateful posts server (list / PATCH / DELETE).
 */
import { ORG_OWNER_PERMISSIONS } from '@ottabase/ottaorm/models';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fetchCalls, renderStudio, stubNetwork, type FetchCall, type TestSessionUser } from './studioSessionHarness';

const editor: TestSessionUser = {
    id: 'u_sam',
    email: 'sam@example.test',
    name: 'Sam',
    organizationId: 'ws-sam',
    activeOrganizationId: 'ws-sam',
    roles: ['owner'],
    permissions: [...ORG_OWNER_PERMISSIONS],
    platformAdmin: false,
};

function makePost(id: string, title: string) {
    const now = Date.now();
    return {
        id,
        title,
        slug: id,
        excerpt: null,
        blurbText: null as string | null,
        photoNote: null,
        photoAlbum: null as Array<{ id: string; image: string }> | null,
        contentType: 'article',
        status: 'draft',
        authorId: 'u_sam',
        author: null,
        isFeatured: false,
        readingTimeMinutes: 1,
        publishAt: null,
        publishedAt: null,
        createdAt: now,
        updatedAt: now,
    };
}

let posts: ReturnType<typeof makePost>[] = [];

const isListGet = (c: FetchCall) => c.method === 'GET' && /\/api\/ottaorm\/posts\?/.test(c.url);
const listGets = () => fetchCalls.filter(isListGet).length;

function postsServer(call: FetchCall) {
    const one = call.url.match(/\/api\/ottaorm\/posts\/([^/?]+)/);
    if (one && call.method === 'PATCH') {
        const post = posts.find((p) => p.id === one[1]);
        if (!post) return { status: 404, body: { success: false, error: 'not found' } };
        Object.assign(post, call.body as object, { updatedAt: Date.now() });
        return { status: 200, body: { success: true, data: { ...post } } };
    }
    if (one && call.method === 'GET') {
        const post = posts.find((p) => p.id === one[1]);
        return post
            ? { status: 200, body: { success: true, data: { ...post } } }
            : { status: 404, body: { success: false, error: 'not found' } };
    }
    if (one && call.method === 'DELETE') {
        posts = posts.filter((p) => p.id !== one[1]);
        return { status: 200, body: { success: true } };
    }
    if (isListGet(call)) {
        return {
            status: 200,
            body: {
                success: true,
                data: posts.map((p) => ({ ...p })),
                pagination: { page: 1, perPage: 20, total: posts.length, totalPages: 1 },
            },
        };
    }
    return undefined;
}

async function rowFor(title: string) {
    const link = await screen.findByRole('link', { name: title }, { timeout: 8000 });
    return link.closest('tr') as HTMLElement;
}

describe('Studio posts list stays in step with the server after row actions', () => {
    beforeEach(() => {
        localStorage.clear();
        posts = [makePost('p_keep', 'Keep me'), makePost('p_gone', 'Delete me')];
        stubNetwork(editor, postsServer);
    });

    it('removes a deleted post from the list (and reloads the list) once the server confirms', async () => {
        renderStudio(['/studio'], '/studio');
        const row = await rowFor('Delete me');
        const before = listGets();

        const buttons = within(row).getAllByRole('button');
        await act(async () => {
            fireEvent.click(buttons[buttons.length - 1]); // trash icon, the row's last button
        });
        const dialog = await screen.findByRole('alertdialog', {}, { timeout: 8000 });
        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
        });

        await waitFor(() =>
            expect(fetchCalls.some((c) => c.method === 'DELETE' && c.url.includes('/api/ottaorm/posts/p_gone'))).toBe(
                true,
            ),
        );
        expect(posts.map((p) => p.id)).toEqual(['p_keep']); // the server really deleted it
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        // Give any invalidation-triggered refetch time to land.
        await act(async () => {
            await new Promise((r) => setTimeout(r, 300));
        });

        expect({
            listReloaded: listGets() > before,
            stillListed: screen.queryByRole('link', { name: 'Delete me' }) !== null,
        }).toEqual({ listReloaded: true, stillListed: false });
    }, 30_000);

    it('flips the highlight button to "Remove highlight" once the server stores the highlight', async () => {
        renderStudio(['/studio'], '/studio');
        const row = await rowFor('Keep me');
        const before = listGets();

        await act(async () => {
            fireEvent.click(within(row).getByRole('button', { name: 'Highlight this post' }));
        });
        await waitFor(() =>
            expect(fetchCalls.some((c) => c.method === 'PATCH' && c.url.includes('/api/ottaorm/posts/p_keep'))).toBe(
                true,
            ),
        );
        expect(posts.find((p) => p.id === 'p_keep')?.isFeatured).toBe(true); // the server stored it
        await act(async () => {
            await new Promise((r) => setTimeout(r, 300));
        });

        const rowAfter = await rowFor('Keep me');
        expect({
            listReloaded: listGets() > before,
            highlightLabel: within(rowAfter)
                .getAllByRole('button')
                .map((b) => b.getAttribute('aria-label'))
                .find((t) => t === 'Highlight this post' || t === 'Remove highlight'),
        }).toEqual({ listReloaded: true, highlightLabel: 'Remove highlight' });
    }, 30_000);

    it('keeps the highlight button disabled until the list has been read again', async () => {
        renderStudio(['/studio'], '/studio');
        const row = await rowFor('Keep me');

        // From here on, every list read waits until the test lets it through.
        let release = () => {};
        const listGate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const answer = global.fetch;
        (global as any).fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if ((init?.method ?? 'GET').toUpperCase() === 'GET' && /\/api\/ottaorm\/posts\?/.test(url)) await listGate;
            return answer(input, init);
        };

        const highlight = within(row).getByRole('button', { name: 'Highlight this post' });
        await act(async () => {
            fireEvent.click(highlight);
        });
        await waitFor(() =>
            expect(fetchCalls.some((c) => c.method === 'PATCH' && c.url.includes('/api/ottaorm/posts/p_keep'))).toBe(
                true,
            ),
        );
        // The server has stored the highlight, the list read is held: a second press would send the
        // same change again, so the button must still be disabled.
        await act(async () => {
            await new Promise((r) => setTimeout(r, 300));
        });
        expect(within(row).getByRole('button', { name: 'Highlight this post' })).toBeDisabled();

        await act(async () => {
            release();
        });
        const flipped = await within(await rowFor('Keep me')).findByRole(
            'button',
            { name: 'Remove highlight' },
            { timeout: 8000 },
        );
        await waitFor(() => expect(flipped).toBeEnabled());
    }, 30_000);

    // Control: the quick blurb box invalidates the whole ['posts'] namespace, which shows the harness
    // refetches on invalidation.
    it('control: a blurb save (invalidates ["posts"]) reloads the list', async () => {
        renderStudio(['/studio'], '/studio');
        await rowFor('Delete me');
        const before = listGets();
        const box = screen.getByRole('region', { name: 'Share a thought' });
        fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'A short thought' } });
        await act(async () => {
            fireEvent.click(within(box).getByRole('button', { name: 'Save draft' }));
        });
        await waitFor(() => expect(listGets()).toBeGreaterThan(before), { timeout: 8000 });
    }, 30_000);
});

describe('Studio posts list after a delete from the editor', () => {
    const cases = [
        {
            kind: 'thought',
            linkName: 'A passing thought',
            deleteButton: /delete thought/i,
            post: { ...makePost('p_gone', 'Blurb title'), contentType: 'blurb', blurbText: 'A passing thought' },
        },
        {
            kind: 'photo journal',
            linkName: 'City walk',
            deleteButton: /delete photo journal/i,
            post: {
                ...makePost('p_gone', 'City walk'),
                contentType: 'photo',
                photoAlbum: [{ id: 'm1', image: 'https://images.test/city.jpg' }],
            },
        },
        {
            kind: 'article',
            linkName: 'Old article',
            deleteButton: /delete post/i,
            post: makePost('p_gone', 'Old article'),
        },
    ];

    it.each(cases)(
        'the list no longer shows a $kind deleted in its editor, after it navigates back',
        async (c) => {
            localStorage.clear();
            posts = [makePost('p_keep', 'Keep me'), c.post];
            stubNetwork(editor, postsServer);
            renderStudio(['/studio', '/studio/$postId/edit'], '/studio');
            const link = await screen.findByRole('link', { name: c.linkName }, { timeout: 8000 });
            await act(async () => {
                fireEvent.click(link);
            });
            // The editor route is lazy-loaded; its first import is slow under jsdom.
            const del = await screen.findByRole('button', { name: c.deleteButton }, { timeout: 25_000 });
            await act(async () => {
                fireEvent.click(del);
            });
            const dialog = await screen.findByRole('alertdialog', {}, { timeout: 8000 });
            await act(async () => {
                fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
            });
            await waitFor(() => expect(posts.map((p) => p.id)).toEqual(['p_keep'])); // server deleted it
            // Back on the list (the editor navigates to the surface root).
            await screen.findByRole('link', { name: 'Keep me' }, { timeout: 8000 });
            await act(async () => {
                await new Promise((r) => setTimeout(r, 300));
            });
            expect(screen.queryByRole('link', { name: c.linkName })).toBeNull();
        },
        60_000,
    );
});
