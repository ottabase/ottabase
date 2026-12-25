/** What's new: the newest release across the page, then the ones before it, month by month. */
import { ReadingSheet } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { useSession } from '@/lib/auth';
import { formatDate } from '@ottabase/ottablog';
import { BlogPagination } from '@ottabase/ottablog/pagination';
import {
    Button,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Skeleton,
    TableOfContents,
} from '@ottabase/ui';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { Link } from '@tanstack/react-router';
import { PenLine, Rocket } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import '../blog/blog.css';
import { monthsOf } from '../blog/blogTimeline';
import './changelog.css';
import { entryDate, useChangelog, type ChangelogEntry } from './changelogEntries';

export function ChangelogListPage() {
    const { user } = useSession();
    // The same rule as the blog's Write button: the editor needs posts:update, being signed in is not enough
    const canWrite = hasGrantedPermission(user?.permissions, 'posts:update');
    const [page, setPage] = useState(1);
    const list = useRef<HTMLDivElement>(null);
    const { data, isLoading, isPlaceholderData, error, refetch } = useChangelog(page);

    const entries = useMemo(() => data?.data ?? [], [data]);
    // The newest release leads the first page; the pages after it are only the list
    const lead = page === 1 ? entries[0] : undefined;
    const months = useMemo(() => monthsOf(lead ? entries.slice(1) : entries), [entries, lead]);
    const lastPage = data?.pagination.totalPages ?? 1;
    const write = (
        <Button asChild>
            <Link to="/admin/content/blog/new" search={{ contentType: 'changelog' }}>
                <PenLine />
                Write an entry
            </Link>
        </Button>
    );
    return (
        <ReadingSheet>
            <SEOHead
                title="What’s new"
                description="Every release, the newest first."
                ogType="website"
                twitterCard="summary_large_image"
            />
            <div className="blog-page">
                <header className="blog-masthead" data-long="">
                    <h1>What’s new</h1>
                    <div className="flex flex-col items-start gap-4">
                        <p>Every release, the newest first.</p>
                        {canWrite && entries.length > 0 && write}
                    </div>
                </header>

                <div ref={list} className="scroll-mt-[calc(var(--header-h)+1rem)]" aria-busy={isLoading}>
                    {isLoading ? (
                        <ReleasesSkeleton />
                    ) : error && entries.length === 0 ? (
                        <Empty variant="plain" tone="red" className="border-t border-input py-24">
                            <EmptyTitle>The releases did not load</EmptyTitle>
                            <EmptyDescription>Check your connection and ask again.</EmptyDescription>
                            <EmptyContent>
                                <Button variant="outline" onClick={() => refetch()}>
                                    Try again
                                </Button>
                            </EmptyContent>
                        </Empty>
                    ) : entries.length === 0 ? (
                        <Empty variant="plain" className="border-t border-input py-24">
                            <EmptyIcon>
                                <Rocket />
                            </EmptyIcon>
                            <EmptyTitle>The first release is on its way</EmptyTitle>
                            <EmptyDescription>
                                {canWrite
                                    ? 'Say what changed and who it helps. Two sentences are enough.'
                                    : 'It will be the first thing on this page.'}
                            </EmptyDescription>
                            {canWrite && <EmptyContent>{write}</EmptyContent>}
                        </Empty>
                    ) : (
                        <>
                            {lead && <LeadRelease entry={lead} />}
                            {months.length > 0 && (
                                <div className="releases" data-months={months.length > 1 ? '' : undefined}>
                                    {months.length > 1 && (
                                        <TableOfContents
                                            unstyled
                                            aria-label="Months"
                                            className="releases__index"
                                            selector=".releases__month > h2"
                                            rescanKey={months}
                                            offset={140}
                                            items={months.map((month) => ({
                                                id: `m-${month.key}`,
                                                label: (
                                                    <>
                                                        <span>{monthName(month.date)}</span>
                                                        <span className="tabular-nums">{month.posts.length}</span>
                                                    </>
                                                ),
                                            }))}
                                        />
                                    )}
                                    <div className="releases__months">
                                        {months.map((month) => (
                                            <section key={month.key} className="releases__month">
                                                <h2 id={`m-${month.key}`}>{monthName(month.date)}</h2>
                                                <ol>
                                                    {month.posts.map((entry) => (
                                                        <Release key={entry.id} entry={entry} />
                                                    ))}
                                                </ol>
                                            </section>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {lastPage > 1 ? (
                                <div className="[&>nav]:border-0">
                                    <BlogPagination
                                        page={page}
                                        lastPage={lastPage}
                                        isLoading={isPlaceholderData}
                                        onPageChange={(next) => {
                                            setPage(next);
                                            list.current?.scrollIntoView({ block: 'start' });
                                        }}
                                    />
                                </div>
                            ) : (
                                <p className="releases__end">
                                    {entries.length === 1
                                        ? 'And that is where it starts.'
                                        : 'That is where it started.'}
                                </p>
                            )}
                        </>
                    )}
                </div>
            </div>
        </ReadingSheet>
    );
}

const monthName = (date: Date | null) =>
    date ? formatDate(date, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Undated';

/** When it came out, who wrote it and what it is about, in one quiet line. */
function About({ entry, whole = false }: { entry: ChangelogEntry; whole?: boolean }) {
    const date = entryDate(entry.publishedAt);
    const tags = (entry.tags ?? []).map((tag) => tag.name).join(', ');
    return (
        <p className="release__about">
            {date && (
                <time dateTime={date.iso} aria-label={date.label}>
                    {whole ? date.label : date.short}
                </time>
            )}
            {tags && <span>{tags}</span>}
        </p>
    );
}

/** The newest one: its picture as wide as the page, its title under it, and all of it is the link. */
function LeadRelease({ entry }: { entry: ChangelogEntry }) {
    const image = safeImageProps(entry.heroImage?.image, '(min-width: 82rem) 77rem, 100vw');
    return (
        <article>
            <Link
                to="/changelog/$slug"
                params={{ slug: entry.slug }}
                className="release release--lead"
                data-picture={image ? '' : undefined}
            >
                {image && (
                    <div className="release__picture">
                        <img {...image} alt="" decoding="async" fetchPriority="high" />
                    </div>
                )}
                <div className="release__words">
                    <h2 className="release__title">
                        <span>{entry.title}</span>
                    </h2>
                    <div>
                        {entry.excerpt && <p className="release__lead">{entry.excerpt}</p>}
                        <About entry={entry} whole />
                    </div>
                </div>
            </Link>
        </article>
    );
}

function Release({ entry }: { entry: ChangelogEntry }) {
    const image = safeImageProps(
        entry.heroImage?.image,
        entry.isFeatured ? '(min-width: 64rem) 30rem, 92vw' : '(min-width: 64rem) 17rem, 92vw',
    );
    return (
        <li>
            <Link
                to="/changelog/$slug"
                params={{ slug: entry.slug }}
                className="release"
                data-picture={image ? '' : undefined}
                data-featured={entry.isFeatured ? '' : undefined}
            >
                <div>
                    <h3 className="release__title">
                        <span>{entry.title}</span>
                    </h3>
                    {entry.excerpt && <p className="release__lead">{entry.excerpt}</p>}
                    <About entry={entry} />
                </div>
                {image && (
                    <div className="release__picture">
                        <img {...image} alt="" loading="lazy" decoding="async" />
                    </div>
                )}
            </Link>
        </li>
    );
}

function ReleasesSkeleton() {
    return (
        <div className="flex flex-col gap-8">
            <span className="sr-only">Loading releases</span>
            <Skeleton className="aspect-[2/1] w-full rounded-2xl md:aspect-[5/2]" />
            <div className="grid gap-6 md:grid-cols-2">
                <Skeleton className="h-12 w-4/5" />
                <div className="flex flex-col gap-3">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-1/2" />
                </div>
            </div>
        </div>
    );
}

export default ChangelogListPage;
