/**
 * One post, on the reading sheet: the way back, the post as the active blog theme draws it, its contents in the margin,
 * and then what comes after the last word.
 *
 * Uses the public API, so a protected post arrives without its body until the reader unlocks it.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotFound } from '@/components/NotFoundPage';
import { ContentsLine, ReadingSheet, useHeadings } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { BLOG_DETAIL_QUERY_CONFIG } from '@/config/queryConfig';
import { api, isApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { useBlogStudio } from '@/ottabase/blog/studio';
import type { PostAuthor } from '@/types/blog';
import { MediaLightboxProvider } from '@ottabase/medialibrary/react';
import {
    formatDate,
    type BlogPostData,
    type ContentType,
    type HeroImage,
    type PhotoJournalItem,
    type SeoMeta,
} from '@ottabase/ottablog';
import { BlogRenderer } from '@ottabase/ottablog/renderer';
import { ShareButton } from '@ottabase/ottablog/share';
import type { OutputData } from '@ottabase/ottaeditor';
import { createModelHooks, useApiQuery } from '@ottabase/ottaorm/client';
import { Button, cn, Field, FieldDescription, FieldError, FieldLabel, PasswordInput, Skeleton } from '@ottabase/ui';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Pencil } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';
import { isMissing } from './ArchiveFrame';
import './blog.css';
import { NextPost } from './NextPost';
import { PostComments } from './PostComments'; // otta:only comments
import { PostLanguageMenu } from './PostLanguageMenu';
import { SeriesDots, SeriesStops } from './SeriesNav';
import { SheetTrail } from '@/components/SheetTrail';

interface BlogPost {
    id: string;
    /** From the unlock route only: proof of the unlock, sent with a comment on this post. */
    unlockToken?: string;
    language?: string;
    baseLanguage?: string;
    baseSlug?: string;
    translationId?: string;
    availableLanguages?: { code: string; name: string; nativeName?: string }[];
    title: string;
    slug: string;
    excerpt: string | null;
    blurbText: string | null;
    photoNote: string | null;
    photoAlbum: PhotoJournalItem[] | null;
    content: OutputData | null;
    contentType: ContentType;
    status: string;
    heroImage: HeroImage | null;
    seoMeta: SeoMeta | null;
    footnotes: OutputData | null;
    authorId: string | null;
    // Author from User relationship
    author?: PostAuthor | null;
    readingTimeMinutes: number | null;
    wordCount: number | null;
    isFeatured: boolean;
    allowComments: boolean;
    isProtected?: boolean;
    passwordHint?: string | null;
    publishedAt: string | null;
    seriesId: string | null;
    seriesOrder: number | null;
    tags?: { id: string; name: string; slug: string }[];
    categories?: { id: string; name: string; slug: string }[];
    viewCount?: number;
    originalDate?: {
        timestamp: number;
        resolution: string;
        part?: string;
        approximate?: boolean;
        earliest: number;
        latest: number;
        label: string;
    } | null;
}

interface BlogSeries {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    isComplete: boolean;
}

const blogSeriesHooks = createModelHooks<BlogSeries>({
    entityName: 'series',
});

/** The sections of an article, as the renderer marks them. */
const SECTIONS = '.blog-article__body h2.otta-heading[id], .blog-article__body h3.otta-heading[id]';
/** Fewer sections than this and the page is its own contents. */
const CONTENTS_FROM = 3;

