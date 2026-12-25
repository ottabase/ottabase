/** One release note: drawn like any other article, with the releases either side of it at the end. */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotFound } from '@/components/NotFoundPage';
import { ContentsLine, ReadingSheet, useHeadings } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { BLOG_DETAIL_QUERY_CONFIG } from '@/config/queryConfig';
import { useSession } from '@/lib/auth';
import { MediaLightboxProvider } from '@ottabase/medialibrary/react';
import { formatDate } from '@ottabase/ottablog';
import { BlogRenderer } from '@ottabase/ottablog/renderer';
import { ShareButton } from '@ottabase/ottablog/share';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Button, Skeleton } from '@ottabase/ui';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Pencil } from 'lucide-react';
import { useRef } from 'react';
import { isMissing } from '../blog/ArchiveFrame';
import '../blog/blog.css';
import { SheetTrail } from '@/components/SheetTrail';
import { useChangelog, type ChangelogEntry } from './changelogEntries';

const SECTIONS = '.blog-article__body h2.otta-heading[id], .blog-article__body h3.otta-heading[id]';

export function ChangelogDetailPage() {
    const { slug } = useParams({ from: '/changelog/$slug' });
    const { user } = useSession();
    const article = useRef<HTMLDivElement>(null);

    // Use the blog API with contentType filter for changelogs
    const {
        data: entry,
        isLoading,
        error,
        refetch,
    } = useApiQuery<ChangelogEntry>({
        entity: 'posts',
        queryKey: ['changelog-by-slug', slug],
        endpoint: `/api/blog/posts/by-slug/${encodeURIComponent(slug)}?contentType=changelog`,
        queryOptions: {
            enabled: !!slug,
            throwOnError: false,
            ...BLOG_DETAIL_QUERY_CONFIG,
            // The page says it itself
            meta: { errorPresentation: 'inline' },
        },
    });
    // The list page's own request, so coming from there costs nothing. An entry past its first page has no neighbours
    // here, and the way back stands alone.
    const { data: list } = useChangelog();
    const entries = list?.data ?? [];
    const at = entries.findIndex((item) => item.slug === slug);
    const sections = useHeadings(article, SECTIONS, entry?.id);
    const hasContents = sections.length >= 3;

    if (isLoading) {
        return (
            <ReadingSheet>
                <div className="blog-page" aria-busy="true">
                    <SheetTrail root="changelog" />
                    <span className="sr-only">Loading release</span>
                    <div className="article-page">
                        <div className="article-after flex flex-col gap-4">
                            <Skeleton className="h-14 w-11/12" />
                            <Skeleton className="h-14 w-1/2" />
                            <Skeleton className="mt-3 h-5 w-full" />
                            <Skeleton className="h-5 w-3/4" />
                        </div>
                    </div>
                </div>
            </ReadingSheet>
        );
    }

    if (!entry && error && !isMissing(error)) {
        return (
            <ReadingSheet>
                <div className="blog-page">
                    <SheetTrail root="changelog" />
                    <ApiErrorDisplay
                        what="The release"
                        error={error}
                        onRetry={() => void refetch()}
                        className="mt-10"
                    />
                </div>
            </ReadingSheet>
        );
    }

    if (!entry) {
        return (
            <ReadingSheet>
                <SEOHead title="Release not found" noIndex />
                <div className="blog-page">
                    <SheetTrail root="changelog" />
                    <NotFound
                        title="No release at this address"
                        text="It may not be published yet, or its address changed."
                        className="py-16 md:py-24"
                    >
                        <Button asChild>
                            <Link to="/changelog">See every release</Link>
                        </Button>
                        <Button asChild variant="outline">
                            <Link to="/">Back home</Link>
                        </Button>
                    </NotFound>
                </div>
            </ReadingSheet>
        );
    }

    return (
        <ReadingSheet>
            <SEOHead
                title={entry.title}
                description={entry.excerpt ?? undefined}
                ogType="article"
                twitterCard="summary_large_image"
                ogImage={entry.heroImage?.image}
                publishedTime={entry.publishedAt ? new Date(entry.publishedAt).toISOString() : undefined}
                author={entry.author?.name ?? undefined}
            />
            <div className="blog-page">
                <SheetTrail root="changelog">
                    <ShareButton
                        url={typeof window !== 'undefined' ? window.location.href : ''}
                        title={entry.title}
                        description={entry.excerpt ?? undefined}
                    />
                    {user?.id && entry.authorId && user.id === entry.authorId && (
                        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
                            <Link to="/admin/content/blog/$postId/edit" params={{ postId: entry.id }}>
                                <Pencil className="draw-line" />
                                Edit
                            </Link>
                        </Button>
                    )}
                </SheetTrail>

                <div className="article-page" data-contents={hasContents ? '' : undefined}>
                    {hasContents && (
                        <aside className="article-page__contents">
                            <ContentsLine items={sections} selector={SECTIONS} title="In this release" />
                        </aside>
                    )}
                    <div ref={article}>
                        <MediaLightboxProvider variant="immersive">
                            {/* No hooks: what a plugin adds to blog posts does not belong in a release note */}
                            <BlogRenderer
                                post={{ ...entry, contentType: 'blog' }}
                                showExcerpt
                                showSeries={false}
                                formatDate={formatDate}
                                disableHooks
                            />
                        </MediaLightboxProvider>
                        <div className="article-after">
                            <Neighbours newer={entries[at - 1]} older={at < 0 ? undefined : entries[at + 1]} />
                        </div>
                    </div>
                </div>
            </div>
        </ReadingSheet>
    );
}

function Neighbours({ newer, older }: { newer?: ChangelogEntry; older?: ChangelogEntry }) {
    const title = 'font-heading text-lg font-semibold leading-snug tracking-[-0.035em] text-balance';
    const label = 'flex items-center gap-1.5 text-sm text-muted-foreground';
    if (!newer && !older) {
        return (
            <p className="mt-16 border-t border-input pt-6">
                <Link to="/changelog" className="link-line font-medium">
                    See every release
                </Link>
            </p>
        );
    }
    return (
        <nav
            aria-label="Other releases"
            className="mt-16 grid gap-3 border-t border-input pt-6 sm:grid-cols-2 sm:gap-8"
        >
            {newer ? (
                <Link
                    to="/changelog/$slug"
                    params={{ slug: newer.slug }}
                    className="group flex flex-col gap-1 rounded-lg py-2"
                >
                    <span className={label}>
                        <ArrowLeft className="size-4 transition duration-normal ease-theme group-hover:-translate-x-1" />
                        Newer
                    </span>
                    <span className={title}>{newer.title}</span>
                </Link>
            ) : (
                <span className="max-sm:hidden" />
            )}
            {older && (
                <Link
                    to="/changelog/$slug"
                    params={{ slug: older.slug }}
                    className="group flex flex-col gap-1 rounded-lg py-2 sm:items-end sm:text-right"
                >
                    <span className={label}>
                        Older
                        <ArrowRight className="size-4 transition duration-normal ease-theme group-hover:translate-x-1" />
                    </span>
                    <span className={title}>{older.title}</span>
                </Link>
            )}
        </nav>
    );
}

export default ChangelogDetailPage;
