import { formatDate, formatShortDate, getActiveTheme, type BlogPostData } from '@ottabase/ottablog';
import { BlurbRenderer, defaultTheme, PhotoJournalRenderer } from '@ottabase/ottablog/renderer';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { localizedPostSearch } from './blogLinks';
import { monthsOf } from './blogTimeline';

/** What a post is in a list: a row with rules above and below, a slip of paper, or a strip of film. */
export function entryKind(post: Pick<BlogPostData, 'contentType' | 'isProtected'>): 'entry' | 'slip' | 'strip' {
    if (post.isProtected) return 'entry';
    return post.contentType === 'blurb' ? 'slip' : post.contentType === 'photo' ? 'strip' : 'entry';
}

/**
 * One post in any list. The whole of it is the link, and the active blog theme draws it. A protected post arrives
 * without its words or pictures, whatever it is, so it is always an article's row, which shows the lock.
 */
export function PostEntry({
    post,
    lang,
    showSeries = false,
}: {
    post: BlogPostData;
    lang?: string;
    /** Number the row by its place in its series */
    showSeries?: boolean;
}) {
    const kind = entryKind(post);
    const theme = getActiveTheme() ?? defaultTheme;
    const renderCard = theme.renderers.renderCard ?? defaultTheme.renderers.renderCard;

    let drawn: ReactNode;
    if (kind === 'slip') drawn = <BlurbRenderer post={post} variant="timeline" formatDate={formatShortDate} />;
    else if (kind === 'strip')
        drawn = <PhotoJournalRenderer post={post} variant="timeline" formatDate={formatShortDate} />;
    else {
        const shown = post.isProtected ? { ...post, contentType: 'blog' as const } : post;
        drawn = renderCard?.(shown, {
            post: shown,
            showHeroImage: true,
            showExcerpt: true,
            showMetadata: true,
            showSeries,
            formatDate: formatShortDate,
        });
    }
    return (
        <Link
            to="/blog/$slug"
            params={{ slug: post.slug }}
            search={localizedPostSearch(post, lang)}
            className="post-entry"
            aria-label={
                kind === 'slip'
                    ? `Thought${post.author?.name ? ` by ${post.author.name}` : ''}: ${post.blurbText ?? post.title}`
                    : undefined
            }
        >
            {drawn}
        </Link>
    );
}

export function PostList({ posts, lang }: { posts: BlogPostData[]; lang?: string }) {
    return (
        <ul className="blog-list">
            {posts.map((post) => (
                <li key={post.id} data-kind={entryKind(post)}>
                    <PostEntry post={post} lang={lang} />
                </li>
            ))}
        </ul>
    );
}

/** Posts under the month they came out in. The month's name opens the whole of that month. */
export function PostsByMonth({ posts, lang }: { posts: BlogPostData[]; lang?: string }) {
    return (
        <div className="blog-months">
            {monthsOf(posts).map((month) => (
                <section key={month.key} className="blog-month">
                    <h2 className="blog-month__name">
                        {month.date ? (
                            <Link
                                to="/blog/archive/$year/$month"
                                params={{
                                    year: String(month.date.getUTCFullYear()),
                                    month: String(month.date.getUTCMonth() + 1),
                                }}
                                search={lang ? { lang } : undefined}
                                className="link-line"
                            >
                                {formatDate(month.date, { month: 'long', timeZone: 'UTC' })}{' '}
                                <span className="font-medium text-muted-foreground">{month.date.getUTCFullYear()}</span>
                            </Link>
                        ) : (
                            'Undated'
                        )}
                    </h2>
                    <PostList posts={month.posts} lang={lang} />
                </section>
            ))}
        </div>
    );
}
