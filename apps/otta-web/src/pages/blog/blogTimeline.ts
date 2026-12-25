import type { ContentType } from '@ottabase/ottablog';

/** Preserve API chronology while lifting only highlight-capable content into the featured rail. */
export function partitionBlogTimeline<T extends { contentType?: ContentType; isFeatured?: boolean }>(posts: T[]) {
    return {
        featuredPosts: posts.filter((post) => post.isFeatured && post.contentType !== 'blurb'),
        timelinePosts: posts.filter((post) => !post.isFeatured || post.contentType === 'blurb'),
    };
}

/**
 * The front page in reading order. The newest featured post leads; without one, the newest post that is not a thought
 * does. The next two featured posts stand under it as a pair, and one alone goes back to its place in time, because
 * half a row looks like something is missing. `rest` keeps the order the server gave.
 */
export function arrangeFrontPage<T extends { id: string; contentType?: ContentType; isFeatured?: boolean }>(
    posts: T[],
) {
    const { featuredPosts } = partitionBlogTimeline(posts);
    const lead = featuredPosts[0] ?? posts.find((post) => post.contentType !== 'blurb') ?? null;
    const others = featuredPosts.filter((post) => post !== lead).slice(0, 2);
    const pair = others.length === 2 ? others : [];
    const taken = new Set([lead, ...pair]);
    return { lead, pair, rest: posts.filter((post) => !taken.has(post)) };
}

export interface MonthOfPosts<T> {
    key: string;
    /** The first day of the month, UTC like the archives. Null for posts without a readable date. */
    date: Date | null;
    posts: T[];
}

/** Runs of posts from the same month, in the order given. */
export function monthsOf<T extends { publishedAt?: Date | string | number | null }>(posts: T[]): MonthOfPosts<T>[] {
    const months: MonthOfPosts<T>[] = [];
    for (const post of posts) {
        const at = new Date(post.publishedAt ?? NaN);
        const dated = !Number.isNaN(at.getTime());
        const key = dated ? `${at.getUTCFullYear()}-${at.getUTCMonth() + 1}` : 'undated';
        const last = months.at(-1);
        if (last?.key === key) last.posts.push(post);
        else {
            const date = dated ? new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1)) : null;
            months.push({ key, date, posts: [post] });
        }
    }
    return months;
}

export interface BlogFilter {
    contentType: ContentType | '';
    seriesId: string;
    search: string;
}

/**
 * Whether a post already on screen belongs under a filter that is still being fetched. The list answers at once with
 * what it has, and the server's answer, which also knows the posts not loaded, replaces it.
 */
export function matchesFilter(
    post: {
        contentType?: ContentType;
        seriesId?: string | null;
        title: string;
        excerpt?: string | null;
        blurbText?: string | null;
    },
    { contentType, seriesId, search }: BlogFilter,
): boolean {
    if (contentType && post.contentType !== contentType) return false;
    if (seriesId && post.seriesId !== seriesId) return false;
    const words = search.trim().toLowerCase();
    return !words || [post.title, post.excerpt, post.blurbText].some((text) => text?.toLowerCase().includes(words));
}
