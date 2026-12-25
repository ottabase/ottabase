/**
 * The writing desk. What someone comes here to do is first: say something now, or go back to what is unfinished. Every
 * post, of every kind, is listed under it.
 */
import { SAID_HERE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import { ADMIN_LIST_QUERY_CONFIG } from '@/config/queryConfig';
import type { PaginatedResponse } from '@/lib/api-types';
import {
    CONTENT_TYPES,
    type ContentType,
    contentTypeLabel,
    type HeroImage,
    type PhotoJournalItem,
    POST_STATUSES,
    type PostStatus,
} from '@ottabase/ottablog';
import { createModelHooks, useApiQuery } from '@ottabase/ottaorm/client';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    Button,
    cn,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    NativeSelect,
    NativeSelectOption,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    ToggleGroup,
    ToggleGroupItem,
    useDebouncedCallback,
    SearchField,
    SkeletonRows,
    Pager,
} from '@ottabase/ui';
import { fileUrl } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowDown, ChevronDown, Ellipsis, ExternalLink, PenLine, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BlogHeader } from './BlogAdminNav';
import { BlogImportExport } from './BlogImportExport';
import { getPublicContentPath, useBlogSurface } from './blogAdminPaths';
import { useCanPublishBlogPosts } from './blogVocabulary';
import { postKindIcon, PostStatusChip } from './postKind';
import { ThoughtBox } from './ThoughtBox';

/** Debounce delay for search input (ms) */
const SEARCH_DEBOUNCE_MS = 300;

interface BlogPost {
    id: string;
    title: string;
    slug: string;
    excerpt: string | null;
    blurbText: string | null;
    photoNote: string | null;
    photoAlbum: PhotoJournalItem[] | null;
    heroImage?: HeroImage | null;
    contentType: ContentType;
    language?: string | null;
    status: PostStatus;
    authorId: string | null;
    author?: { id: string; name: string | null; image: string | null } | null;
    isFeatured: boolean;
    readingTimeMinutes: number | null;
    viewCount?: number | null;
    publishAt: number | null;
    publishedAt: number | null;
    createdAt: number;
    updatedAt: number;
}

const blogPostHooks = createModelHooks<BlogPost>({ entityName: 'posts' });

const POSTS_PER_PAGE = 20;
/** How many unfinished posts of each status sit beside the thought box. */
const UNFINISHED_SHOWN = 3;

type SortKey = 'updatedAt' | 'publishedAt' | 'viewCount';
type StatusFilter = PostStatus | 'all';
/** In the order a post moves through them. */
const STATUS_FILTERS: StatusFilter[] = ['all', 'draft', 'scheduled', 'published', 'archived'];

/** One page of posts. The key sits under ['posts', 'list'], the family the posts model hooks refresh, so a delete, a
 *  highlight or an editor's save brings every list here back in step with the server. */
function usePosts(params: string) {
    return useApiQuery<PaginatedResponse<BlogPost>>({
        entity: 'posts',
        queryKey: ['list', 'admin', params],
        endpoint: `/api/ottaorm/posts?${params}`,
        // Five of these fail together: the list says it, once
        queryOptions: { ...ADMIN_LIST_QUERY_CONFIG, meta: { errorPresentation: 'inline' } },
    });
}

const statusPage = (status: PostStatus, perPage: number, orderBy: string, orderDirection: 'asc' | 'desc') =>
    new URLSearchParams({
        page: '1',
        perPage: String(perPage),
        orderBy,
        orderDirection,
        where: JSON.stringify({ status }),
    }).toString();

/** What a post is called in a list. A thought has no title, so its words stand in. */
const nameOf = (post: BlogPost) =>
    (post.contentType === 'blurb' ? post.blurbText || post.excerpt || post.title : post.title) || 'Untitled';

const languageNames =
    typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(undefined, { type: 'language' }) : null;

/** The picture a post leads with, or the mark of its kind. */
function PostThumb({ post, className }: { post: BlogPost; className?: string }) {
    const image = post.contentType === 'photo' ? post.photoAlbum?.[0]?.image : post.heroImage?.image;
    const url = image ? sanitizeUrl(fileUrl(image, 'thumb')) : '#';
    const Icon = postKindIcon(post.contentType);
    return (
        <span
            aria-hidden="true"
            className={cn(
                'grid size-10 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground',
                className,
            )}
        >
            {url !== '#' ? (
                <img src={url} alt="" loading="lazy" className="size-full object-cover" />
            ) : (
                <Icon className="size-4" />
            )}
        </span>
    );
}

