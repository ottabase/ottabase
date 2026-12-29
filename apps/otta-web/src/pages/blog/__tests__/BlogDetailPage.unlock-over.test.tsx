/**
 * A protected post whose unlock is over while the page is open: the two hours have passed, or the author changed the
 * password. The comments route then answers 403 POST_LOCKED. The page should ask for the password again where the reader
 * is, keep what they were writing, and carry on once they give it, without a reload.
 *
 * The server is a stand-in with the Worker's answers (worker/routes/__tests__/post-unlock-after-password-change.test.ts
 * checks those over the real one): a token it does not know gets 403 POST_LOCKED for the list and for a new comment, and
 * 404 for somebody else's comment by its id. Errors are the real ApiError.
 */
import { ApiError } from '@ottabase/api';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Init {
    method?: string;
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
}
const { server, session } = vi.hoisted(() => ({
    server: { answer: async (_url: string, _init?: unknown): Promise<unknown> => null },
    session: { user: null as { id: string; name: string } | null },
}));

vi.mock('@/hooks/useAppBrand', () => ({ useAppBrand: () => ({ name: 'Test App' }) }));
vi.mock('@/lib/api', async () => {
    const real = await vi.importActual<typeof import('@ottabase/api')>('@ottabase/api');
    return {
        api: (url: string, init?: unknown) => server.answer(url, init),
        isApiError: real.isApiError,
        ApiError: real.ApiError,
        getErrorMessage: real.getErrorMessage,
    };
});
vi.mock('@/lib/auth', () => ({ useSession: () => ({ user: session.user }) }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
    useParams: () => ({ slug: 'locked-post' }),
    useSearch: () => ({}),
    useNavigate: () => vi.fn(),
    useLocation: () => ({ pathname: '/blog/locked-post', href: '/blog/locked-post', state: {} }),
}));
vi.mock('@ottabase/ui/turnstile', () => ({
    useTurnstile: () => ({ enabled: false, widget: null, error: null, headers: async () => ({}) }),
}));
// The post body renderer is outside the thread under test.
vi.mock('@ottabase/ottablog/renderer', () => ({
    BlogRenderer: () => <div>post body</div>,
    initOttablog: async () => undefined,
}));
vi.mock('@ottabase/ottablog/share', () => ({ ShareButton: () => null }));

import { BlogDetailPage } from '../BlogDetailPage';

const PASSWORD = 'open sesame';
const READER = { id: 'u-reader', name: 'Rea Reader' };
const LOCKED = {
    id: 'post-1',
    title: 'Locked post',
    slug: 'locked-post',
    excerpt: null,
    content: null,
    contentType: 'blog',
    status: 'published',
    authorId: null,
    allowComments: true,
    isProtected: true,
    publishedAt: '2026-12-01T00:00:00Z',
    seriesId: null,
};
const OPEN = { ...LOCKED, content: { time: 0, blocks: [], version: '2' } };

/** The one token the server takes now. Empty: the unlock is over for everyone. */
let goodToken = '';
let unlocks = 0;
let comments: Array<Record<string, unknown>> = [];
/** Every request about comments, as sent. */
let sent: Array<{ method: string; id?: string; token?: string; body?: Record<string, unknown> }> = [];
/** How many comments the server gives at a time, whatever was asked for. Null: what was asked for. */
let pageOf: number | null = null;
/** Set to have the server refuse a new comment for a reason that is not the lock. */
let refuseWrite: ApiError | null = null;

const refusal = (status: number, code: string, error: string) => new ApiError({ error, code, status });
const postLocked = () => refusal(403, 'POST_LOCKED', 'Unlock this post with its password to see its comments');

async function answer(url: string, init: Init = {}): Promise<unknown> {
    const method = init.method ?? 'GET';
    if (url.startsWith('/api/blog/posts/by-slug/')) return LOCKED;
    if (url.startsWith('/api/blog/posts/unlock')) {
        if (init.body?.password !== PASSWORD) throw refusal(401, 'INVALID_PASSWORD', 'Invalid password');
        goodToken = `proof-${++unlocks}`;
        return { ...OPEN, unlockToken: goodToken, unlockExpiresAt: Date.now() + 7_200_000 };
    }
    if (!url.startsWith('/api/ottaorm/comments')) throw new Error(`unexpected request ${url}`);

    const full = new URL(url, 'https://app.test');
    const id = full.pathname.split('/')[4];
    const token = init.headers?.['X-Post-Unlock'];
    const isOpen = goodToken !== '' && token === goodToken;
    sent.push({ method, id, token, body: init.body });

    if (method === 'PATCH') {
        const comment = comments.find((entry) => entry.id === id);
        // People reach their own comment without the unlock
        if (!comment || (!isOpen && comment.userId !== session.user?.id)) {
            throw refusal(404, 'NOT_FOUND', 'Comment not found');
        }
        const { _reaction, ...fields } = init.body ?? {};
        // The reaction is kept: the list read that follows has it too
        if (_reaction) return Object.assign(comment, { reactions: { [String(_reaction)]: [session.user?.id] } });
        return Object.assign(comment, fields);
    }
    if (!isOpen) throw postLocked();
    if (method === 'POST') {
        if (refuseWrite) throw refuseWrite;
        const row = comment(comments.length + 1, { body: init.body?.body, userId: session.user?.id });
        comments.push(row);
        return row;
    }
    const page = Number(full.searchParams.get('page') ?? 1);
    const perPage = pageOf ?? Number(full.searchParams.get('perPage') ?? 15);
    return {
        data: comments.slice((page - 1) * perPage, page * perPage),
        pagination: { page, perPage, total: comments.length, totalPages: Math.ceil(comments.length / perPage) },
    };
}