export function BlogDetailPage() {
    const { slug } = useParams({ strict: false }) as { slug?: string };
    const requestedLanguage = (useSearch({ strict: false }) as { lang?: string }).lang || '';
    const navigate = useNavigate();
    const { user } = useSession();
    const { isReady: studioReady } = useBlogStudio();
    const [unlockedPost, setUnlockedPost] = useState<BlogPost | null>(null);
    const article = useRef<HTMLDivElement>(null);

    // useApiQuery with entity:'posts' namespaces the key as ['posts', 'by-slug', slug].
    // Any mutation on the posts entity auto-busts this cache via the global observer.
    const {
        data: post,
        isLoading: isLoadingPost,
        error: postError,
        refetch: askAgain,
    } = useApiQuery<BlogPost>({
        entity: 'posts',
        queryKey: ['by-slug', slug, requestedLanguage],
        endpoint:
            '/api/blog/posts/by-slug/' +
            encodeURIComponent(slug ?? '') +
            (requestedLanguage ? '?lang=' + encodeURIComponent(requestedLanguage) : ''),
        queryOptions: {
            enabled: !!slug,
            ...BLOG_DETAIL_QUERY_CONFIG,
            // The page says it itself
            meta: { errorPresentation: 'inline' },
        },
    });

    // Fetch series info if post is part of a series (using useDetail for primary key lookup)
    const { data: series } = blogSeriesHooks.useDetail(post?.seriesId || '', {
        enabled: !!post?.seriesId,
        ...BLOG_DETAIL_QUERY_CONFIG,
    });

    // Fetch localized series posts through the public endpoint so the
    // navigation uses the same language as the page and has self-contained links.
    const { data: seriesPostsResponse } = useApiQuery<{ data: BlogPost[] }>({
        entity: 'posts',
        queryKey: ['series-navigation', post?.seriesId, requestedLanguage],
        endpoint:
            '/api/blog/posts?seriesId=' +
            encodeURIComponent(post?.seriesId ?? '') +
            '&orderBy=seriesOrder&orderDirection=asc&perPage=50' +
            (requestedLanguage ? '&lang=' + encodeURIComponent(requestedLanguage) : ''),
        queryOptions: { enabled: !!post?.seriesId },
    });
    const seriesPosts = seriesPostsResponse?.data ?? [];

    const displayPost = unlockedPost?.slug === post?.slug || !post ? (unlockedPost ?? post) : post;
    const isLocked = !!(displayPost?.isProtected && !displayPost?.content);
    const sections = useHeadings(article, SECTIONS, displayPost?.id);
    // A journal is as wide as the sheet and a thought has no sections: neither has a margin to put them in
    const hasContents =
        sections.length >= CONTENTS_FROM && !isLocked && !['photo', 'blurb'].includes(displayPost?.contentType ?? '');

    if (isLoadingPost) return <PostSkeleton />;

    if (!displayPost && postError && !isMissing(postError)) {
        return (
            <ReadingSheet>
                <div className="blog-page">
                    <SheetTrail />
                    <ApiErrorDisplay
                        what="The post"
                        error={postError}
                        onRetry={() => void askAgain()}
                        className="mt-10"
                    />
                </div>
            </ReadingSheet>
        );
    }

    if (!displayPost) {
        return (
            <ReadingSheet>
                <SEOHead title="Post not found" noIndex />
                <div className="blog-page">
                    <SheetTrail />
                    <NotFound
                        title="No post at this address"
                        text="It may have been renamed or taken down. The rest of the blog is where it was."
                        className="py-16 md:py-24"
                    >
                        <Button asChild>
                            <Link to="/blog">See all posts</Link>
                        </Button>
                        <Button asChild variant="outline">
                            <Link to="/">Back home</Link>
                        </Button>
                    </NotFound>
                </div>
            </ReadingSheet>
        );
    }

    // Convert post to BlogPostData format
    const blogPostData: BlogPostData = {
        id: displayPost.id,
        language: displayPost.language,
        baseLanguage: displayPost.baseLanguage,
        baseSlug: displayPost.baseSlug,
        translationId: displayPost.translationId,
        availableLanguages: displayPost.availableLanguages,
        title: displayPost.title,
        slug: displayPost.slug,
        excerpt: displayPost.excerpt,
        blurbText: displayPost.blurbText,
        photoNote: displayPost.photoNote,
        photoAlbum: displayPost.photoAlbum,
        content: displayPost.content,
        contentType: displayPost.contentType,
        status: displayPost.status,
        heroImage: displayPost.heroImage,
        seoMeta: displayPost.seoMeta,
        footnotes: displayPost.footnotes,
        authorId: displayPost.authorId,
        author: displayPost.author,
        readingTimeMinutes: displayPost.readingTimeMinutes,
        wordCount: displayPost.wordCount,
        isFeatured: displayPost.isFeatured,
        publishedAt: displayPost.publishedAt,
        createdAt: null,
        seriesId: displayPost.seriesId,
        seriesOrder: displayPost.seriesOrder,
        seriesTitle: series?.title || null,
        seriesTotalParts: seriesPosts.length > 0 ? seriesPosts.length : null,
        originalDate: displayPost.originalDate,
        isProtected: displayPost.isProtected,
        passwordHint: displayPost.passwordHint,
    };

    // Generate SEO meta tags
    const isBlurb = displayPost.contentType === 'blurb';
    const isPhotoJournal = displayPost.contentType === 'photo';
    const seoTitle =
        displayPost.seoMeta?.title ||
        (isBlurb ? `Thought${displayPost.author?.name ? ` by ${displayPost.author.name}` : ''}` : displayPost.title);
    const seoDescription =
        displayPost.seoMeta?.description ||
        (isBlurb
            ? displayPost.blurbText
            : isPhotoJournal
              ? displayPost.photoNote || displayPost.excerpt
              : displayPost.excerpt) ||
        undefined;
    const seoKeywords = displayPost.seoMeta?.keywords;
    const canonicalUrl =
        displayPost.seoMeta?.canonicalUrl || (typeof window !== 'undefined' ? window.location.href : undefined);
    const ogImage = displayPost.seoMeta?.ogImage || displayPost.heroImage?.image;

    const category = displayPost.categories?.[0];

    return (
        <ReadingSheet>
            <SEOHead
                title={seoTitle}
                description={seoDescription}
                keywords={seoKeywords}
                canonicalUrl={canonicalUrl}
                ogImage={ogImage}
                ogType="article"
                twitterCard={isBlurb ? 'summary' : 'summary_large_image'}
                noIndex={displayPost.seoMeta?.noIndex}
                noFollow={displayPost.seoMeta?.noFollow}
                publishedTime={displayPost.publishedAt || undefined}
                author={displayPost.author?.name || undefined}
            />
            <div className="blog-page">
                <SheetTrail crumbs={category ? [{ label: category.name, category: category.slug }] : []}>
                    <PostLanguageMenu post={displayPost} requestedLanguage={requestedLanguage} />
                    <ShareButton
                        url={typeof window !== 'undefined' ? window.location.href : ''}
                        title={displayPost.title}
                        description={displayPost.excerpt ?? undefined}
                    />
                    {user?.id && displayPost.authorId && user.id === displayPost.authorId && (
                        // /studio is the editorial surface gated on posts:update — the author of this
                        // post holds it. /admin/content/blog additionally requires org:admin, which an
                        // author does not have, so it would send them to a privilege fallback instead.
                        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
                            <Link to="/studio/$postId/edit" params={{ postId: displayPost.id }}>
                                <Pencil className="draw-line" />
                                Edit
                            </Link>
                        </Button>
                    )}
                </SheetTrail>

                <div
                    className="article-page"
                    data-kind={displayPost.contentType}
                    data-contents={hasContents ? '' : undefined}
                >
                    {hasContents && (
                        <aside className="article-page__contents">
                            <ContentsLine items={sections} selector={SECTIONS} title="In this post" />
                        </aside>
                    )}
                    <div ref={article}>
                        {isLocked ? (
                            <LockedPost
                                post={displayPost}
                                requestedLanguage={requestedLanguage}
                                onUnlock={setUnlockedPost}
                            />
                        ) : (
                            <MediaLightboxProvider variant="immersive">
                                <BlogRenderer
                                    key={studioReady ? 'studio-ready' : 'studio-loading'}
                                    post={blogPostData}
                                    showHeroImage
                                    showTitle
                                    showMetadata
                                    showExcerpt
                                    showFootnotes
                                    showSeries
                                    formatDate={formatDate}
                                    onAuthorClick={(authorId) =>
                                        navigate({
                                            to: '/blog/author/$authorId',
                                            params: { authorId },
                                            search: requestedLanguage ? { lang: requestedLanguage } : undefined,
                                        })
                                    }
                                    renderSeriesNav={() => (
                                        <SeriesDots
                                            parts={seriesPosts}
                                            currentId={displayPost.id}
                                            lang={requestedLanguage}
                                        />
                                    )}
                                />
                            </MediaLightboxProvider>
                        )}

                        <div className="article-after">
                            {!isLocked && <Colophon post={displayPost} lang={requestedLanguage} />}
                            {series && (
                                <SeriesStops
                                    title={series.title}
                                    slug={series.slug}
                                    parts={seriesPosts}
                                    currentId={displayPost.id}
                                    lang={requestedLanguage}
                                />
                            )}
                            {/* otta:begin comments */}
                            {!isLocked && (displayPost.allowComments ?? true) && (
                                <PostComments
                                    postId={displayPost.id}
                                    unlockToken={unlockedPost?.unlockToken}
                                    authorId={displayPost.authorId}
                                    askAgain={
                                        <UnlockForm
                                            post={displayPost}
                                            requestedLanguage={requestedLanguage}
                                            onUnlock={setUnlockedPost}
                                            again
                                        />
                                    }
                                />
                            )}
                            {/* otta:end comments */}
                            {!series && <NextPost id={displayPost.id} lang={requestedLanguage || undefined} />}
                        </div>
                    </div>
                </div>
            </div>
        </ReadingSheet>
    );
}

