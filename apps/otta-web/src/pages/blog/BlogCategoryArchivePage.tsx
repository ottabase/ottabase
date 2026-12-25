/** Every post in one category. */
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

interface CategoryInfo {
    id: string;
    name: string;
    slug: string;
    description?: string | null;
}

export function BlogCategoryArchivePage() {
    const { slug } = useParams({ strict: false }) as { slug?: string };
    const lang = useBlogLanguage();

    const {
        data: category,
        isLoading: isLoadingCategory,
        error: lookupError,
        refetch: lookAgain,
    } = useApiQuery<CategoryInfo>({
        entity: 'categories',
        queryKey: ['by-slug', slug],
        endpoint: `/api/blog/categories/by-slug/${encodeURIComponent(slug ?? '')}`,
        queryOptions: { enabled: !!slug, staleTime: 60_000, meta: { errorPresentation: 'inline' } },
    });

    const {
        data: response,
        isLoading: isLoadingPosts,
        error: postsError,
        refetch: askAgain,
    } = useApiQuery<BlogPostsResponse>({
        entity: 'posts',
        queryKey: ['category-archive', slug, lang],
        endpoint:
            `/api/blog/posts?categoryId=${encodeURIComponent(category?.id ?? '')}&perPage=50` +
            (lang ? '&lang=' + encodeURIComponent(lang) : ''),
        queryOptions: { enabled: !!category?.id, ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });

    const posts = response?.data ?? [];
    const loading = isLoadingCategory || isLoadingPosts;
    return (
        <ArchiveFrame
            kind="Category"
            title={loading ? null : category?.name}
            seo={{
                title: category?.name ?? 'Category',
                description: category?.description || `Every post in ${category?.name}`,
            }}
            description={category?.description}
            count={posts.length ? `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}` : undefined}
            failed={failure([lookupError, lookAgain], [postsError, askAgain])}
            missing={{
                title: 'There is no such category',
                text: 'It may have been renamed. Everything we have written is still on the blog.',
            }}
            empty="Nothing has been filed here yet"
        >
            {posts.length > 0 ? <PostsByMonth posts={posts} lang={lang} /> : null}
        </ArchiveFrame>
    );
}

export default BlogCategoryArchivePage;
