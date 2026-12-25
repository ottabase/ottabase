/** Every post with one tag. */
import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { BlogPostData } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { useParams } from '@tanstack/react-router';
import { ArchiveFrame, failure, useBlogLanguage } from './ArchiveFrame';
import { PostsByMonth } from './PostEntry';

interface BlogPostsResponse {
    data: BlogPostData[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

interface TagInfo {
    id: string;
    name: string;
    slug: string;
    color?: string;
    type?: string;
}

export function BlogTagArchivePage() {
    const { slug } = useParams({ strict: false }) as { slug?: string };
    const lang = useBlogLanguage();

    const {
        data: tag,
        isLoading: isLoadingTag,
        error: lookupError,
        refetch: lookAgain,
    } = useApiQuery<TagInfo>({
        entity: 'post_tags',
        queryKey: ['by-slug', slug],
        endpoint: `/api/blog/tags/by-slug/${encodeURIComponent(slug ?? '')}`,
        queryOptions: { enabled: !!slug, staleTime: 60_000, meta: { errorPresentation: 'inline' } },
    });

    const {
        data: response,
        isLoading: isLoadingPosts,
        error: postsError,
        refetch: askAgain,
    } = useApiQuery<BlogPostsResponse>({
        entity: 'posts',
        queryKey: ['tag-archive', slug, lang],
        endpoint:
            `/api/blog/posts?tagId=${encodeURIComponent(tag?.id ?? '')}&perPage=50` +
            (lang ? '&lang=' + encodeURIComponent(lang) : ''),
        queryOptions: { enabled: !!tag?.id, ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });

    const posts = response?.data ?? [];
    const loading = isLoadingTag || isLoadingPosts;
    return (
        <ArchiveFrame
            kind="Tag"
            title={loading ? null : tag?.name}
            seo={{ title: `Tagged ${tag?.name}`, description: `Every post tagged ${tag?.name}` }}
            count={posts.length ? `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}` : undefined}
            failed={failure([lookupError, lookAgain], [postsError, askAgain])}
            missing={{
                title: 'Nothing carries that tag',
                text: 'It may have been renamed. Everything we have written is still on the blog.',
            }}
            empty="No post carries this tag yet"
        >
            {posts.length > 0 ? <PostsByMonth posts={posts} lang={lang} /> : null}
        </ArchiveFrame>
    );
}

export default BlogTagArchivePage;