/** The last line of a post: when it was first written, where it is filed, what it is about. In words, with links. */
function Colophon({ post, lang }: { post: BlogPost; lang: string }) {
    const search = lang ? { lang } : undefined;
    const link = 'font-medium text-foreground link-line pb-px';
    const parts: ReactNode[] = [];
    if (post.originalDate) parts.push(<>First written {post.originalDate.label}.</>);
    if (post.categories?.length) {
        parts.push(
            <>
                Filed under{' '}
                {inWords(
                    post.categories.map((item) => (
                        <Link to="/blog/category/$slug" params={{ slug: item.slug }} search={search} className={link}>
                            {item.name}
                        </Link>
                    )),
                )}
                .
            </>,
        );
    }
    if (post.tags?.length) {
        parts.push(
            <>
                Tagged{' '}
                {inWords(
                    post.tags.map((item) => (
                        <Link to="/blog/tag/$slug" params={{ slug: item.slug }} search={search} className={link}>
                            {item.name}
                        </Link>
                    )),
                )}
                .
            </>,
        );
    }
    if (parts.length === 0) return null;
    return (
        <p className="mt-14 text-[0.9375rem] leading-[1.9] text-muted-foreground">
            {parts.map((part, index) => (
                <span key={index}>{part} </span>
            ))}
        </p>
    );
}

