/** Every post by one person. Linked from the byline of each of them. */
import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { PostAuthor } from '@/types/blog';
import type { BlogPostData } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Avatar, AvatarFallback, AvatarImage, Skeleton } from '@ottabase/ui';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { useParams } from '@tanstack/react-router';
import { ArchiveFrame, failure, useBlogLanguage } from './ArchiveFrame';
import { PostsByMonth } from './PostEntry';

interface BlogPostsResponse {
    data: BlogPostData[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

export function BlogAuthorArchivePage() {
    const { authorId } = useParams({ strict: false }) as { authorId?: string };
    const lang = useBlogLanguage();

    const {
        data: author,
        isLoading: isLoadingAuthor,
        error: lookupError,
        refetch: lookAgain,
    } = useApiQuery<PostAuthor>({
        entity: 'blog_authors',
        queryKey: ['by-id', authorId],
        endpoint: `/api/blog/authors/${encodeURIComponent(authorId ?? '')}`,
        queryOptions: { enabled: !!authorId, staleTime: 60_000, meta: { errorPresentation: 'inline' } },
    });

    // ponytail: first 50 posts, same as the tag/category archives; add paging when an author outgrows it.
    const {
        data: response,
        isLoading: isLoadingPosts,
        error: postsError,
        refetch: askAgain,
    } = useApiQuery<BlogPostsResponse>({
        entity: 'posts',
        queryKey: ['author-archive', authorId, lang],
        endpoint:
            `/api/blog/posts?authorId=${encodeURIComponent(author?.id ?? '')}&perPage=50` +
            (lang ? '&lang=' + encodeURIComponent(lang) : ''),
        queryOptions: { enabled: !!author?.id, ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });

    const posts = response?.data ?? [];
    const total = response?.pagination.total ?? posts.length;
    const loading = isLoadingAuthor || isLoadingPosts;
    const name = author?.name || 'Anonymous';
    return (
        <ArchiveFrame
            kind="Author"
            title={loading ? null : author && name}
            seo={{ title: `Posts by ${name}`, description: `Everything ${name} has written here` }}
            count={total ? `${total} ${total === 1 ? 'post' : 'posts'}` : undefined}
            mark={
                loading ? (
                    <Skeleton className="size-20 rounded-full" />
                ) : (
                    <Avatar className="size-20">
                        {author?.image && <AvatarImage src={sanitizeUrl(author.image)} alt="" />}
                        <AvatarFallback className="bg-accent font-heading text-3xl font-semibold tracking-[-0.04em] text-accent-foreground">
                            {name.charAt(0).toUpperCase()}
                        </AvatarFallback>
                    </Avatar>
                )
            }
            failed={failure([lookupError, lookAgain], [postsError, askAgain])}
            missing={{
                title: 'Nobody by that name writes here',
                text: 'They may not have published anything yet. The rest of the blog is open.',
            }}
            empty={lang ? 'Nothing in this language yet' : 'Nothing published yet'}
        >
            {posts.length > 0 ? <PostsByMonth posts={posts} lang={lang} /> : null}
        </ArchiveFrame>
    );
}

export default BlogAuthorArchivePage;
