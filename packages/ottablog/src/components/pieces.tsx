import { safeImageProps, sanitizeUrl } from '@ottabase/utils/sanitize';
import type { ReactNode } from 'react';
import { contentTypeLabel, formatDate as defaultFormatDate } from '../types';
import type { BlogPostData, BlogRendererProps } from './blog-renderer-types';

/*
 * What the built-in themes share: a date that cannot crash a page, the byline, and a post's row in a list.
 * Internal to the package; a theme of your own is free to draw all of these its own way.
 */

type When = Date | string | number;

/** A date as the machine and the reader want it, or null when the stored value is no date at all. */
export function readableDate(
    value: When | null | undefined,
    format: (value: When) => string = defaultFormatDate,
): { iso: string; label: string } | null {
    if (value === null || value === undefined || value === '') return null;
    try {
        return { iso: new Date(value).toISOString(), label: format(value) };
    } catch {
        return null;
    }
}

export interface BylineProps {
    post: BlogPostData;
    props: Pick<BlogRendererProps, 'formatDate' | 'onAuthorClick'>;
    /** Smaller and without the portrait: for a list */
    compact?: boolean;
    /** Something between the date and the end: what kind of post, how many photographs */
    children?: ReactNode;
}

/** Who wrote it, when, and how long it takes. Draws only the parts the post has. */
export function Byline({ post, props, compact = false, children }: BylineProps) {
    const date = readableDate(post.publishedAt, props.formatDate);
    const name = post.author?.name;
    const short = post.contentType === 'photo' || post.contentType === 'blurb';
    const kind = post.contentType && post.contentType !== 'blog' && !short ? post.contentType : null;
    if (!name && !date && !kind && !post.readingTimeMinutes && !children) return null;
    return (
        <div className={`blog-byline${compact ? ' blog-byline--sm' : ''}`}>
            {name && (
                <span className="blog-byline__who">
                    {post.author?.image ? (
                        <img src={sanitizeUrl(post.author.image)} alt="" className="blog-byline__face" />
                    ) : (
                        <span className="blog-byline__face" aria-hidden="true" data-initial={name.trim().charAt(0)} />
                    )}
                    {props.onAuthorClick && post.authorId ? (
                        <button type="button" onClick={() => props.onAuthorClick!(post.authorId!)}>
                            {name}
                        </button>
                    ) : (
                        name
                    )}
                </span>
            )}
            {date && <time dateTime={date.iso}>{date.label}</time>}
            {post.readingTimeMinutes && !short ? <span>{post.readingTimeMinutes} min read</span> : null}
            {kind && <span>{contentTypeLabel(kind)}</span>}
            {children}
        </div>
    );
}

/** The mark of a post that asks for a password. */
export function LockMark() {
    return (
        <svg
            className="blog-entry__lock"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            role="img"
            aria-label="Needs a password"
        >
            <rect x="4" y="11" width="16" height="10" rx="2.5" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
    );
}

/** An article's row in a list: title, two lines of summary, byline, and its picture at the end. */
export function EntryRow({
    post,
    props,
    minimal = false,
}: {
    post: BlogPostData;
    props: BlogRendererProps;
    minimal?: boolean;
}) {
    const thumb = props.showHeroImage ? safeImageProps(post.heroImage?.image, '(min-width: 50rem) 11rem, 22vw') : null;
    return (
        <article className={`blog-post blog-entry${minimal ? ' blog-entry--minimal' : ''}`}>
            {props.showSeries && post.seriesOrder != null && (
                <span className="blog-entry__order">{post.seriesOrder}</span>
            )}
            <div>
                <h2 className="blog-entry__title">
                    <span>{post.title}</span>
                    {post.isProtected && <LockMark />}
                </h2>
                {props.showExcerpt && post.excerpt && <p className="blog-entry__lead">{post.excerpt}</p>}
                {props.showMetadata && <Byline post={post} props={props} compact />}
            </div>
            {thumb && (
                <div className="blog-entry__image">
                    <img {...thumb} alt="" loading="lazy" decoding="async" />
                </div>
            )}
        </article>
    );
}
