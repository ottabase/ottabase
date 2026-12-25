/**
 * Every series as a line with its parts along it, in the order they are read. A filled stop is out; a hollow one is
 * still being written. Drag a part to move it.
 */
import { reasonOf, SAID_HERE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { MoveHandle } from '@/components/editor/MoveHandle';
import { moveItem, useReorder, useSlideOnReorder } from '@/components/editor/useReorder';
import { RelativeTime } from '@/components/RelativeTime';
import { blogPostHooks, blogSeriesHooks } from '@/hooks/blogHooks';
import type { PaginatedResponse } from '@/lib/api-types';
import { generateSlug, type PostStatus } from '@ottabase/ottablog';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    Button,
    cn,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Skeleton,
    StatusChip,
    Switch,
    Textarea,
    SearchField,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Layers, PenLine, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlogSurface } from './blogAdminPaths';
import { BlogHeader } from './BlogAdminNav';
import { SHARED_VOCABULARY_NOTE, useCanEditBlogVocabulary } from './blogVocabulary';
import { PostStatusChip } from './postKind';
import { useEveryRow } from './useEveryRow';
import { LoadingRows, SlugField } from './vocabulary';

interface BlogSeries {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    isComplete: boolean;
    sortOrder: number | null;
}

interface SeriesPart {
    id: string;
    title: string;
    status: PostStatus;
    seriesOrder: number | null;
    publishedAt: number | null;
    publishAt: number | null;
    updatedAt: number;
}

