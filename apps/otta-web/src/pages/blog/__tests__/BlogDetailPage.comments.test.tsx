/**
 * A post's comment thread: every comment can be reached and the count is the thread's size, also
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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, session } = vi.hoisted(() => ({ api: vi.fn(), session: { user: null as { id: string } | null } }));

vi.mock('@/hooks/useAppBrand', () => ({ useAppBrand: () => ({ name: 'Test App' }) }));
vi.mock('@/lib/api', () => ({ api, isApiError: () => false }));
vi.mock('@/lib/auth', () => ({ useSession: () => ({ user: session.user }) }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
    useParams: () => ({ slug: 'hello-world' }),
    useSearch: () => ({}),
    useNavigate: () => vi.fn(),
    useLocation: () => ({ pathname: '/blog/hello-world', href: '/blog/hello-world', state: {} }),
}));
vi.mock('@ottabase/ui/turnstile', () => ({
    useTurnstile: () => ({ enabled: false, widget: null, error: null, headers: async () => ({}) }),
}));
// The post body renderer is outside the comment thread under test.
vi.mock('@ottabase/ottablog/renderer', () => ({ BlogRenderer: () => <div>post body</div> }));
vi.mock('@ottabase/ottablog/share', () => ({ ShareButton: () => null }));

import { BlogDetailPage } from '../BlogDetailPage';

const POST_ID = 'post-1';
const POST = {
    id: POST_ID,
    title: 'Hello world',
    slug: 'hello-world',
    excerpt: null,
    blurbText: null,
    photoNote: null,
    photoAlbum: null,
    content: { time: 0, blocks: [], version: '2' },
    contentType: 'blog',
    status: 'published',
    heroImage: null,
    seoMeta: null,
    footnotes: null,
    authorId: null,
    readingTimeMinutes: 1,
    wordCount: 10,
    isFeatured: false,
    allowComments: true,
    publishedAt: '2026-12-01T00:00:00Z',
    seriesId: null,
    seriesOrder: null,
};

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
/** Every comments list request the page made, as sent. */
const commentRequests: string[] = [];
/** The headers of each of them. */
const commentHeaders: (Record<string, string> | undefined)[] = [];
/** What the public blog route answers with; a test may lock it. */
let post: Record<string, unknown> = POST;

/** The framework API client: the post from the public blog route, comments from the real CRUD handler. */
async function apiClient(url: string, init?: { method?: string; headers?: Record<string, string> }) {
    if (url.startsWith('/api/blog/posts/by-slug/')) return post;
    if (url.startsWith('/api/ottaorm/comments') && (init?.method ?? 'GET') === 'GET') {
        commentRequests.push(url);
        commentHeaders.push(init?.headers);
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
            <BlogDetailPage />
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
    commentHeaders.length = 0;
    post = POST;
});

afterEach(() => {
    clearConnection('default');
    clearModelRegistry();
});

describe('BlogDetailPage comment thread', () => {
    it('asks for the comments of an unlocked post with the proof that it was unlocked', async () => {
        await seedComments(2);
        post = { ...POST, isProtected: true, content: null };
        api.mockResolvedValue({ ...POST, isProtected: true, unlockToken: 'proof' });
        renderPage();

        fireEvent.change(await screen.findByLabelText('This post needs a password'), {
            target: { value: 'open sesame' },
        });
        expect(commentRequests).toHaveLength(0);
        fireEvent.click(screen.getByRole('button', { name: 'Open the post' }));

        expect(await screen.findByText('Comment 1')).toBeInTheDocument();
        expect(commentHeaders.length).toBeGreaterThan(0);
        for (const headers of commentHeaders) expect(headers).toEqual({ 'X-Post-Unlock': 'proof' });
    });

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

        // The name is asked for once there is something to sign
        fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: 'The newest one' } });
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post comment' }));

        // The words stay in the box until the thread has them, so look for the comment itself
        expect(await screen.findByText('The newest one', { selector: 'article p' })).toBeInTheDocument();
        expect(screen.getByText('54 comments')).toBeInTheDocument();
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
            // The name is asked for once there is something to sign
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
}) {
    await d1
        .prepare(
            'INSERT INTO comments (id, body, target_type, target_id, parent_id, author_name, status, depth, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
            row.id,
            row.body,
            'post',
            POST_ID,
            row.parentId ?? null,
            `Writer ${row.id}`,
            row.status,
            row.depth,
            Date.UTC(2026, 11, 1, 0, row.at),
            Date.UTC(2026, 11, 1, 0, row.at),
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

describe('BlogDetailPage comment thread, when a comment with replies is removed', () => {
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

describe('comments list route, as the thread calls it', () => {
    const list = async (query: string) => {
        const full = new URL(`/api/ottaorm/comments?${query}`, 'https://app.test');
        return handleCrud((await parseCrudRequest(new Request(full), full))!);
    };
    const where = encodeURIComponent(JSON.stringify({ targetType: 'post', targetId: POST_ID, status: 'active' }));

    it('answers a request with no window with the first 15, oldest first, and the full total', async () => {
        await seedComments(16);
        const result = await list(`where=${where}&orderBy=createdAt&orderDirection=asc`);
        const body = result.data as { data: Array<{ body: string }>; pagination: Record<string, unknown> };

        expect(body.data).toHaveLength(15);
        expect(body.data.at(-1)?.body).toBe('Comment 15');
        expect(body.pagination).toMatchObject({ page: 1, perPage: 15, total: 16, totalPages: 2 });
    });

    it('serves the rest on page 2 and refuses a page over 100 or a window over 1000', async () => {
        await seedComments(16);
        const page2 = await list(`where=${where}&orderBy=createdAt&orderDirection=asc&page=2&perPage=15`);
        expect((page2.data as { data: Array<{ body: string }> }).data.map((c) => c.body)).toEqual(['Comment 16']);

        expect((await list(`where=${where}&perPage=101`)).status).toBe(400);
        expect((await list(`where=${where}&limit=1001`)).status).toBe(400);
    });
});
