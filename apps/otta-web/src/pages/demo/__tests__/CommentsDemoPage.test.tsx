/**
 * The comments demo. Over the database: a signed-out visitor comments as a guest (a name and the bot check), and is told
 * the comment waits for a moderator; a signed-in one posts as themselves. In this tab: the same rules, person by person.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { api, session } = vi.hoisted(() => ({
    api: vi.fn(),
    session: { user: null as { id: string } | null },
}));

vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useSession: () => session }));
vi.mock('@/hooks/commentHooks', () => {
    const list = { data: undefined, isLoading: false, error: null, refetch: vi.fn(async () => ({ data: undefined })) };
    return {
        useCommentsInfinite: () => ({ ...list, dataUpdatedAt: 0, isFetching: false, hasNextPage: false }),
        useComments: () => list,
        useUpdateComment: () => ({ mutateAsync: vi.fn() }),
    };
});
vi.mock('@ottabase/ui/turnstile', () => ({
    useTurnstile: (_action: string, options?: { siteKey?: string | null }) => ({
        enabled: true,
        widget: null,
        error: null,
        headers: async (): Promise<Record<string, string>> =>
            options?.siteKey === null ? {} : { 'X-Turnstile-Token': 'tok' },
    }),
}));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
}));
vi.mock('../DemoPageHeader', () => ({ DemoPageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));

import { CommentsDemoPage } from '../comments/CommentsDemoPage';

const write = (text: string) => fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: text } });

function openDatabaseMode() {
    render(<CommentsDemoPage />);
    fireEvent.click(screen.getByRole('radio', { name: 'Database' }));
    write('Hello');
}

beforeEach(() => {
    api.mockReset();
    session.user = null;
});

describe('CommentsDemoPage, over the database', () => {
    it("posts a signed-out visitor's comment with a name and the Turnstile header, then says it awaits approval", async () => {
        api.mockResolvedValue({ id: 'c1', status: 'pending' });
        openDatabaseMode();
        const post = screen.getByRole('button', { name: 'Post comment' });
        // Nothing leaves without a name
        fireEvent.click(post);
        expect(screen.getByText('Add your name. It is shown with your comment.')).toBeInTheDocument();
        expect(api).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
        fireEvent.click(post);

        await waitFor(() =>
            expect(api).toHaveBeenCalledWith('/api/ottaorm/comments', {
                method: 'POST',
                body: { body: 'Hello', targetType: 'demo', targetId: 'comments-demo-page', authorName: 'Ada' },
                headers: { 'X-Turnstile-Token': 'tok' },
            }),
        );
        expect(await screen.findByText(/for everyone once a moderator approves it/)).toBeInTheDocument();
        expect(screen.getByText(/^Only you see this/)).toBeInTheDocument();
    });

    it('posts as the account when signed in, with no name field and no bot check', async () => {
        session.user = { id: 'user-1' };
        api.mockResolvedValue({ id: 'c1', status: 'active' });
        openDatabaseMode();

        expect(screen.queryByLabelText('Name')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

        await waitFor(() =>
            expect(api).toHaveBeenCalledWith('/api/ottaorm/comments', {
                method: 'POST',
                body: { body: 'Hello', targetType: 'demo', targetId: 'comments-demo-page' },
                headers: {},
            }),
        );
    });
});

describe('CommentsDemoPage, in this tab', () => {
    it('holds a guest’s comment until the moderator lets it in', async () => {
        render(<CommentsDemoPage />);
        fireEvent.click(screen.getByRole('radio', { name: 'Guest' }));
        write('Ask the fern');
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
        expect(await screen.findByText(/^Only you see this/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('radio', { name: 'Reader' }));
        expect(screen.queryByText('Ask the fern')).toBeNull();

        fireEvent.click(screen.getByRole('radio', { name: 'Moderator' }));
        const row = screen.getByText('Ask the fern').closest('article')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
        await waitFor(() => expect(within(row).queryByText('Waiting')).toBeNull());

        fireEvent.click(screen.getByRole('radio', { name: 'Reader' }));
        expect(screen.getByText('Ask the fern')).toBeInTheDocument();
        // Nothing of this reaches the server
        expect(api).not.toHaveBeenCalled();
    });
});
