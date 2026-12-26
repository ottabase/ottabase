/**
 * The conversation over the database: every comment can be reached and the count is the thread's size, also
 * past the comments list route's default first page. The API client answers comment lists with
 * the real OttaORM CRUD handler over a real SQLite database (the D1 stand-in), so the route's
 * default page, its limits and its pagination block are the real ones.
 */
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { Comment, commentsTable } from '@ottabase/comments';
import {
    autoInit,
    clearConnection,
    clearModelRegistry,
    handleCrud,
    parseCrudRequest,
    registerConnection,
    registerModel,
} from '@ottabase/ottaorm';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface TestUser {
    id: string;
    name?: string;
    organizationId?: string;
    permissions?: string[];
}
const { api, session } = vi.hoisted(() => ({ api: vi.fn(), session: { user: null as TestUser | null } }));

vi.mock('@/lib/api', () => ({ api, isApiError: () => false }));
vi.mock('@/lib/auth', () => ({ useSession: () => ({ user: session.user }) }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
}));
vi.mock('@ottabase/ui/turnstile', () => ({
    useTurnstile: () => ({ enabled: false, widget: null, error: null, headers: async () => ({}) }),
}));

import { Conversation } from '../Conversation';

const POST_ID = 'post-1';
// The SQLite D1 stand-in is typed for the Worker's tsconfig (Cloudflare types), which this browser-side
// project does not load, so it is brought in at run time.
interface SqliteD1 {
    prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
}
const { sqliteD1 } = await vi.importActual<{ sqliteD1: () => SqliteD1 }>('../../../../ottabase/__tests__/sqlite-d1');

let d1: SqliteD1;

