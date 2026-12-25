/** One series, its parts in reading order on one line. */
import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { BlogPostData } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { useParams } from '@tanstack/react-router';
import { ArchiveFrame, failure, useBlogLanguage } from './ArchiveFrame';
import { PostEntry } from './PostEntry';

interface BlogPostsResponse {
    data: BlogPostData[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

interface SeriesInfo {
    id: string;
    title: string;
    slug: string;
    description?: string | null;
    isComplete?: boolean;
}

export function BlogSeriesArchivePage() {
    const { slug } = useParams({ strict: false }) as { slug?: string };
    const lang = useBlogLanguage();

    const {
        data: series,
        isLoading: isLoadingSeries,
        error: lookupError,
        refetch: lookAgain,
    } = useApiQuery<SeriesInfo>({
        entity: 'post_series',
        queryKey: ['by-slug', slug],
        endpoint: `/api/blog/series/by-slug/${encodeURIComponent(slug ?? '')}`,
        queryOptions: { enabled: !!slug, staleTime: 60_000, meta: { errorPresentation: 'inline' } },
    });

    const {
        data: response,
        isLoading: isLoadingPosts,
        error: postsError,
        refetch: askAgain,
    } = useApiQuery<BlogPostsResponse>({
        entity: 'posts',
        queryKey: ['series-archive', slug, lang],
        endpoint:
            `/api/blog/posts?seriesId=${encodeURIComponent(series?.id ?? '')}&orderBy=seriesOrder&orderDirection=asc&perPage=50` +
            (lang ? '&lang=' + encodeURIComponent(lang) : ''),
        queryOptions: { enabled: !!series?.id, ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });

    const posts = response?.data ?? [];
    const loading = isLoadingSeries || isLoadingPosts;
    const parts = `${posts.length} ${posts.length === 1 ? 'part' : 'parts'}`;
    return (
        <ArchiveFrame
            kind="Series"
            title={loading ? null : series?.title}
            seo={{
                title: `${series?.title}, a series`,
                description: series?.description || `All the parts of ${series?.title}, in order`,
            }}
            description={series?.description}
            count={posts.length ? (series?.isComplete ? `${parts}, complete` : `${parts} so far`) : undefined}
            failed={failure([lookupError, lookAgain], [postsError, askAgain])}
            missing={{
                title: 'There is no such series',
                text: 'It may have been renamed. Its posts are still on the blog.',
            }}
            empty="The first part is still being written"
        >
            {posts.length > 0 ? (
                <div className="border-t border-input pt-10">
                    <ol className="series-line">
                        {posts.map((post, index) => (
                            <li key={post.id}>
                                {/* An unnumbered part takes its place in the line */}
                                <PostEntry
                                    post={{ ...post, seriesOrder: post.seriesOrder ?? index + 1 }}
                                    lang={lang}
                                    showSeries
                                />
                            </li>
                        ))}
                    </ol>
                </div>
            ) : null}
        </ArchiveFrame>
    );
}

export default BlogSeriesArchivePage;
