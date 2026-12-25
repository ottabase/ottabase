import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotFound } from '@/components/NotFoundPage';
import { ReadingSheet } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { isApiError } from '@/lib/api';
import { getActiveTheme } from '@ottabase/ottablog';
import { Button, cn, Empty, EmptyContent, EmptyIcon, EmptyTitle, Skeleton } from '@ottabase/ui';
import { Link, useSearch } from '@tanstack/react-router';
import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import './blog.css';
import { SheetTrail } from '@/components/SheetTrail';

/** The language a visitor asked the blog for, kept on every link so an archive never drops it. */
export function useBlogLanguage(): string {
    return (useSearch({ strict: false }) as { lang?: string }).lang || '';
}

interface Failure {
    error: unknown;
    onRetry: () => void;
}

/**
 * The first request that did not get an answer. A 404 is an answer (there is no such tag), so it is not one of them: the
 * page may only say "there is none" when the server said so.
 */
export function failure(...asked: [error: unknown, retry: () => unknown][]): Failure | undefined {
    const [error, retry] = asked.find(([error]) => error && !isMissing(error)) ?? [];
    return error && retry ? { error, onRetry: () => void retry() } : undefined;
}

/** Whether the server answered that there is nothing at this address. */
export const isMissing = (error: unknown): boolean => isApiError(error) && error.status === 404;

export interface ArchiveFrameProps {
    /** What this archive collects by, for the trail: "Category", "Tag", "Series" */
    kind: string;
    /** Null while it loads, undefined when there is no such thing */
    title: string | null | undefined;
    seo: { title: string; description: string };
    description?: string | null;
    /** How much there is, in words */
    count?: string;
    /** Beside the title: an author's portrait */
    mark?: ReactNode;
    /** Under the title: the months of a year */
    nav?: ReactNode;
    /** The place is known and its posts are on the way */
    loading?: boolean;
    /** A request behind the page that failed: said in place of the posts */
    failed?: Failure;
    /** What to say when the address leads nowhere */
    missing: { title: string; text: string };
    /** What to say when it is a real place with no posts in it */
    empty: string;
    children?: ReactNode;
}

/** The one frame of every archive: what these posts share, how many there are, and the posts. */
export function ArchiveFrame({
    kind,
    title,
    seo,
    description,
    count,
    mark,
    nav,
    loading = title === null,
    failed,
    missing,
    empty,
    children,
}: ArchiveFrameProps) {
    const lang = useBlogLanguage();
    const classes = getActiveTheme()?.config?.classes;
    const back = (
        <Link to="/blog" search={lang ? { lang } : undefined}>
            See all posts
        </Link>
    );

    return (
        <ReadingSheet>
            <div className={cn('blog-page', classes?.archiveContainer)}>
                <SheetTrail crumbs={[{ label: kind }]} />
                {failed ? (
                    <ApiErrorDisplay
                        what="These posts"
                        error={failed.error}
                        onRetry={failed.onRetry}
                        className="mt-10"
                    />
                ) : title === undefined ? (
                    <>
                        <SEOHead title={missing.title} noIndex />
                        <NotFound title={missing.title} text={missing.text} className="py-16 md:py-24">
                            <Button asChild>{back}</Button>
                            <Button asChild variant="outline">
                                <Link to="/">Back home</Link>
                            </Button>
                        </NotFound>
                    </>
                ) : (
                    <>
                        <header className="flex flex-wrap items-end gap-x-6 gap-y-4 pb-10 pt-8 md:pt-14">
                            {mark}
                            <div className="flex min-w-0 flex-1 flex-col gap-4">
                                {title === null ? (
                                    <>
                                        <span className="sr-only">Loading</span>
                                        <Skeleton className="h-14 w-72 max-w-full" />
                                    </>
                                ) : (
                                    <>
                                        <SEOHead {...seo} />
                                        <h1
                                            className={cn(
                                                'text-balance font-heading text-[clamp(2.5rem,7cqi,5rem)] font-semibold leading-[0.98] tracking-[-0.055em] [overflow-wrap:anywhere]',
                                                classes?.archiveTitle,
                                            )}
                                        >
                                            {title}
                                        </h1>
                                    </>
                                )}
                                {description && (
                                    <p className="max-w-[38rem] text-pretty text-lg leading-relaxed text-muted-foreground">
                                        {description}
                                    </p>
                                )}
                            </div>
                            {count && (
                                <p className="pb-1 text-sm font-medium tabular-nums text-muted-foreground">{count}</p>
                            )}
                        </header>
                        {nav}
                        {children ??
                            (loading ? (
                                <ArchiveSkeleton />
                            ) : (
                                <Empty variant="plain" className="border-t border-input py-24">
                                    <EmptyIcon>
                                        <BookOpen />
                                    </EmptyIcon>
                                    <EmptyTitle>{empty}</EmptyTitle>
                                    <EmptyContent>
                                        <Button asChild variant="outline">
                                            {back}
                                        </Button>
                                    </EmptyContent>
                                </Empty>
                            ))}
                    </>
                )}
            </div>
        </ReadingSheet>
    );
}

function ArchiveSkeleton() {
    return (
        <div className="border-t border-input" aria-hidden="true">
            {[0, 1, 2].map((row) => (
                <div key={row} className="flex gap-8 border-b py-7 last:border-b-0">
                    <div className="flex flex-1 flex-col gap-3">
                        <Skeleton className="h-6 w-2/3" />
                        <Skeleton className="h-4 w-full max-w-[36rem]" />
                        <Skeleton className="h-4 w-40" />
                    </div>
                    <Skeleton className="aspect-[3/2] w-24 rounded-lg sm:w-44" />
                </div>
            ))}
        </div>
    );
}