function comment(n: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: `c${n}`,
        body: `Comment ${n}`,
        targetType: 'post',
        targetId: LOCKED.id,
        parentId: null,
        userId: null,
        authorName: `Guest ${n}`,
        organizationId: null,
        status: 'active',
        depth: 0,
        createdAt: Date.UTC(2026, 11, 1, 0, n),
        reactions: {},
        ...fields,
    };
}
const seed = (count: number) => {
    comments = Array.from({ length: count }, (_, i) => comment(i + 1));
};

const QUESTION = 'This post needs a password';
/** A role query over 50 comments is slow in jsdom. */
const SLOW = { timeout: 8000 };

async function givePassword() {
    fireEvent.change(await screen.findByLabelText(QUESTION, undefined, SLOW), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the post' }));
}

/** The page, with the post opened by its password and the first comments on screen. */
async function openPost() {
    render(
        <OttaQueryProvider
            apiClient={((url: string, init?: Init) => answer(url, init)) as never}
            visibilityScope={{ appId: 'test-app', organizationId: null, principalId: null, authorizationVersion: 0 }}
        >
            <BlogDetailPage />
        </OttaQueryProvider>,
    );
    await givePassword();
    expect(await screen.findByText('Comment 1', undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByLabelText(QUESTION)).toBeNull();
}

const typeComment = (words: string) =>
    fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: words } });
const box = () => screen.findByLabelText('Write a comment', undefined, SLOW);

beforeEach(() => {
    server.answer = answer as typeof server.answer;
    session.user = READER;
    goodToken = '';
    unlocks = 0;
    comments = [];
    pageOf = null;
    sent = [];
    refuseWrite = null;
});

describe('BlogDetailPage, when the unlock is over while the page is open', () => {
    it('asks for the password again when the comments are refused, keeps the words, and loads the comments', async () => {
        // Two at a time, so that there is more to show without a long thread to draw
        seed(5);
        pageOf = 2;
        await openPost();
        typeComment('Half a thought');

        goodToken = '';
        fireEvent.click(screen.getByRole('button', { name: /show more comments/i }));
        await givePassword();

        sent = [];
        expect(await screen.findByText('Comment 1', undefined, SLOW)).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByLabelText(QUESTION)).toBeNull(), SLOW);
        expect(await box()).toHaveValue('Half a thought');
        await waitFor(() => expect(sent.length).toBeGreaterThan(0), SLOW);
        for (const request of sent) expect(request.token).toBe('proof-2');
    }, 30_000);

    it('asks for the password again when a new comment is refused, and the same words can then be posted', async () => {
        seed(2);
        await openPost();
        typeComment('Worth saying twice');

        goodToken = '';
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
        await givePassword();

        await waitFor(() => expect(screen.queryByLabelText(QUESTION)).toBeNull(), SLOW);
        expect(await box()).toHaveValue('Worth saying twice');
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));
        expect(await screen.findByText('Worth saying twice', { selector: 'article p' }, SLOW)).toBeInTheDocument();
        expect(sent.filter((request) => request.method === 'POST').at(-1)?.token).toBe('proof-2');
    }, 30_000);

    it('does not ask for the password when a comment is refused for another reason', async () => {
        seed(2);
        await openPost();
        refuseWrite = refusal(403, 'COMMENTS_CLOSED', 'Comments are closed for this post');
        typeComment('Too late');
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

        expect((await screen.findByRole('alert')).textContent).toBe('Comments are closed for this post');
        expect(screen.queryByLabelText(QUESTION)).toBeNull();
        expect(await box()).toHaveValue('Too late');
    });
});

describe('BlogDetailPage, changing comments on a post that was unlocked', () => {
    it('sends the proof with a reaction to a comment by someone else', async () => {
        seed(1);
        await openPost();
        const row = screen.getByText('Comment 1').closest('article')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Add a reaction' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Heart' }));

        await waitFor(() => expect(sent.some((request) => request.method === 'PATCH')).toBe(true));
        expect(sent.find((request) => request.method === 'PATCH')).toMatchObject({ id: 'c1', token: 'proof-1' });
        expect(await within(row).findByRole('button', { name: 'Heart, 1' })).toBeInTheDocument();
        expect(within(row).queryByText('Comment not found')).toBeNull();
    });

    it('saves an edit of the reader’s own comment', async () => {
        seed(1);
        comments.push(comment(2, { body: 'Written by me', userId: READER.id }));
        await openPost();
        const row = screen.getByText('Written by me').closest('article')!;
        fireEvent.keyDown(within(row).getByRole('button', { name: /^More for the comment by/ }), { key: 'Enter' });
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
        fireEvent.change(await screen.findByLabelText('Edit your comment'), { target: { value: 'Written better' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Written better', { selector: 'article p' }, SLOW)).toBeInTheDocument();
        // Every change carries the proof, also one the server would take without it
        expect(sent.filter((request) => request.method === 'PATCH').at(-1)).toMatchObject({
            id: 'c2',
            token: 'proof-1',
        });
    });

    it('asks for the password again when a reaction is answered "not found" because the unlock is over', async () => {
        seed(1);
        await openPost();
        goodToken = '';
        const row = screen.getByText('Comment 1').closest('article')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Add a reaction' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Heart' }));
        // One comment by its id answers "not found" for a lock too; the list is asked, and it says which it is
        expect(await screen.findByLabelText(QUESTION, undefined, SLOW)).toBeInTheDocument();
        expect(within(row).queryByRole('button', { name: 'Heart, 1' })).toBeNull();
    });
});
