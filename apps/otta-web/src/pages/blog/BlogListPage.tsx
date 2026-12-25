/**
 * The blog's front page: a lead story, two more worth a picture, then everything in the order it came out.
 *
 * Reads the public list, so a protected post arrives with its summary and no body.
 */
import { ReadingSheet } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { BLOG_LIST_QUERY_CONFIG, SERIES_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import { useSession } from '@/lib/auth';
import {
    CONTENT_TYPES,
    contentTypeLabel,
    formatShortDate,
    type BlogPostData,
    type ContentType,
} from '@ottabase/ottablog';
import { BlogPagination } from '@ottabase/ottablog/pagination';
import { createModelHooks, useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    GlideMarker,
    NativeSelect,
    NativeSelectOption,
    SearchField,
    Skeleton,
    useDebouncedCallback,
    useGlide,
} from '@ottabase/ui';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { Link, useSearch } from '@tanstack/react-router';
import { ChevronDown, PenLine, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import './blog.css';
import { localizedPostSearch } from './blogLinks';
import { arrangeFrontPage, matchesFilter } from './blogTimeline';
import { PostsByMonth } from './PostEntry';

interface BlogSeries {
    id: string;
    title: string;
    slug: string;
    isComplete: boolean;
}

interface BlogListResponse {
    data: BlogPostData[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

const blogSeriesHooks = createModelHooks<BlogSeries>({
    entityName: 'series',
});

const POSTS_PER_PAGE = 12;

/** What a reader calls each kind. The words an editor picks from (CONTENT_TYPES) name one post, these name many. */
const KINDS: { value: ContentType | ''; label: string }[] = [
    { value: '', label: 'Everything' },
    { value: 'blog', label: 'Articles' },
    { value: 'blurb', label: 'Thoughts' },
    { value: 'photo', label: 'Photo journals' },
    { value: 'news', label: 'News' },
    { value: 'announcement', label: 'Announcements' },
    { value: 'docs', label: 'Guides' },
];

export function BlogListPage() {
    const lang = (useSearch({ strict: false }) as { lang?: string }).lang || '';
    const { user } = useSession();
    // Editorial CTAs are for people who can actually write: /studio is gated on posts:update, and
    // every write is re-checked server-side. "Signed in" is not a content permission — showing the
    // buttons to every visitor with an account just walks them into a privilege fallback.
    const canWrite = hasGrantedPermission(user?.permissions, 'posts:update');
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [contentType, setContentType] = useState<ContentType | ''>('');
    const [seriesId, setSeriesId] = useState('');
    const [page, setPage] = useState(1);
    const list = useRef<HTMLDivElement>(null);
    const applySearch = useDebouncedCallback((term: string) => {
        setDebouncedSearch(term);
        setPage(1);
    }, 300);

    const params = new URLSearchParams({ page: String(page), perPage: String(POSTS_PER_PAGE) });
    if (contentType) params.set('contentType', contentType);
    if (seriesId) params.set('seriesId', seriesId);
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (lang) params.set('lang', lang);

    // useApiQuery with entity:'posts' namespaces the key as ['posts', 'list', { ... }].
    // The posts model hooks (create/update/delete) invalidate the ['posts', 'list'] family, so their
    // writes refresh this cache. There is no provider-level mutation observer.
    const { data, isLoading, isPlaceholderData, error, refetch } = useApiQuery<BlogListResponse>({
        entity: 'posts',
        queryKey: ['list', { page, contentType, seriesFilter: seriesId, search: debouncedSearch, language: lang }],
        endpoint: `/api/blog/posts?${params.toString()}`,
        queryOptions: { ...BLOG_LIST_QUERY_CONFIG, placeholderData: (previous) => previous },
    });
    const { data: series = [] } = blogSeriesHooks.useList(undefined, SERIES_LIST_QUERY_CONFIG);

    const filter = { contentType, seriesId, search };
    const filtered = Boolean(contentType || seriesId || search.trim());
    const typing = search.trim() !== debouncedSearch.trim();
    // Answer at once with the posts already here; the server's answer takes their place
    const loaded = data?.data ?? [];
    const posts = isPlaceholderData || typing ? loaded.filter((post) => matchesFilter(post, filter)) : loaded;
    const settled = !isLoading && !isPlaceholderData && !typing;
    const blank = settled && !filtered && posts.length === 0 && !error;
    const { lead, pair, rest } = filtered || page > 1 ? { lead: null, pair: [], rest: posts } : arrangeFrontPage(posts);

    const choose = (change: () => void) => {
        change();
        setPage(1);
    };
    const clear = () =>
        choose(() => {
            setContentType('');
            setSeriesId('');
            setSearch('');
            setDebouncedSearch('');
        });
    const turnTo = (next: number) => {
        setPage(next);
        list.current?.scrollIntoView({ block: 'start' });
    };

    return (
        <ReadingSheet>
            <SEOHead
                title="Blog"
                description="Articles, short thoughts and photo journals from the people behind this site."
                ogType="website"
                twitterCard="summary_large_image"
            />
            <div className="blog-page">
                <header className="blog-masthead">
                    <h1>Blog</h1>
                    <div className="flex flex-col items-start gap-4">
                        <p>Articles, short thoughts and photographs, the newest first.</p>
                        {canWrite && !blank && <WriteMenu />}
                    </div>
                </header>

                {/* Nothing to choose from yet: the page is only its title and the way to start */}
                {!blank && (
                    <Filters
                        contentType={contentType}
                        onContentType={(value) => choose(() => setContentType(value))}
                        series={series}
                        seriesId={seriesId}
                        onSeries={(value) => choose(() => setSeriesId(value))}
                        search={search}
                        onSearch={(value) => {
                            setSearch(value);
                            applySearch(value);
                        }}
                    />
                )}

                <div ref={list} className="scroll-mt-[calc(var(--header-h)+1rem)]" aria-busy={!settled}>
                    {isLoading ? (
                        <FrontPageSkeleton />
                    ) : error && loaded.length === 0 ? (
                        <Empty variant="plain" tone="red" className="py-24">
                            <EmptyTitle>The posts did not load</EmptyTitle>
                            <EmptyDescription>Nothing is lost. Check your connection and ask again.</EmptyDescription>
                            <EmptyContent>
                                <Button variant="outline" onClick={() => refetch()}>
                                    Try again
                                </Button>
                            </EmptyContent>
                        </Empty>
                    ) : posts.length === 0 && settled ? (
                        <NothingHere filtered={filtered} search={search.trim()} onClear={clear} canWrite={canWrite} />
                    ) : (
                        <>
                            {lead && <LeadStory post={lead} lang={lang} />}
                            {pair.length > 0 && (
                                <div className="mt-14 grid gap-x-8 gap-y-12 border-t border-input pt-8 sm:grid-cols-2 md:mt-20">
                                    {pair.map((post) => (
                                        <Feature key={post.id} post={post} lang={lang} />
                                    ))}
                                </div>
                            )}
                            {rest.length > 0 && (
                                <div
                                    className={lead ? 'mt-16 md:mt-24' : '-mt-8 [&_.blog-month:first-child]:border-t-0'}
                                >
                                    <PostsByMonth posts={rest} lang={lang} />
                                </div>
                            )}
                            {data && data.pagination.totalPages > 1 && (
                                <div className="mt-12">
                                    <BlogPagination
                                        page={page}
                                        lastPage={data.pagination.totalPages}
                                        isLoading={isPlaceholderData}
                                        onPageChange={turnTo}
                                    />
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </ReadingSheet>
    );
}

function WriteMenu() {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button>
                    <PenLine />
                    Write
                    <ChevronDown />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
                {Object.entries(CONTENT_TYPES).map(([value, { label, description }]) => (
                    <DropdownMenuItem key={value} asChild>
                        <Link to="/studio/new" search={{ contentType: value }} className="!grid gap-0.5 !py-2">
                            <span className="font-medium">{label}</span>
                            <span className="text-xs text-muted-foreground">{description}</span>
                        </Link>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function Filters({
    contentType,
    onContentType,
    series,
    seriesId,
    onSeries,
    search,
    onSearch,
}: {
    contentType: ContentType | '';
    onContentType: (value: ContentType | '') => void;
    series: BlogSeries[];
    seriesId: string;
    onSeries: (value: string) => void;
    search: string;
    onSearch: (value: string) => void;
}) {
    const glide = useGlide<HTMLDivElement>({ hover: false });
    return (
        <div className="mb-8 flex flex-col gap-3 border-b border-input lg:flex-row lg:items-end lg:justify-between lg:gap-8">
            <div className="order-2 -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:order-1">
                <div
                    ref={glide}
                    role="group"
                    aria-label="Kind of post"
                    className="relative isolate -mb-px flex w-max gap-6"
                >
                    <GlideMarker variant="line" />
                    {KINDS.map((kind) => (
                        <button
                            key={kind.value}
                            type="button"
                            data-glide-item=""
                            data-glide-active={kind.value === contentType}
                            aria-pressed={kind.value === contentType}
                            onClick={() => onContentType(kind.value)}
                            className="h-11 rounded-md text-sm font-medium text-muted-foreground transition-colors duration-fast ease-theme hover:text-foreground aria-pressed:text-foreground"
                        >
                            {kind.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="order-1 flex flex-wrap gap-2 lg:order-2 lg:pb-2">
                {series.length > 0 && (
                    <NativeSelect
                        value={seriesId}
                        onChange={(event) => onSeries(event.target.value)}
                        aria-label="Series"
                        className="max-w-full shrink-0"
                    >
                        <NativeSelectOption value="">Any series</NativeSelectOption>
                        {series.map((item) => (
                            <NativeSelectOption key={item.id} value={item.id}>
                                {item.title}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                )}
                <SearchField
                    label="Search the blog"
                    value={search}
                    onChange={onSearch}
                    className="min-w-36 flex-1 sm:w-auto lg:w-60 lg:flex-none"
                />
            </div>
        </div>
    );
}

/** Who and when, under a story on the front page. */
function StoryLine({ post }: { post: BlogPostData }) {
    const photos = post.contentType === 'photo' ? (post.photoAlbum?.length ?? 0) : 0;
    return (
        <div className="blog-byline blog-byline--sm">
            {post.author?.name && <span className="font-medium text-foreground">{post.author.name}</span>}
            {post.publishedAt && <time>{formatShortDate(post.publishedAt)}</time>}
            {post.isProtected ? (
                <span>Needs a password</span>
            ) : photos ? (
                <span>
                    {photos} {photos === 1 ? 'photograph' : 'photographs'}
                </span>
            ) : post.readingTimeMinutes ? (
                <span>{post.readingTimeMinutes} min read</span>
            ) : null}
            {post.contentType && !['blog', 'photo'].includes(post.contentType) && (
                <span>{contentTypeLabel(post.contentType)}</span>
            )}
        </div>
    );
}

const storyImage = (post: BlogPostData, sizes: string) =>
    safeImageProps(post.heroImage?.image ?? post.photoAlbum?.[0]?.image, sizes);

function LeadStory({ post, lang }: { post: BlogPostData; lang: string }) {
    const image = storyImage(post, '(min-width: 86rem) 46rem, (min-width: 64rem) 57vw, 100vw');
    return (
        <article className="blog-post">
            <Link
                to="/blog/$slug"
                params={{ slug: post.slug }}
                search={localizedPostSearch(post, lang)}
                className="blog-lead"
                data-picture={image ? '' : undefined}
            >
                {image && (
                    <div className="blog-picture">
                        <img {...image} alt="" loading="eager" decoding="async" fetchPriority="high" />
                    </div>
                )}
                <div className="flex flex-col items-start gap-5">
                    <h2>
                        <span>{post.title}</span>
                    </h2>
                    {(post.excerpt || post.photoNote) && (
                        <p className="max-w-[34rem] text-pretty text-lg leading-relaxed text-muted-foreground">
                            {post.excerpt || post.photoNote}
                        </p>
                    )}
                    <StoryLine post={post} />
                </div>
            </Link>
        </article>
    );
}

function Feature({ post, lang }: { post: BlogPostData; lang: string }) {
    const image = storyImage(post, '(min-width: 86rem) 38rem, (min-width: 40rem) 48vw, 100vw');
    return (
        <article className="blog-post">
            <Link
                to="/blog/$slug"
                params={{ slug: post.slug }}
                search={localizedPostSearch(post, lang)}
                className="blog-feature flex flex-col gap-3 rounded-2xl"
            >
                {image && (
                    <div className="blog-picture mb-2">
                        <img {...image} alt="" loading="lazy" decoding="async" />
                    </div>
                )}
                <h3>
                    <span>{post.title}</span>
                </h3>
                {(post.excerpt || post.photoNote) && (
                    <p className="line-clamp-2 max-w-[34rem] text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                        {post.excerpt || post.photoNote}
                    </p>
                )}
                <StoryLine post={post} />
            </Link>
        </article>
    );
}

function NothingHere({
    filtered,
    search,
    onClear,
    canWrite,
}: {
    filtered: boolean;
    search: string;
    onClear: () => void;
    canWrite: boolean;
}) {
    return (
        <Empty variant="plain" className="py-24">
            <EmptyIcon>{filtered ? <Search /> : <PenLine />}</EmptyIcon>
            <EmptyTitle>
                {filtered
                    ? search
                        ? `Nothing about “${search}”`
                        : 'Nothing of that kind yet'
                    : 'The first post is not written yet'}
            </EmptyTitle>
            <EmptyDescription>
                {filtered
                    ? 'Try another word, or go back to everything.'
                    : canWrite
                      ? 'One sentence is enough to start. It stays a draft until you publish it.'
                      : 'Come back soon.'}
            </EmptyDescription>
            {(filtered || canWrite) && (
                <EmptyContent>
                    {filtered ? (
                        <Button variant="outline" onClick={onClear}>
                            Show everything
                        </Button>
                    ) : (
                        <WriteMenu />
                    )}
                </EmptyContent>
            )}
        </Empty>
    );
}

/** The shape of the page to come, so nothing jumps when it does. */
function FrontPageSkeleton() {
    return (
        <div>
            <span className="sr-only">Loading posts</span>
            <div className="grid items-center gap-8 lg:grid-cols-[7fr_5fr] lg:gap-12">
                <Skeleton className="aspect-[3/2] rounded-2xl" />
                <div className="flex flex-col gap-4">
                    <Skeleton className="h-11 w-11/12" />
                    <Skeleton className="h-11 w-2/3" />
                    <Skeleton className="mt-2 h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                </div>
            </div>
            <div className="mt-20 grid gap-8 border-t border-input pt-8 sm:grid-cols-2">
                <Skeleton className="aspect-[3/2] rounded-2xl" />
                <Skeleton className="aspect-[3/2] rounded-2xl" />
            </div>
        </div>
    );
}

export default BlogListPage;