/** "a", "a and b", "a, b and c" */
function inWords(items: ReactNode[]): ReactNode {
    return items.map((item, index) => (
        <span key={index}>
            {index > 0 && (index === items.length - 1 ? ' and ' : ', ')}
            {item}
        </span>
    ));
}

/** A protected post before it is opened: what it is, and the one thing it needs. */
function LockedPost(props: { post: BlogPost; requestedLanguage: string; onUnlock: (post: BlogPost) => void }) {
    const { post } = props;
    return (
        <div className="blog-post blog-article">
            <h1 className="blog-article__title">{post.title}</h1>
            {post.excerpt && <p className="blog-article__lead">{post.excerpt}</p>}
            <UnlockForm {...props} />
        </div>
    );
}

/**
 * The password of a protected post. `again`: the post was open and its unlock ended (two hours passed, or the author
 * changed the password), so the form stands where the comments are and says why it is back.
 */
function UnlockForm({
    post,
    requestedLanguage,
    onUnlock,
    again = false,
}: {
    post: BlogPost;
    requestedLanguage: string;
    onUnlock: (post: BlogPost) => void;
    again?: boolean;
}) {
    const { slug } = post;
    const [password, setPassword] = useState('');
    const [unlockError, setUnlockError] = useState<string | null>(null);
    const [isUnlocking, setIsUnlocking] = useState(false);
    // Off (no widget, no header) until the Worker serves a Turnstile site key.
    const unlockHuman = useTurnstile(TURNSTILE_ACTIONS.postUnlock);

    const handleUnlock = async (e: FormEvent) => {
        e.preventDefault();
        setUnlockError(null);
        if (!password.trim() || !slug) return;
        setIsUnlocking(true);
        try {
            const full = await api<BlogPost>(
                '/api/blog/posts/unlock' + (requestedLanguage ? '?lang=' + encodeURIComponent(requestedLanguage) : ''),
                {
                    method: 'POST',
                    body: { slug, password: password.trim() },
                    headers: await unlockHuman.headers(),
                },
            );
            onUnlock(full);
        } catch (err) {
            if (isApiError(err) && err.status === 401) {
                setUnlockError('That is not the password. Try again.');
            } else if (isApiError(err) && (err.status === 403 || err.status === 429 || err.status === 503)) {
                // The bot check or the rate limit said no: its message says what to do.
                setUnlockError(err.message);
            } else {
                setUnlockError('The post did not open. Try once more.');
            }
        } finally {
            setIsUnlocking(false);
        }
    };

    return (
        <form onSubmit={handleUnlock} className={cn('mt-12 border-t border-input pt-8', !again && 'article-after')}>
            <Field data-invalid={unlockError ? true : undefined}>
                <FieldLabel htmlFor="post-password">This post needs a password</FieldLabel>
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <div className="w-full min-w-0">
                        <PasswordInput
                            id="post-password"
                            placeholder="Password"
                            value={password}
                            onChange={(event) => {
                                setPassword(event.target.value);
                                setUnlockError(null);
                            }}
                            aria-invalid={unlockError ? true : undefined}
                            aria-describedby="post-password-note"
                            autoComplete="current-password"
                            disabled={isUnlocking}
                        />
                    </div>
                    <Button type="submit" disabled={!password.trim()} loading={isUnlocking} className="max-sm:w-full">
                        Open the post
                    </Button>
                </div>
                {/* One line, always there: the answer takes the hint's place and nothing moves */}
                {unlockError ? (
                    <FieldError id="post-password-note">{unlockError}</FieldError>
                ) : (
                    <FieldDescription id="post-password-note">
                        {again
                            ? 'Your unlock is over. Give the password again to go on with the comments.'
                            : post.passwordHint
                              ? `Hint: ${post.passwordHint}`
                              : 'Whoever sent you here has it.'}
                    </FieldDescription>
                )}
            </Field>
            {unlockHuman.widget && <div className="mt-4">{unlockHuman.widget}</div>}
        </form>
    );
}

function PostSkeleton() {
    return (
        <ReadingSheet>
            <div className="blog-page" aria-busy="true">
                <SheetTrail />
                <span className="sr-only">Loading post</span>
                <div className="article-page">
                    <div className="mx-auto flex max-w-[46rem] flex-col">
                        <div className="flex flex-col gap-4 sm:pl-16">
                            <Skeleton className="h-14 w-11/12" />
                            <Skeleton className="h-14 w-3/5" />
                            <Skeleton className="mt-3 h-5 w-full max-w-[34rem]" />
                            <Skeleton className="h-5 w-3/4 max-w-[26rem]" />
                            <Skeleton className="mt-4 h-8 w-64 rounded-full" />
                        </div>
                        <Skeleton className="mt-12 aspect-[16/9] rounded-xl" />
                    </div>
                </div>
            </div>
        </ReadingSheet>
    );
}

export default BlogDetailPage;