export function AdminBlogListPage() {
    const surface = useBlogSurface();
    const navigate = useNavigate();
    const canPublish = useCanPublishBlogPosts();
    const [searchInput, setSearchInput] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [contentTypeFilter, setContentTypeFilter] = useState<ContentType | 'all'>('all');
    const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({
        key: 'updatedAt',
        direction: 'desc',
    });
    const [currentPage, setCurrentPage] = useState(1);
    const [writing, setWriting] = useState(false);
    const [deleteDialog, setDeleteDialog] = useState<{ id: string; title: string } | null>(null);
    const [alertDialog, setAlertDialog] = useState<{ open: boolean; title: string; message: string }>({
        open: false,
        title: '',
        message: '',
    });

    // Debounce search input to reduce API calls
    const applySearch = useDebouncedCallback((term: string) => {
        setDebouncedSearch(term.trim());
        setCurrentPage(1); // Reset to page 1 when search changes
    }, SEARCH_DEBOUNCE_MS);

    const queryParams = useMemo(() => {
        const where: Record<string, unknown> = {};
        if (statusFilter !== 'all') where.status = statusFilter;
        if (contentTypeFilter !== 'all') where.contentType = contentTypeFilter;

        const params = new URLSearchParams({
            page: String(currentPage),
            perPage: String(POSTS_PER_PAGE),
            orderBy: sort.key,
            orderDirection: sort.direction,
        });
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (Object.keys(where).length > 0) params.set('where', JSON.stringify(where));
        return params.toString();
    }, [currentPage, debouncedSearch, statusFilter, contentTypeFilter, sort]);

    const { data: postsResponse, isLoading, error, refetch } = usePosts(queryParams);
    const drafts = usePosts(statusPage('draft', UNFINISHED_SHOWN, 'updatedAt', 'desc'));
    const scheduled = usePosts(statusPage('scheduled', UNFINISHED_SHOWN, 'publishAt', 'asc'));
    const published = usePosts(statusPage('published', 1, 'updatedAt', 'desc'));
    const archived = usePosts(statusPage('archived', 1, 'updatedAt', 'desc'));

    const counts: Partial<Record<StatusFilter, number>> = {
        published: published.data?.pagination?.total,
        draft: drafts.data?.pagination?.total,
        scheduled: scheduled.data?.pagination?.total,
        archived: archived.data?.pagination?.total,
    };
    if (Object.values(counts).every((count) => count !== undefined)) {
        counts.all = Object.values(counts).reduce<number>((sum, count) => sum + (count ?? 0), 0);
    }

    const posts = postsResponse?.data ?? [];
    const pagination = postsResponse?.pagination ?? null;
    const filtered = statusFilter !== 'all' || contentTypeFilter !== 'all' || debouncedSearch !== '';
    const unfinished = [...(drafts.data?.data ?? []), ...(scheduled.data?.data ?? [])];
    const languages = new Set(posts.map((post) => post.language).filter(Boolean));

    const queryClient = useQueryClient();
    // The highlight button stays disabled until the list has been read again, so a second press
    // acts on the stored value. The hook has already started that read; this only waits for it.
    const updatePost = blogPostHooks.useUpdate({
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: ['posts', 'list', 'admin'] }, { cancelRefetch: false }),
    });
    const deletePost = blogPostHooks.useDelete(SAID_HERE);

    useEffect(() => {
        if (!pagination) return;
        const totalPages = Math.max(1, pagination.totalPages);
        if (currentPage > totalPages) setCurrentPage(totalPages);
    }, [pagination, currentPage]);

    const handleToggleFeatured = (post: BlogPost) =>
        updatePost.mutate({ id: post.id, data: { isFeatured: !post.isFeatured } });

    const handleConfirmDelete = async () => {
        if (!deleteDialog) return;
        try {
            await deletePost.mutateAsync(deleteDialog.id);
        } catch (err) {
            console.error('Failed to delete blog post:', err);
            setAlertDialog({
                open: true,
                title: 'The post was not deleted',
                message: err instanceof Error ? err.message : 'Try again in a moment.',
            });
        } finally {
            setDeleteDialog(null);
        }
    };

    const clearFilters = () => {
        setSearchInput('');
        setDebouncedSearch('');
        setStatusFilter('all');
        setContentTypeFilter('all');
        setCurrentPage(1);
    };

    const sortHead = (key: SortKey, label: string, className?: string, numeric = false) => (
        <TableHead
            // Over a column of numbers the label ends where they end, so its arrow comes first
            data-numeric={numeric || undefined}
            aria-sort={sort.key === key ? (sort.direction === 'desc' ? 'descending' : 'ascending') : undefined}
            className={className}
        >
            <button
                type="button"
                onClick={() => {
                    setSort({
                        key,
                        direction: sort.key === key && sort.direction === 'desc' ? 'asc' : 'desc',
                    });
                    setCurrentPage(1);
                }}
                className={cn(
                    'group/sort inline-flex h-8 items-center gap-1 whitespace-nowrap transition-colors duration-fast ease-theme hover:text-foreground [[data-numeric]>&]:flex-row-reverse',
                    sort.key === key && 'text-foreground',
                )}
            >
                {label}
                <ArrowDown
                    aria-hidden="true"
                    className={cn(
                        'size-3 transition duration-normal ease-theme',
                        sort.key === key
                            ? sort.direction === 'asc' && 'rotate-180'
                            : 'opacity-0 group-hover/sort:opacity-50',
                    )}
                />
            </button>
        </TableHead>
    );

    return (
        <div className="flex flex-col gap-8">
            <BlogHeader
                title="Posts"
                description="A line, a photograph or a long read. Unfinished ones wait here until they are out."
                actions={
                    <>
                        <BlogImportExport />
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant={writing ? 'outline' : 'default'} className="max-md:order-first">
                                    <PenLine className="draw-line" />
                                    New post
                                    <ChevronDown />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
                                {(Object.keys(CONTENT_TYPES) as ContentType[]).map((type) => {
                                    const Icon = postKindIcon(type);
                                    return (
                                        <DropdownMenuItem key={type} asChild className="items-start gap-3 py-2">
                                            <Link to={surface.newPath} search={{ contentType: type }}>
                                                <Icon className="mt-0.5" />
                                                <span className="flex flex-col gap-0.5">
                                                    <span className="font-medium">{contentTypeLabel(type)}</span>
                                                    <span className="text-[0.8125rem] leading-snug text-muted-foreground">
                                                        {CONTENT_TYPES[type as ContentType]?.description}
                                                    </span>
                                                </span>
                                            </Link>
                                        </DropdownMenuItem>
                                    );
                                })}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </>
                }
            />

            <div
                className={cn(
                    'grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10',
                    unfinished.length > 0 && 'lg:grid-cols-[minmax(0,1fr)_22rem]',
                )}
            >
                <ThoughtBox
                    canPublish={canPublish}
                    onWritingChange={setWriting}
                    onSaved={() => setCurrentPage(1)}
                    onFailed={(message) => setAlertDialog({ open: true, title: 'Not saved', message })}
                />
                {unfinished.length > 0 && (
                    <section aria-labelledby="unfinished-title">
                        <h2
                            id="unfinished-title"
                            className="font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]"
                        >
                            Not out yet
                        </h2>
                        <ul className="mt-2">
                            {unfinished.map((post) => (
                                <li key={post.id} className="border-b last:border-b-0">
                                    <Link
                                        to={surface.editPath(post.id)}
                                        aria-label={`Continue with ${nameOf(post)}`}
                                        className="group/next flex items-center gap-3 py-3"
                                    >
                                        <PostThumb post={post} className="size-9" />
                                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            <span className="link-line w-fit max-w-full truncate text-sm font-medium">
                                                {nameOf(post)}
                                            </span>
                                            <span className="text-[0.8125rem] text-muted-foreground">
                                                {post.status === 'scheduled' ? (
                                                    <>
                                                        Goes live <RelativeTime value={post.publishAt} />
                                                    </>
                                                ) : (
                                                    <>
                                                        Draft, saved <RelativeTime value={post.updatedAt} />
                                                    </>
                                                )}
                                            </span>
                                        </span>
                                        <PenLine className="draw-line size-4 shrink-0 text-faint-foreground group-hover/next:text-accent-foreground" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>

            <section aria-label="Every post" className="flex flex-col gap-4 border-t pt-8">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
                    <SearchField
                        label="Search posts"
                        value={searchInput}
                        onChange={(next) => {
                            setSearchInput(next);
                            applySearch(next);
                        }}
                    />
                    <div className="min-w-0 max-w-full overflow-x-auto rounded-md [scrollbar-width:none]">
                        <ToggleGroup
                            type="single"
                            aria-label="Filter by state"
                            value={statusFilter}
                            onValueChange={(value) => {
                                if (!value) return;
                                setStatusFilter(value as StatusFilter);
                                setCurrentPage(1);
                            }}
                        >
                            {STATUS_FILTERS.map((value) => (
                                <ToggleGroupItem key={value} value={value} className="group/state shrink-0 gap-1.5">
                                    {value === 'all'
                                        ? 'All'
                                        : value === 'draft'
                                          ? 'Drafts'
                                          : POST_STATUSES[value].label}
                                    {counts[value] !== undefined && value !== 'all' && (
                                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                                            {counts[value]}
                                        </span>
                                    )}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </div>
                    <NativeSelect
                        value={contentTypeFilter}
                        onChange={(event) => {
                            setContentTypeFilter(event.target.value as ContentType | 'all');
                            setCurrentPage(1);
                        }}
                        aria-label="Filter by kind"
                        wrapperClassName="shrink-0"
                    >
                        <NativeSelectOption value="all">Every kind</NativeSelectOption>
                        {Object.keys(CONTENT_TYPES).map((value) => (
                            <NativeSelectOption key={value} value={value}>
                                {contentTypeLabel(value)}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    {pagination && pagination.total > 0 && (
                        <p role="status" className="ml-auto text-sm tabular-nums text-muted-foreground">
                            {pagination.total.toLocaleString()} {pagination.total === 1 ? 'post' : 'posts'}
                        </p>
                    )}
                </div>
                {error && <ApiErrorDisplay what="The posts" error={error} onRetry={() => void refetch()} />}

                {isLoading ? (
                    <SkeletonRows label="Loading posts" />
                ) : posts.length === 0 && !error ? (
                    <Empty>
                        <EmptyIcon>
                            <PenLine />
                        </EmptyIcon>
                        <EmptyTitle>{filtered ? 'Nothing matches' : 'Nothing written yet'}</EmptyTitle>
                        <EmptyDescription>
                            {filtered
                                ? 'No post has all of that. Loosen a filter or try another word.'
                                : 'The first post can be one line. Say it in the box above.'}
                        </EmptyDescription>
                        <EmptyContent>
                            {filtered ? (
                                <Button variant="outline" onClick={clearFilters}>
                                    Show every post
                                </Button>
                            ) : (
                                <Button variant="outline" asChild>
                                    <Link to={surface.newPath}>Write a longer one</Link>
                                </Button>
                            )}
                        </EmptyContent>
                    </Empty>
                ) : posts.length > 0 ? (
                    <div className="overflow-hidden rounded-xl border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-full">Post</TableHead>
                                    {sortHead('viewCount', 'Views', 'text-right max-lg:hidden', true)}
                                    {sortHead('publishedAt', 'Published', 'max-sm:hidden')}
                                    {sortHead('updatedAt', 'Edited', 'max-md:hidden')}
                                    <TableHead>
                                        <span className="sr-only">Actions</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {posts.map((post) => {
                                    const name = nameOf(post);
                                    const views = post.viewCount ?? 0;
                                    const frames = post.photoAlbum?.length ?? 0;
                                    const facts = [
                                        contentTypeLabel(post.contentType),
                                        post.contentType === 'photo'
                                            ? `${frames} ${frames === 1 ? 'photograph' : 'photographs'}`
                                            : post.contentType !== 'blurb' && post.readingTimeMinutes
                                              ? `${post.readingTimeMinutes} min read`
                                              : '',
                                        languages.size > 1 && post.language
                                            ? (languageNames?.of(post.language) ?? post.language)
                                            : '',
                                        post.author?.name ?? '',
                                    ].filter(Boolean);
                                    return (
                                        <TableRow
                                            key={post.id}
                                            interactive
                                            className="group/post"
                                            onClick={(event) => {
                                                if ((event.target as HTMLElement).closest('a, button')) return;
                                                navigate({ to: surface.editPath(post.id) });
                                            }}
                                        >
                                            <TableCell className="max-w-0">
                                                <div className="flex items-center gap-3">
                                                    <PostThumb post={post} />
                                                    <div className="min-w-0 flex-1">
                                                        <Link
                                                            to={surface.editPath(post.id)}
                                                            className="block truncate font-medium"
                                                        >
                                                            {name}
                                                        </Link>
                                                        <p className="mt-0.5 truncate text-[0.8125rem] text-muted-foreground">
                                                            {facts.join(', ')}
                                                        </p>
                                                        {post.status !== 'published' && (
                                                            <PostStatusChip
                                                                status={post.status}
                                                                className="mt-1.5 sm:hidden"
                                                            />
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right text-sm tabular-nums max-lg:hidden">
                                                {views > 0 && views.toLocaleString()}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm text-muted-foreground max-sm:hidden">
                                                {post.status === 'published' ? (
                                                    <RelativeTime value={post.publishedAt} />
                                                ) : (
                                                    <span className="flex flex-col items-start gap-1">
                                                        <PostStatusChip status={post.status} />
                                                        {post.status === 'scheduled' && (
                                                            <RelativeTime value={post.publishAt} className="text-xs" />
                                                        )}
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm text-muted-foreground max-md:hidden">
                                                <RelativeTime value={post.updatedAt} />
                                            </TableCell>
                                            <TableCell className="w-px">
                                                <div className="flex items-center justify-end gap-0.5">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon-sm"
                                                                aria-label={`More for ${name}`}
                                                                className="sm:hidden"
                                                            >
                                                                <Ellipsis />
                                                            </Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem asChild>
                                                                <a
                                                                    href={getPublicContentPath(
                                                                        post.slug,
                                                                        post.contentType,
                                                                    )}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                >
                                                                    <ExternalLink />
                                                                    View
                                                                </a>
                                                            </DropdownMenuItem>
                                                            {post.contentType !== 'blurb' && (
                                                                <DropdownMenuItem
                                                                    disabled={updatePost.isPending}
                                                                    onClick={() => handleToggleFeatured(post)}
                                                                >
                                                                    <Star />
                                                                    {post.isFeatured ? 'Remove highlight' : 'Highlight'}
                                                                </DropdownMenuItem>
                                                            )}
                                                            <DropdownMenuItem
                                                                variant="destructive"
                                                                onClick={() =>
                                                                    setDeleteDialog({ id: post.id, title: name })
                                                                }
                                                            >
                                                                <Trash2 />
                                                                Delete
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                    {post.contentType !== 'blurb' && (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon-sm"
                                                            aria-label={
                                                                post.isFeatured
                                                                    ? 'Remove highlight'
                                                                    : 'Highlight this post'
                                                            }
                                                            aria-pressed={post.isFeatured}
                                                            onClick={() => handleToggleFeatured(post)}
                                                            disabled={updatePost.isPending}
                                                            className={cn(
                                                                'max-sm:hidden',
                                                                post.isFeatured
                                                                    ? 'text-warning'
                                                                    : 'text-faint-foreground group-hover/post:text-muted-foreground',
                                                            )}
                                                        >
                                                            <Star
                                                                className={cn(
                                                                    'draw-line',
                                                                    post.isFeatured && 'fill-warning',
                                                                )}
                                                            />
                                                        </Button>
                                                    )}
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        asChild
                                                        className="text-faint-foreground group-hover/post:text-muted-foreground max-sm:hidden"
                                                    >
                                                        <a
                                                            href={getPublicContentPath(post.slug, post.contentType)}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            aria-label={`View ${name} on the site`}
                                                        >
                                                            <ExternalLink className="draw-line" />
                                                        </a>
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        className="text-faint-foreground group-hover/post:text-muted-foreground max-sm:hidden"
                                                        aria-label={`Delete ${name}`}
                                                        onClick={() => setDeleteDialog({ id: post.id, title: name })}
                                                        disabled={deletePost.isPending}
                                                    >
                                                        <Trash2 className="draw-line" />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </div>
                ) : null}

                {pagination && pagination.totalPages > 1 && (
                    <Pager
                        page={pagination.page}
                        totalPages={pagination.totalPages}
                        total={pagination.total}
                        noun="posts"
                        onPage={setCurrentPage}
                    />
                )}
            </section>

            <ConfirmDialog
                open={deleteDialog !== null}
                onOpenChange={(open) => !open && setDeleteDialog(null)}
                title="Delete this post?"
                description={`“${deleteDialog?.title}” goes, with its translations. This cannot be undone.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={handleConfirmDelete}
                confirmProps={{ disabled: deletePost.isPending }}
                cancelProps={{ disabled: deletePost.isPending }}
            />

            <AlertDialog
                open={alertDialog.open}
                onOpenChange={(open) => !open && setAlertDialog((current) => ({ ...current, open: false }))}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{alertDialog.title}</AlertDialogTitle>
                        <AlertDialogDescription>{alertDialog.message}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction>OK</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