/** Seeds `count` active comments on the post, oldest first; comment 3 is a reply to comment 1. */
async function seedComments(count: number) {
    for (let n = 1; n <= count; n++) {
        await d1
            .prepare(
                'INSERT INTO comments (id, body, target_type, target_id, parent_id, author_name, status, depth, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            )
            .bind(
                `c${n}`,
                `Comment ${n}`,
                'post',
                POST_ID,
                n === 3 ? 'c1' : null,
                `Guest ${n}`,
                'active',
                n === 3 ? 1 : 0,
                Date.UTC(2026, 11, 1, 0, n),
                Date.UTC(2026, 11, 1, 0, n),
            )
            .run();
    }
}

/** Set to keep every comments request waiting, so a test can look at the page while one is in flight. */
let commentsGate: Promise<void> | null = null;
/** Every comments list request the conversation made, as sent. */
const commentRequests: string[] = [];

/** Every change the conversation sent, and what the server says to it. */
const patchRequests: Array<{ url: string; body: unknown }> = [];
type Answer = (url: string, body: Record<string, unknown>) => Promise<unknown>;
const applied: Answer = async (url, body) => ({
    id: url.split('/').pop(),
    ...(typeof body._reaction === 'string' ? { reactions: { [body._reaction]: [session.user?.id] } } : body),
});
let patchAnswer: Answer = applied;

/** The framework API client: comments from the real CRUD handler. */
async function apiClient(url: string, init?: { method?: string; body?: unknown }) {
    if (url.startsWith('/api/ottaorm/comments/') && init?.method === 'PATCH') {
        patchRequests.push({ url, body: init.body });
        return patchAnswer(url, init.body as Record<string, unknown>);
    }
    if (url.startsWith('/api/ottaorm/comments') && (init?.method ?? 'GET') === 'GET') {
        commentRequests.push(url);
        if (commentsGate) await commentsGate;
        const full = new URL(url, 'https://app.test');
        const crudRequest = await parseCrudRequest(new Request(full), full);
        const result = await handleCrud(crudRequest!);
        if (!result.success)
            throw Object.assign(new Error(result.error ?? 'request failed'), { status: result.status });
        return result.data;
    }
    throw new Error(`unexpected request ${url}`);
}

function renderPage() {
    return render(
        <OttaQueryProvider
            apiClient={apiClient as never}
            visibilityScope={{ appId: 'test-app', organizationId: null, principalId: null, authorizationVersion: 0 }}
        >
            <Conversation targetType="post" targetId={POST_ID} />
        </OttaQueryProvider>,
    );
}

/** Clicks any "more" control in the thread until none is left. */
async function expandThread() {
    for (let i = 0; i < 20; i++) {
        const more = screen.queryAllByRole('button', { name: /(show|load|view) (more|older|newer|all)/i });
        if (more.length === 0) return;
        fireEvent.click(more[0]);
        await waitFor(() => expect(screen.queryAllByText(/loading/i)).toHaveLength(0));
    }
}

beforeEach(async () => {
    d1 = sqliteD1();
    const driver = createD1Driver(d1 as never);
    const result = await autoInit({ driver, schema: { commentsTable }, verbose: false });
    expect(result.details.errors).toEqual([]);
    registerConnection('default', driver);
    clearModelRegistry();
    registerModel(Comment);
    api.mockReset();
    session.user = null;
    commentRequests.length = 0;
    patchRequests.length = 0;
    patchAnswer = applied;
});

afterEach(() => {
    clearConnection('default');
    clearModelRegistry();
});

describe('Conversation', () => {
    it('shows all comments and their count for a thread of 15', async () => {
        await seedComments(15);
        renderPage();

        expect(await screen.findByText('Comment 15')).toBeInTheDocument();
        expect(screen.getByText('15 comments')).toBeInTheDocument();
        for (let n = 1; n <= 15; n++) expect(screen.getByText(`Comment ${n}`)).toBeInTheDocument();
    });

    it('lets the reader reach all 16 comments and counts 16, past the default first page', async () => {
        await seedComments(16);
        renderPage();

        expect(await screen.findByText('Comment 1')).toBeInTheDocument();
        await expandThread();
        // Give a fix that loads the rest on its own time to finish.
        await screen.findByText('Comment 16').catch(() => null);
        const shown = Array.from({ length: 16 }, (_, i) => `Comment ${i + 1}`).filter((body) =>
            screen.queryByText(body),
        );
        expect.soft(shown).toHaveLength(16);
        expect.soft(screen.getByText(/^\d+ comments?$/).textContent).toBe('16 comments');
    });

    it('loads a long thread a page at a time and counts all of it from the start', async () => {
        await seedComments(53);
        renderPage();

        expect(await screen.findByText('Comment 50')).toBeInTheDocument();
        expect(screen.queryByText('Comment 51')).toBeNull();
        expect(screen.getByText('53 comments')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Show more comments (3 more)' }));

        expect(await screen.findByText('Comment 53')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /show more comments/i })).toBeNull();
    });

    it('shows a reader the comment they just posted, at the end of a thread longer than one page', async () => {
        await seedComments(53);
        // The page posts through its own API helper; the stand-in stores the row as the route would.
        api.mockImplementation(async (_url: string, init: { body: { body: string; authorName: string } }) => {
            await d1
                .prepare(
                    'INSERT INTO comments (id, body, target_type, target_id, author_name, status, depth, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                )
                .bind(
                    'c-new',
                    init.body.body,
                    'post',
                    POST_ID,
                    init.body.authorName,
                    'active',
                    0,
                    Date.UTC(2026, 11, 2),
                    0,
                )
                .run();
            return { id: 'c-new', status: 'active' };
        });
        renderPage();
        expect(await screen.findByText('Comment 50')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: 'The newest one' } });
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

        // The words stay in the box until the thread has them, so look for the comment itself
        expect(await screen.findByText('The newest one', { selector: 'article p' })).toBeInTheDocument();
        expect(screen.getByText('54 comments')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByLabelText('Write a comment')).toHaveValue(''));
    });

    it('keeps "Show more" off while the thread reloads after a post', async () => {
        await seedComments(53);
        api.mockResolvedValue({ id: 'c-new', status: 'active' });
        renderPage();
        expect(await screen.findByText('Comment 50')).toBeInTheDocument();
        const showMore = () => screen.getByRole('button', { name: /show more comments|loading/i });
        expect(showMore()).toBeEnabled();

        let release = () => {};
        commentsGate = new Promise<void>((resolve) => {
            release = resolve;
        });
        try {
            fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: 'One more' } });
            fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
            fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

            // The reload of the pages on screen is waiting on the gate: a click now would cancel it.
            // (A role query over 53 comments is slow in jsdom, so it gets more than the default second.)
            await waitFor(() => expect(showMore()).toHaveAttribute('aria-disabled', 'true'), { timeout: 8000 });
        } finally {
            commentsGate = null;
            release();
        }
        expect(await screen.findByText('Comment 53')).toBeInTheDocument();
    }, 20_000);
});