export function AdminBlogSeriesPage() {
    const canEdit = useCanEditBlogVocabulary();
    const { rows, isLoading, error, refetch } = useEveryRow<BlogSeries>(blogSeriesHooks as never);
    const [term, setTerm] = useState('');
    const [editing, setEditing] = useState<BlogSeries | 'new' | null>(null);
    const [deleting, setDeleting] = useState<BlogSeries | null>(null);
    // Said in the sheet, where Delete was pressed; it goes when the sheet does
    const [notDeleted, setNotDeleted] = useState<string | null>(null);
    useEffect(() => {
        if (!editing) setNotDeleted(null);
    }, [editing]);
    const [problem, setProblem] = useState<string | null>(null);
    const [held, setHeld] = useState<string[] | null>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const updateSeries = blogSeriesHooks.useUpdate(SAID_HERE);
    const deleteSeries = blogSeriesHooks.useDelete(SAID_HERE);

    const sorted = useMemo(
        () => [...rows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.title.localeCompare(b.title)),
        [rows],
    );
    const words = term.trim().toLowerCase();
    const list = (held ? held.flatMap((id) => sorted.find((item) => item.id === id) ?? []) : sorted).filter(
        (item) => !words || `${item.title} ${item.slug}`.toLowerCase().includes(words),
    );
    const sortable = canEdit && !words && sorted.length > 1;
    useSlideOnReorder(listRef, list.map((item) => item.id).join());

    const settle = async (ids: string[]) => {
        setProblem(null);
        try {
            for (const [index, id] of ids.entries()) {
                if (sorted.find((item) => item.id === id)?.sortOrder === index) continue;
                await updateSeries.mutateAsync({ id, data: { sortOrder: index } as never });
            }
        } catch (cause) {
            setProblem(`The new order was not saved. ${reasonOf(cause)}`);
        }
        await refetch();
        setHeld(null);
    };
    const ids = list.map((item) => item.id);
    const { dragging, itemProps } = useReorder(
        (from, to) => setHeld(moveItem(ids, ids.indexOf(from), ids.indexOf(to))),
        () => held && void settle(held),
    );

    const confirmDelete = async () => {
        if (!deleting) return;
        setNotDeleted(null);
        try {
            await deleteSeries.mutateAsync(deleting.id);
            setEditing(null);
        } catch (cause) {
            setNotDeleted(`It was not deleted. ${reasonOf(cause)}`);
        } finally {
            setDeleting(null);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <BlogHeader
                title="Series"
                description={
                    canEdit
                        ? 'Posts that are read in order. Readers get the way back and the way on.'
                        : SHARED_VOCABULARY_NOTE
                }
                actions={
                    canEdit &&
                    sorted.length > 0 && (
                        <Button onClick={() => setEditing('new')}>
                            <Plus className="draw-line" />
                            New series
                        </Button>
                    )
                }
            />

            <div className="flex flex-col gap-4">
                {sorted.length > 5 && <SearchField label="Find a series" value={term} onChange={setTerm} />}
                {problem && (
                    <Alert variant="destructive">
                        <AlertDescription>{problem}</AlertDescription>
                    </Alert>
                )}
                {error ? (
                    <ApiErrorDisplay what="The series" error={error} onRetry={() => void refetch()} />
                ) : isLoading ? (
                    <LoadingRows what="series" rows={3} />
                ) : list.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <Layers />
                        </EmptyIcon>
                        <EmptyTitle>{sorted.length === 0 ? 'No series yet' : 'No series by that name'}</EmptyTitle>
                        <EmptyDescription>
                            {sorted.length === 0
                                ? 'When one post needs a second, start here and add both to it.'
                                : 'Try another word.'}
                        </EmptyDescription>
                        {canEdit && sorted.length === 0 && (
                            <EmptyContent>
                                <Button onClick={() => setEditing('new')}>
                                    <Plus className="draw-line" />
                                    New series
                                </Button>
                            </EmptyContent>
                        )}
                    </Empty>
                ) : (
                    <div ref={listRef} className="relative">
                        {list.map((series, index) => (
                            <div
                                key={series.id}
                                {...(sortable ? itemProps(series.id) : undefined)}
                                className={cn(
                                    'border-t bg-card pb-10 pt-6 first:border-t-0 first:pt-0',
                                    dragging === series.id && 'opacity-50',
                                )}
                            >
                                <SeriesBlock
                                    series={series}
                                    canEdit={canEdit}
                                    onEdit={() => setEditing(series)}
                                    onProblem={setProblem}
                                    grip={
                                        sortable && (
                                            <MoveHandle
                                                label={series.title}
                                                first={index === 0}
                                                last={index === list.length - 1}
                                                onStep={(by) => {
                                                    const next = moveItem(ids, index, index + by);
                                                    setHeld(next);
                                                    void settle(next);
                                                }}
                                                className="absolute -left-8 top-0 max-md:static"
                                            />
                                        )
                                    }
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
                <SheetContent>
                    {editing && (
                        <SeriesForm
                            key={editing === 'new' ? 'new' : editing.id}
                            series={editing === 'new' ? null : editing}
                            last={sorted.length}
                            onDone={() => setEditing(null)}
                            onDelete={() => editing !== 'new' && setDeleting(editing)}
                            notDeleted={notDeleted}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete “${deleting?.title}”?`}
                description="Its posts stay on the blog, on their own again. This cannot be undone."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={confirmDelete}
            />
        </div>
    );
}

function SeriesBlock({
    series,
    canEdit,
    grip,
    onEdit,
    onProblem,
}: {
    series: BlogSeries;
    canEdit: boolean;
    grip: React.ReactNode;
    onEdit: () => void;
    onProblem: (message: string | null) => void;
}) {
    const surface = useBlogSurface();
    const listRef = useRef<HTMLOListElement>(null);
    const [held, setHeld] = useState<string[] | null>(null);
    const updatePost = blogPostHooks.useUpdate(SAID_HERE);
    const query = new URLSearchParams({
        page: '1',
        perPage: '100',
        orderBy: 'seriesOrder',
        orderDirection: 'asc',
        where: JSON.stringify({ seriesId: series.id }),
    }).toString();
    const { data, isLoading, error, refetch } = useApiQuery<PaginatedResponse<SeriesPart>>({
        entity: 'posts',
        queryKey: ['list', 'series', series.id],
        endpoint: `/api/ottaorm/posts?${query}`,
        queryOptions: { meta: { errorPresentation: 'inline' } },
    });
    const stored = data?.data ?? [];
    const parts = held ? held.flatMap((id) => stored.find((part) => part.id === id) ?? []) : stored;
    const ids = parts.map((part) => part.id);
    useSlideOnReorder(listRef, ids.join());

    const settle = async (order: string[]) => {
        onProblem(null);
        try {
            for (const [index, id] of order.entries()) {
                if (stored.find((part) => part.id === id)?.seriesOrder === index + 1) continue;
                await updatePost.mutateAsync({ id, data: { seriesOrder: index + 1 } as never });
            }
        } catch (cause) {
            onProblem(`The new order of “${series.title}” was not saved. ${reasonOf(cause)}`);
        }
        await refetch();
        setHeld(null);
    };
    const { dragging, itemProps } = useReorder(
        (from, to) => setHeld(moveItem(ids, ids.indexOf(from), ids.indexOf(to))),
        () => held && void settle(held),
    );
    const out = stored.filter((part) => part.status === 'published').length;

    return (
        <section
            aria-label={series.title}
            className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-[20rem_minmax(0,1fr)]"
        >
            <div>
                <div className="relative flex items-start gap-1">
                    {grip}
                    <h2 className="min-w-0 flex-1 text-balance font-heading text-xl font-semibold leading-snug tracking-[-0.03em]">
                        {series.title}
                    </h2>
                </div>
                {series.description && (
                    <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                        {series.description}
                    </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <StatusChip tone={series.isComplete ? 'green' : 'neutral'}>
                        {series.isComplete ? 'Complete' : 'Still being written'}
                    </StatusChip>
                    {canEdit && (
                        <Button variant="ghost" size="sm" onClick={onEdit}>
                            <PenLine className="draw-line" />
                            Edit
                        </Button>
                    )}
                </div>
            </div>

            {isLoading ? (
                <div aria-busy="true" className="flex flex-col gap-6 pl-10">
                    <span className="sr-only">Loading the parts</span>
                    <Skeleton className="h-4 w-3/5" />
                    <Skeleton className="h-4 w-2/5" />
                </div>
            ) : error && !data ? (
                <ApiErrorDisplay what="The parts" error={error} onRetry={() => void refetch()} />
            ) : parts.length === 0 ? (
                <p className="max-w-[48ch] text-sm leading-relaxed text-muted-foreground">
                    No parts yet. Open a post and choose this series under Details.
                </p>
            ) : (
                <ol ref={listRef} className="relative">
                    {/* The line runs through what is out, and only then goes quiet */}
                    <span
                        aria-hidden="true"
                        className="absolute bottom-6 left-[0.8125rem] top-6 w-0.5 rounded-full bg-secondary"
                    >
                        <span
                            className="block w-full rounded-full bg-primary transition-[height] duration-slow ease-theme"
                            style={{
                                height: `${parts.length > 1 ? (Math.max(0, out - 1) / (parts.length - 1)) * 100 : 0}%`,
                            }}
                        />
                    </span>
                    {parts.map((part, index) => {
                        const live = part.status === 'published';
                        return (
                            <li
                                key={part.id}
                                {...(canEdit && parts.length > 1 ? itemProps(part.id) : undefined)}
                                className={cn(
                                    'group/part relative flex min-h-12 items-center gap-4 py-1.5',
                                    dragging === part.id && 'opacity-50',
                                )}
                            >
                                <span
                                    className={cn(
                                        'relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-[0.8125rem] font-semibold tabular-nums',
                                        live
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-card text-muted-foreground shadow-[inset_0_0_0_1.5px_hsl(var(--input))]',
                                    )}
                                >
                                    {index + 1}
                                </span>
                                <Link
                                    to={surface.editPath(part.id)}
                                    draggable={false}
                                    className="link-line min-w-0 font-medium max-sm:line-clamp-2 max-sm:leading-snug sm:truncate"
                                >
                                    {part.title}
                                </Link>
                                <span className="ml-auto flex shrink-0 items-center gap-3 text-sm text-muted-foreground">
                                    {live ? (
                                        <RelativeTime value={part.publishedAt} className="max-sm:hidden" />
                                    ) : (
                                        <PostStatusChip status={part.status} />
                                    )}
                                    {canEdit && parts.length > 1 && (
                                        <MoveHandle
                                            label={`part ${index + 1}`}
                                            first={index === 0}
                                            last={index === parts.length - 1}
                                            onStep={(by) => {
                                                const next = moveItem(ids, index, index + by);
                                                setHeld(next);
                                                void settle(next);
                                            }}
                                        />
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}

function SeriesForm({
    series,
    last,
    onDone,
    onDelete,
    notDeleted,
}: {
    series: BlogSeries | null;
    /** Where a new one goes: after the ones there are. */
    last: number;
    onDone: () => void;
    onDelete: () => void;
    /** Why the last delete did not go through. */
    notDeleted: string | null;
}) {
    const [title, setTitle] = useState(series?.title ?? '');
    const [slug, setSlug] = useState(series?.slug ?? '');
    const [description, setDescription] = useState(series?.description ?? '');
    const [isComplete, setIsComplete] = useState(series?.isComplete ?? false);
    const [problem, setProblem] = useState<string | null>(null);
    const createSeries = blogSeriesHooks.useCreate(SAID_HERE);
    const updateSeries = blogSeriesHooks.useUpdate(SAID_HERE);
    const nextSlug = slug.trim() || generateSlug(title.trim());

    const save = async () => {
        if (!title.trim()) return;
        setProblem(null);
        const data = {
            title: title.trim(),
            slug: nextSlug,
            // Null, not undefined: a description that was taken away has to be sent to be forgotten
            description: description.trim() || null,
            isComplete,
            ...(series ? {} : { sortOrder: last }),
        };
        try {
            if (series) await updateSeries.mutateAsync({ id: series.id, data: data as never });
            else await createSeries.mutateAsync(data as never);
            onDone();
        } catch (cause) {
            setProblem(reasonOf(cause));
        }
    };

    return (
        <form
            className="flex min-h-full flex-col gap-6"
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <SheetHeader>
                <SheetTitle>{series ? series.title : 'New series'}</SheetTitle>
                <SheetDescription>
                    {series
                        ? 'Changes show on the blog as soon as you save.'
                        : 'Name it, then add posts to it from their details.'}
                </SheetDescription>
            </SheetHeader>
            <FieldGroup>
                <Field>
                    <FieldLabel htmlFor="series-title">Name</FieldLabel>
                    <Input
                        id="series-title"
                        autoFocus={!series}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="A year of bread"
                    />
                </Field>
                <SlugField
                    id="series-slug"
                    value={slug}
                    onChange={setSlug}
                    prefix="/blog/series/"
                    suggestion={generateSlug(title.trim())}
                    changes={series !== null && nextSlug !== series.slug}
                />
                <Field>
                    <FieldLabel htmlFor="series-description">Description</FieldLabel>
                    <Textarea
                        id="series-description"
                        rows={3}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="One loaf a month, and what each one taught"
                    />
                </Field>
                <Field orientation="horizontal">
                    <FieldContent>
                        <FieldLabel htmlFor="series-complete">Complete</FieldLabel>
                        <FieldDescription>Tells readers there is no next part to wait for.</FieldDescription>
                    </FieldContent>
                    <Switch id="series-complete" checked={isComplete} onCheckedChange={setIsComplete} />
                </Field>
            </FieldGroup>
            {(problem ?? notDeleted) && (
                <Alert variant="destructive">
                    <AlertDescription>{problem ?? notDeleted}</AlertDescription>
                </Alert>
            )}
            <SheetFooter>
                {series && (
                    <Button
                        type="button"
                        variant="ghost"
                        className="mr-auto text-destructive-text hover:text-destructive-text"
                        onClick={onDelete}
                    >
                        <Trash2 className="draw-line" />
                        Delete
                    </Button>
                )}
                <Button type="button" variant="ghost" onClick={onDone}>
                    Cancel
                </Button>
                <Button
                    type="submit"
                    disabled={!title.trim()}
                    loading={createSeries.isPending || updateSeries.isPending}
                >
                    {series ? 'Save changes' : 'Create series'}
                </Button>
            </SheetFooter>
        </form>
    );
}
