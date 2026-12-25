import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { BlogPostData } from '@ottabase/ottablog';
import { formatDate } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Link } from '@tanstack/react-router';
import { localizedPostSearch } from './blogLinks';

/** How far back a reader is led post by post. From an older one than these, the way on is the newest. */
const REACH = 24;

/**
 * The post to go on with: the one that came out before this one, or the newest when this one is the first or an old one.
 * A thought has no title to offer, so it is passed over.
 */
export function nextPost(posts: BlogPostData[], id: string): BlogPostData | undefined {
    const at = posts.findIndex((post) => post.id === id);
    const offered = (post: BlogPostData) => post.id !== id && post.contentType !== 'blurb';
    return posts.slice(at + 1).find(offered) ?? posts.find(offered);
}

/** The last thing on a post's page, under its comments. A part of a series has its own way on. */
export function NextPost({ id, lang }: { id: string; lang?: string }) {
    const { data } = useApiQuery<{ data: BlogPostData[] }>({
        entity: 'posts',
        queryKey: ['read-next', lang ?? ''],
        endpoint: `/api/blog/posts?perPage=${REACH}${lang ? '&lang=' + encodeURIComponent(lang) : ''}`,
        // Not worth a word when it fails: the page is whole without it
        queryOptions: { ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'silent' } },
    });
    const post = nextPost(data?.data ?? [], id);
    if (!post) return null;
    return (
        <nav aria-label="Read next" className="mt-16 border-t border-input pt-6">
            <Link
                to="/blog/$slug"
                params={{ slug: post.slug }}
                search={localizedPostSearch(post, lang)}
                className="group flex flex-col items-start gap-2 rounded-lg"
            >
                <span className="text-sm text-muted-foreground">Read next</span>
                <span className="max-w-full text-balance [overflow-wrap:anywhere] font-heading text-3xl font-semibold leading-[1.1] tracking-[-0.045em] transition-colors duration-fast ease-theme group-hover:text-accent-foreground sm:text-4xl">
                    {post.title}
                </span>
                {post.excerpt && (
                    <span className="line-clamp-2 max-w-[52ch] text-pretty leading-relaxed text-muted-foreground">
                        {post.excerpt}
                    </span>
                )}
                {post.publishedAt && (
                    <span className="mt-1 text-sm text-subtle-foreground">{formatDate(post.publishedAt)}</span>
                )}
            </Link>
        </nav>
    );
}