/** One comment row as the comments routes store it (a deleted one already has its body blanked). */
async function seedRow(row: {
    id: string;
    body: string;
    parentId?: string;
    status: string;
    depth: number;
    at: number;
    userId?: string;
    organizationId?: string;
}) {
    await d1
        .prepare(
            'INSERT INTO comments (id, body, target_type, target_id, parent_id, author_name, status, depth, created_at, updated_at, user_id, organization_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
            row.id,
            row.body,
            'post',
            POST_ID,
            row.parentId ?? null,
            row.userId ? null : `Writer ${row.id}`,
            row.status,
            row.depth,
            Date.UTC(2026, 11, 1, 0, row.at),
            Date.UTC(2026, 11, 1, 0, row.at),
            row.userId ?? null,
            row.organizationId ?? null,
        )
        .run();
}

/**
 * A: a question; B: an answer to A; C: thanks, in reply to B; D: another comment. `aStatus` is
 * what became of A: 'deleted' (the row stays, body "[deleted]") or 'hidden'. Either way A is not
 * in the active list the page asks for.
 */
async function seedThreadWithRemovedParent(aStatus: 'deleted' | 'hidden') {
    await seedRow({
        id: 'a',
        body: aStatus === 'deleted' ? '[deleted]' : 'A question',
        status: aStatus,
        depth: 0,
        at: 1,
    });
    await seedRow({ id: 'b', body: 'A useful answer', parentId: 'a', status: 'active', depth: 1, at: 2 });
    await seedRow({ id: 'c', body: 'Thanks for the answer', parentId: 'b', status: 'active', depth: 2, at: 3 });
    await seedRow({ id: 'd', body: 'Another comment', status: 'active', depth: 0, at: 4 });
}

/** The smallest element around `text` that also holds every one of `inside`. */
function subtreeOf(text: string, inside: string[]): HTMLElement | null {
    let node: HTMLElement | null = screen.getByText(text);
    const targets = inside.map((body) => screen.getByText(body));
    while (node && !targets.every((target) => node!.contains(target))) node = node.parentElement;
    return node;
}

