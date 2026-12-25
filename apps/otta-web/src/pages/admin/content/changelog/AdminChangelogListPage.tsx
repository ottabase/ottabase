/**
 * What shipped, month by month, the way /changelog tells it. Entries are posts of the kind "changelog", so they open in
 * the same editor as everything else.
 */
import { SAID_HERE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { RelativeTime } from '@/components/RelativeTime';
import type { PostStatus } from '@ottabase/ottablog';
import { createModelHooks } from '@ottabase/ottaorm/client';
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
    PageHeader,
    Skeleton,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { ExternalLink, Plus, ScrollText, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PostStatusChip } from '../blog/postKind';
import { useEveryRow } from '../blog/useEveryRow';
import { groupByMonth } from './groupByMonth';

interface ChangelogPost {
    id: string;
    title: string;
    slug: string;
    excerpt: string | null;
    status: PostStatus;
    isFeatured: boolean;
    readingTimeMinutes: number | null;
    publishAt?: string | number | null;
    publishedAt: string | number | null;
    updatedAt: string | number;
}

const postHooks = createModelHooks<ChangelogPost>({ entityName: 'posts' });

const LIST = { where: { contentType: 'changelog' }, orderBy: 'publishedAt', orderDirection: 'desc' as const };

export function AdminChangelogListPage() {
    const { rows, isLoading, error, refetch } = useEveryRow<ChangelogPost>(postHooks, LIST);
    const [deleting, setDeleting] = useState<ChangelogPost | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const updatePost = postHooks.useUpdate();
    const deletePost = postHooks.useDelete(SAID_HERE);

    const waiting = rows.filter((row) => row.status !== 'published');
    const months = groupByMonth(
        rows.filter((row) => row.status === 'published'),
        (row) => row.publishedAt ?? row.updatedAt,
    );

    const confirmDelete = async () => {
        if (!deleting) return;
        setProblem(null);
        try {
            await deletePost.mutateAsync(deleting.id);
        } catch (cause) {
            setProblem(`“${deleting.title}” was not deleted. ${cause instanceof Error ? cause.message : ''}`.trim());
        } finally {
            setDeleting(null);
        }
    };

    const newEntry = (
        <Button asChild>
            <Link to="/admin/content/blog/new" search={{ contentType: 'changelog' }}>
                <Plus className="draw-line" />
                New entry
            </Link>
        </Button>
    );

    const entry = (row: ChangelogPost) => (
        <li
            key={row.id}
            className="group/entry flex items-start gap-3 border-b py-4 first:pt-0 last:border-b-0 last:pb-0"
        >
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Link
                        to="/admin/content/blog/$postId/edit"
                        params={{ postId: row.id }}
                        className="link-line text-pretty text-[1.0625rem] font-medium leading-snug tracking-[-0.01em]"
                    >
                        {row.title}
                    </Link>
                    {row.status !== 'published' && <PostStatusChip status={row.status} />}
                </div>
                {row.excerpt && (
                    <p className="mt-1 line-clamp-2 max-w-[68ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                        {row.excerpt}
                    </p>
                )}
                <p className="mt-1.5 text-[0.8125rem] text-muted-foreground first-letter:uppercase">
                    {row.status === 'scheduled' ? 'Out ' : row.status === 'published' ? '' : 'Saved '}
                    <RelativeTime
                        value={
                            row.status === 'published'
                                ? row.publishedAt
                                : row.status === 'scheduled'
                                  ? (row.publishAt ?? null)
                                  : row.updatedAt
                        }
                    />
                </p>
            </div>
            <div className="-mt-1 flex shrink-0 items-center gap-0.5">
                <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${row.isFeatured ? 'Remove highlight from' : 'Highlight'} ${row.title}`}
                    aria-pressed={row.isFeatured}
                    disabled={updatePost.isPending}
                    onClick={() => updatePost.mutate({ id: row.id, data: { isFeatured: !row.isFeatured } })}
                    className={
                        row.isFeatured
                            ? 'text-warning'
                            : 'text-faint-foreground group-hover/entry:text-muted-foreground'
                    }
                >
                    <Star className={cn('draw-line', row.isFeatured && 'fill-warning')} />
                </Button>
                {row.status === 'published' && (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        asChild
                        className="text-faint-foreground group-hover/entry:text-muted-foreground"
                    >
                        <a
                            href={`/changelog/${row.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`View ${row.title} on the site`}
                        >
                            <ExternalLink className="draw-line" />
                        </a>
                    </Button>
                )}
                <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDeleting(row)}
                    disabled={deletePost.isPending}
                    aria-label={`Delete ${row.title}`}
                    className="text-faint-foreground group-hover/entry:text-muted-foreground"
                >
                    <Trash2 className="draw-line" />
                </Button>
            </div>
        </li>
    );

    /** One stretch of the log: its month on the left, what happened in it on the right. */
    const stretch = (key: string, label: string, year: string, items: ChangelogPost[]) => (
        <section
            key={key}
            aria-label={`${label} ${year}`.trim()}
            className="grid gap-x-12 gap-y-4 border-t py-8 md:grid-cols-[13rem_minmax(0,1fr)]"
        >
            <h2 className="self-start font-heading text-xl font-semibold leading-snug tracking-[-0.03em] md:sticky md:top-[calc(var(--page-top)+1.5rem)]">
                {label}
                {year && <span className="ml-1.5 font-normal text-muted-foreground">{year}</span>}
            </h2>
            <ul>{items.map(entry)}</ul>
        </section>
    );

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Changelog"
                description="What shipped, in the order people read it at /changelog."
                actions={rows.length > 0 || isLoading ? newEntry : undefined}
            />

            {problem && (
                <Alert variant="destructive">
                    <AlertDescription>{problem}</AlertDescription>
                </Alert>
            )}
            {error && <ApiErrorDisplay what="The entries" error={error} onRetry={() => void refetch()} />}

            {isLoading ? (
                <div
                    aria-busy="true"
                    className="grid gap-x-12 gap-y-4 border-t py-8 md:grid-cols-[13rem_minmax(0,1fr)]"
                >
                    <span className="sr-only">Loading the entries</span>
                    <Skeleton className="h-6 w-28" />
                    <div className="flex flex-col gap-9">
                        {Array.from({ length: 4 }, (_, index) => (
                            <div key={index} className="flex flex-col gap-2.5">
                                <Skeleton className="h-4" style={{ width: `${58 - index * 7}%` }} />
                                <Skeleton className="h-3.5 w-4/5" />
                            </div>
                        ))}
                    </div>
                </div>
            ) : rows.length === 0 && !error ? (
                <Empty>
                    <EmptyIcon>
                        <ScrollText />
                    </EmptyIcon>
                    <EmptyTitle>Nothing has shipped yet</EmptyTitle>
                    <EmptyDescription>Write down the first thing that did. One sentence is an entry.</EmptyDescription>
                    <EmptyContent>{newEntry}</EmptyContent>
                </Empty>
            ) : (
                <div>
                    {waiting.length > 0 && stretch('waiting', 'Not out yet', '', waiting)}
                    {months.map(({ key, label, year, items }) => stretch(key, label, year, items))}
                </div>
            )}

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Delete this entry?"
                description={`“${deleting?.title}” leaves the changelog. This cannot be undone.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={confirmDelete}
                confirmProps={{ disabled: deletePost.isPending }}
                cancelProps={{ disabled: deletePost.isPending }}
            />
        </div>
    );
}

export default AdminChangelogListPage;
