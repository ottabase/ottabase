import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { BlogPostData } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';

/** A release note is a blog post of type `changelog`, read from the public blog API. */
export type ChangelogEntry = BlogPostData & { tags?: { id: string; name: string; slug: string }[] };

interface ChangelogListResponse {
    data: ChangelogEntry[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

const PER_PAGE = 24;

/** One page of release notes, the newest first. */
export function useChangelog(page = 1) {
    return useApiQuery<ChangelogListResponse>({
        entity: 'posts',
        queryKey: ['changelog-list', { page, perPage: PER_PAGE }],
        endpoint: `/api/blog/posts?contentType=changelog&perPage=${PER_PAGE}&page=${page}`,
        queryOptions: { ...BLOG_LIST_QUERY_CONFIG, placeholderData: (previous) => previous },
    });
}

/** The day a post came out on, short for a list that names the month and whole for one that does not. Both UTC. */
export function entryDate(publishedAt: ChangelogEntry['publishedAt']) {
    const date = new Date(publishedAt ?? NaN);
    if (Number.isNaN(date.getTime())) return null;
    return {
        iso: date.toISOString(),
        short: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        label: date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
    };
}
