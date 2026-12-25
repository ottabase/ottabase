/** The posts of a year or of one month, with the other months a press away. */
import { BLOG_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import { formatDate, type BlogPostData } from '@ottabase/ottablog';
import { BlogPagination } from '@ottabase/ottablog/pagination';
import { useApiQuery } from '@ottabase/ottaorm/client';
import { Button, GlideMarker, useGlide } from '@ottabase/ui';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ArchiveFrame, failure, useBlogLanguage } from './ArchiveFrame';
import { parseArchiveParams } from './archiveDate';
import { PostList, PostsByMonth } from './PostEntry';

const POSTS_PER_PAGE = 20;

interface BlogPostsResponse {
    data: BlogPostData[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

const monthName = (month: number, style: 'long' | 'short') =>
    formatDate(new Date(Date.UTC(2024, month - 1, 1)), { month: style, timeZone: 'UTC' });

export function BlogDateArchivePage() {
    const params = useParams({ strict: false }) as { year?: string; month?: string };
    const { year, month, invalidMonth } = parseArchiveParams(params);
    const lang = useBlogLanguage();
    const [page, setPage] = useState(1);
    // Reset to page 1 when navigating between archive routes
    useEffect(() => setPage(1), [year, month]);
    const valid = !!year && !invalidMonth;

    const {
        data: response,
        isLoading,
        error,
        refetch,
    } = useApiQuery<BlogPostsResponse>({
        entity: 'posts',
        queryKey: ['date-archive', year, month, page, lang],
        endpoint: valid
            ? `/api/blog/posts?year=${year}${month ? `&month=${month}` : ''}&page=${page}&perPage=${POSTS_PER_PAGE}` +
              (lang ? '&lang=' + encodeURIComponent(lang) : '')
            : '',
        queryOptions: { enabled: valid, ...BLOG_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });

    const posts = response?.data ?? [];
    const total = response?.pagination.total ?? posts.length;
    const pages = response?.pagination.totalPages ?? 1;
    const title = month ? `${monthName(month, 'long')} ${year}` : String(year);
    return (
        <ArchiveFrame
            kind="Archive"
            title={valid ? title : undefined}
            seo={{ title: `Posts from ${title}`, description: `Everything published here in ${title}` }}
            count={isLoading || error ? undefined : `${total} ${total === 1 ? 'post' : 'posts'}`}
            nav={valid ? <MonthStrip year={year} month={month} lang={lang} /> : undefined}
            loading={isLoading}
            failed={failure([error, refetch])}
            missing={{
                title: 'That is not a date we know',
                text: invalidMonth
                    ? 'Months run from 1 to 12, as in /blog/archive/2026/8.'
                    : 'Try a year, as in /blog/archive/2026.',
            }}
            empty={`Nothing came out in ${title}`}
        >
            {posts.length > 0 ? (
                <>
                    {month ? (
                        <div className="border-t border-input">
                            <PostList posts={posts} lang={lang} />
                        </div>
                    ) : (
                        <PostsByMonth posts={posts} lang={lang} />
                    )}
                    {pages > 1 && (
                        <div className="mt-10">
                            <BlogPagination page={page} lastPage={pages} onPageChange={setPage} />
                        </div>
                    )}
                </>
            ) : null}
        </ArchiveFrame>
    );
}

/** Twelve months on one row, the year either side of them. Months still to come are not links. */
function MonthStrip({ year, month, lang }: { year: number; month: number | null; lang: string }) {
    const glide = useGlide<HTMLElement>();
    const now = new Date();
    const ahead = (m: number) => year > now.getFullYear() || (year === now.getFullYear() && m > now.getMonth() + 1);
    const search = lang ? { lang } : undefined;
    const item = 'flex h-9 min-w-11 shrink-0 items-center justify-center rounded-md px-2.5 text-sm font-medium';
    const link = `${item} text-muted-foreground transition-colors duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground`;
    return (
        <div className="flex items-center gap-1 border-t border-input py-1.5">
            <YearStep year={year - 1} disabled={year <= 1970} lang={lang} />
            <nav
                ref={glide}
                aria-label="Months"
                className="relative isolate flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] lg:justify-between"
            >
                <GlideMarker variant="pill" />
                <Link
                    to="/blog/archive/$year"
                    params={{ year: String(year) }}
                    search={search}
                    activeOptions={{ exact: true }}
                    data-glide-item=""
                    className={link}
                >
                    All of {year}
                </Link>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) =>
                    ahead(m) ? (
                        <span key={m} className={`${item} text-faint-foreground`}>
                            {monthName(m, 'short')}
                        </span>
                    ) : (
                        <Link
                            key={m}
                            to="/blog/archive/$year/$month"
                            params={{ year: String(year), month: String(m) }}
                            search={search}
                            activeOptions={{ exact: true }}
                            data-glide-item=""
                            aria-label={`${monthName(m, 'long')} ${year}`}
                            className={link}
                        >
                            {monthName(m, 'short')}
                        </Link>
                    ),
                )}
            </nav>
            <YearStep year={year + 1} next disabled={year >= now.getFullYear()} lang={lang} />
        </div>
    );
}

function YearStep({ year, next, disabled, lang }: { year: number; next?: boolean; disabled: boolean; lang: string }) {
    const Icon = next ? ArrowRight : ArrowLeft;
    if (disabled) {
        return (
            <Button variant="ghost" size="icon" disabled aria-label={next ? 'Next year' : 'Previous year'}>
                <Icon />
            </Button>
        );
    }
    return (
        <Button asChild variant="ghost" size="icon" className="text-muted-foreground">
            <Link
                to="/blog/archive/$year"
                params={{ year: String(year) }}
                search={lang ? { lang } : undefined}
                aria-label={String(year)}
                title={String(year)}
            >
                <Icon className="draw-line" />
            </Link>
        </Button>
    );
}

export default BlogDateArchivePage;