describe('Conversation, when a comment with replies is removed', () => {
    it.each(['deleted', 'hidden'] as const)(
        'shows the replies to a %s comment under a "not shown" line, and counts the active comments',
        async (aStatus) => {
            await seedThreadWithRemovedParent(aStatus);
            renderPage();

            expect(await screen.findByText('Thanks for the answer')).toBeInTheDocument();
            expect(screen.getAllByText('This comment is not shown')).toHaveLength(1);
            // B and C sit under the placeholder; D stays a top-level comment of its own.
            const placeholder = subtreeOf('This comment is not shown', ['A useful answer', 'Thanks for the answer']);
            expect(placeholder).not.toBeNull();
            expect(placeholder!.contains(screen.getByText('Another comment'))).toBe(false);
            // Nothing of A is drawn.
            expect(screen.queryByText('[deleted]')).toBeNull();
            expect(screen.queryByText('A question')).toBeNull();
            expect(screen.queryByText('Writer a')).toBeNull();
            expect(screen.getByText('3 comments')).toBeInTheDocument();
        },
    );

    it('asks for active comments only', async () => {
        await seedThreadWithRemovedParent('deleted');
        renderPage();
        expect(await screen.findByText('Thanks for the answer')).toBeInTheDocument();

        const wheres = commentRequests.map((url) =>
            JSON.parse(new URL(url, 'https://app.test').searchParams.get('where') ?? '{}'),
        );
        expect(wheres.length).toBeGreaterThan(0);
        for (const where of wheres) expect(where.status).toBe('active');
    });

    it('offers Reply on each reply under the placeholder, and none on the placeholder', async () => {
        await seedThreadWithRemovedParent('hidden');
        session.user = { id: 'u-reader' };
        renderPage();

        expect(await screen.findByText('Thanks for the answer')).toBeInTheDocument();
        expect(screen.getByText('Writer b')).toBeInTheDocument();
        // One Reply for each active comment (B, C and D).
        expect(screen.getAllByRole('button', { name: 'Reply' })).toHaveLength(3);
    });

    it('draws a reply on a later page under its parent, never under a "not shown" line', async () => {
        await seedComments(50);
        await seedRow({ id: 'late', body: 'A late reply', parentId: 'c1', status: 'active', depth: 1, at: 60 });
        renderPage();

        expect(await screen.findByText('Comment 50')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Show more comments (1 more)' }));

        expect(await screen.findByText('A late reply')).toBeInTheDocument();
        expect(screen.queryByText('This comment is not shown')).toBeNull();
        expect(subtreeOf('Comment 1', ['A late reply'])!.contains(screen.getByText('Comment 2'))).toBe(false);
    });
});

describe('Conversation, for the person using it', () => {
    const WRITER = { id: 'u-writer', name: 'Wren', organizationId: 'org-1', permissions: [] as string[] };
    const patches = () => patchRequests.map(({ url, body }) => ({ id: url.split('/').pop(), body }));

    async function seedOwn() {
        await seedRow({ id: 'mine', body: 'Written by me', status: 'active', depth: 0, at: 1, userId: WRITER.id });
        await seedRow({ id: 'theirs', body: 'Written by them', status: 'active', depth: 0, at: 2, userId: 'u-other' });
    }
    async function openMenu(body: string) {
        const row = screen.getByText(body).closest('article')!;
        const trigger = within(row).getByRole('button', { name: /^More for/ });
        fireEvent.keyDown(trigger, { key: 'Enter' });
        return screen.findByRole('menu');
    }

    it('lets a guest write and reply, and asks for a name before it asks the server', async () => {
        await seedOwn();
        renderPage();
        const row = (await screen.findByText('Written by them')).closest('article')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Reply' }));
        const box = screen.getByLabelText('Reply to Anonymous');
        fireEvent.change(box, { target: { value: 'A guest answers' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));

        expect(screen.getByText('Add your name. It is shown with your comment.')).toBeInTheDocument();
        expect(document.activeElement).toBe(screen.getByLabelText('Name'));
        expect(api).not.toHaveBeenCalled();

        api.mockResolvedValue({ id: 'c-guest', status: 'pending' });
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
        await waitFor(() =>
            expect(api).toHaveBeenCalledWith('/api/ottaorm/comments', {
                method: 'POST',
                body: {
                    body: 'A guest answers',
                    targetType: 'post',
                    targetId: POST_ID,
                    parentId: 'theirs',
                    authorName: 'Ada',
                },
                headers: {},
            }),
        );
        // It is not published, and nobody is told that it is
        expect(await screen.findByText(/^Only you see this/)).toBeInTheDocument();
        expect(screen.getByText('A guest answers')).toBeInTheDocument();
        expect(screen.getByText('2 comments')).toBeInTheDocument();
    });

    it('sends the caller’s own headers with a comment: a protected post needs its unlock proof', async () => {
        session.user = WRITER;
        api.mockResolvedValue({ id: 'c-new', status: 'active' });
        render(
            <OttaQueryProvider
                apiClient={apiClient as never}
                visibilityScope={{ appId: 'a', organizationId: null, principalId: null, authorizationVersion: 0 }}
            >
                <Conversation targetType="post" targetId={POST_ID} headers={{ 'X-Post-Unlock': 'proof' }} />
            </OttaQueryProvider>,
        );
        fireEvent.change(await screen.findByLabelText('Write a comment'), { target: { value: 'Behind the door' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
        await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
        expect(api.mock.calls[0][1].headers).toEqual({ 'X-Post-Unlock': 'proof' });
        expect(api.mock.calls[0][1].body).not.toHaveProperty('authorName');
    });

    it('keeps the words and says why when a comment is refused', async () => {
        session.user = WRITER;
        api.mockRejectedValue(new Error('Comments are closed for this post'));
        renderPage();
        const box = await screen.findByLabelText('Write a comment');
        fireEvent.change(box, { target: { value: 'Too late' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Comments are closed for this post');
        expect(box).toHaveValue('Too late');
    });

    it('offers edit and delete on your own comment only, and asks before it deletes', async () => {
        await seedOwn();
        session.user = WRITER;
        renderPage();
        await screen.findByText('Written by them');

        const other = await openMenu('Written by them');
        expect(within(other).queryByRole('menuitem', { name: 'Edit' })).toBeNull();
        expect(within(other).queryByRole('menuitem', { name: 'Delete' })).toBeNull();
        expect(within(other).queryByRole('menuitem', { name: 'Hide' })).toBeNull();
        fireEvent.keyDown(other, { key: 'Escape' });

        const own = await openMenu('Written by me');
        fireEvent.click(within(own).getByRole('menuitem', { name: 'Delete' }));
        const ask = await screen.findByRole('alertdialog');
        expect(within(ask).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(patches()).toEqual([]);
        fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
        await waitFor(() => expect(patches()).toEqual([{ id: 'mine', body: { status: 'deleted' } }]));
    });

    it('saves an edit in place', async () => {
        await seedOwn();
        session.user = WRITER;
        renderPage();
        await screen.findByText('Written by me');
        fireEvent.click(within(await openMenu('Written by me')).getByRole('menuitem', { name: 'Edit' }));
        const box = await screen.findByLabelText('Edit your comment');
        fireEvent.change(box, { target: { value: 'Written better by me' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(patches()).toEqual([{ id: 'mine', body: { body: 'Written better by me' } }]));
    });

    it('shows a reaction at once and sends only the emoji', async () => {
        await seedOwn();
        session.user = WRITER;
        renderPage();
        const row = (await screen.findByText('Written by them')).closest('article')!;
        const react = async () => {
            fireEvent.click(within(row).getByRole('button', { name: 'Add a reaction' }));
            fireEvent.click(await screen.findByRole('button', { name: 'Heart' }));
        };
        await react();
        expect(await within(row).findByRole('button', { name: 'Heart, 1' })).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(patches()).toEqual([{ id: 'theirs', body: { _reaction: '❤️' } }]));
    });

    it('takes a reaction back when the server refuses it, and says why', async () => {
        await seedOwn();
        session.user = WRITER;
        patchAnswer = async () => {
            throw new Error('This comment was deleted');
        };
        renderPage();
        const row = (await screen.findByText('Written by them')).closest('article')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Add a reaction' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Heart' }));
        expect(await within(row).findByText('This comment was deleted')).toBeInTheDocument();
        expect(within(row).queryByRole('button', { name: 'Heart, 1' })).toBeNull();
    });

    it('shows a signed-out reader the counts, with nothing to press', async () => {
        await seedOwn();
        renderPage();
        await screen.findByText('Written by them');
        expect(screen.queryByRole('button', { name: 'Add a reaction' })).toBeNull();
        expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute('href', '/login');
    });

    it('shows a moderator what is held back, in its place, and counts it apart', async () => {
        await seedOwn();
        await seedRow({
            id: 'held',
            body: 'Buy my charts',
            status: 'pending',
            depth: 0,
            at: 3,
            organizationId: 'org-1',
        });
        session.user = { ...WRITER, permissions: ['comments:moderate'] };
        renderPage();

        const row = (await screen.findByText('Buy my charts')).closest('article')!;
        expect(within(row).getByText('Waiting')).toBeInTheDocument();
        expect(screen.getByText('2 comments')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '1 waiting for you' })).toBeInTheDocument();
        fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
        await waitFor(() => expect(patches()).toEqual([{ id: 'held', body: { status: 'active' } }]));
    });

    it('does not offer a moderator of another organization anything to decide', async () => {
        await seedRow({
            id: 'held',
            body: 'Buy my charts',
            status: 'flagged',
            depth: 0,
            at: 3,
            organizationId: 'org-2',
        });
        await seedOwn();
        session.user = { ...WRITER, permissions: ['comments:moderate'] };
        renderPage();
        await screen.findByText('Written by them');
        expect(screen.queryByText('Buy my charts')).toBeNull();
    });
});
