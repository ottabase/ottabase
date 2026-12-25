// /admin/content/comments: the moderation queue. A guest's comment waits here as `pending` until a
// moderator approves it; a hidden one can be brought back. The list is the moderator's own scope,
// which the server takes from the org switcher: the active org's posts, or in platform scope the
// platform blog (null org).

import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { PersonAvatar } from '@/components/Person';
import { RelativeTime } from '@/components/RelativeTime';
import type { CommentType } from '@/hooks/commentHooks';
import { api, getErrorMessage } from '@/lib/api';
import type { PaginatedResponse } from '@/lib/api-types';
import { relativeTime } from '@ottabase/utils/timezone';
import {
    Button,
    cn,
    ConfirmDialog,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    SkeletonRows,
    Tag,
    toast,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, EyeOff, MessageSquare, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ContentType } from '@ottabase/ottablog';
import { getPublicContentPath } from '../blog/blogAdminPaths';

type QueueStatus = 'pending' | 'hidden';
// The few post fields a row links with. Declared here, not picked from @/types/blog: that module
// pulls the editor's browser types into the wiring tests, which load this page through its descriptor.
interface QueuePost {
    id: string;
    title: string;
    slug: string;
    contentType: ContentType;
}
type QueuePage = PaginatedResponse<CommentType> & { posts: QueuePost[] };

const FILTERS: { status: QueueStatus; label: string }[] = [
    { status: 'pending', label: 'Waiting' },
    { status: 'hidden', label: 'Hidden' },
];
const PER_PAGE = 25;
const COMMENTS_QUEUE_QUERY_KEY = ['admin-comments'] as const;

/** One page of the queue, with the titles of the posts it is on in one batched request. */
async function fetchQueuePage(status: QueueStatus, page: number): Promise<QueuePage> {
    const comments = await api<PaginatedResponse<CommentType>>(
        `/api/ottaorm/comments?${new URLSearchParams({
            where: JSON.stringify({ status }),
            // The longest wait first; the most recently hidden first.
            orderBy: 'createdAt',
            orderDirection: status === 'pending' ? 'asc' : 'desc',
            page: String(page),
            perPage: String(PER_PAGE),
        })}`,
    );
    const postIds = [...new Set(comments.data.filter((c) => c.targetType === 'post').map((c) => c.targetId))];
    // Titles are a label, not the queue: a post the moderator cannot read just shows as unknown.
    const posts = postIds.length
        ? await api<PaginatedResponse<QueuePost>>(
              `/api/ottaorm/posts?${new URLSearchParams({
                  where: JSON.stringify({ id: { $in: postIds } }),
                  perPage: String(postIds.length),
              })}`,
          )
              .then((r) => r.data)
              .catch(() => [])
        : [];
    return { ...comments, posts };
}

export function AdminCommentsPage() {
    const [status, setStatus] = useState<QueueStatus>('pending');
    const queue = useInfiniteQuery({
        queryKey: [...COMMENTS_QUEUE_QUERY_KEY, status],
        queryFn: ({ pageParam }) => fetchQueuePage(status, pageParam),
        initialPageParam: 1,
        getNextPageParam: (last) =>
            last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined,
        meta: { errorPresentation: 'local' },
    });
    const pages = queue.data?.pages ?? [];
    const items = pages.flatMap((p) => p.data);
    const postsById = new Map(pages.flatMap((p) => p.posts).map((post) => [post.id, post]));

    const total = pages[0]?.pagination.total ?? 0;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Comments"
                description="What a signed-out visitor writes waits here until you let it through."
            />

            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <ToggleGroup
                        type="single"
                        aria-label="Show"
                        value={status}
                        onValueChange={(value) => value && setStatus(value as QueueStatus)}
                    >
                        {FILTERS.map((filter) => (
                            <ToggleGroupItem key={filter.status} value={filter.status}>
                                {filter.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                    {items.length > 0 && (
                        <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                            {status === 'pending'
                                ? total === 1
                                    ? `1 waiting, from ${relativeTime(items[0].createdAt)}`
                                    : `${total.toLocaleString()} waiting, the oldest from ${relativeTime(items[0].createdAt)}`
                                : `${total.toLocaleString()} hidden`}
                        </span>
                    )}
                </div>

                {queue.isLoading ? (
                    <SkeletonRows label="Loading the comments" rows={3} />
                ) : queue.error ? (
                    <ApiErrorDisplay what="The comments" error={queue.error} onRetry={() => void queue.refetch()} />
                ) : items.length === 0 ? (
                    <Empty tone={status === 'pending' ? 'green' : undefined}>
                        <EmptyIcon>
                            <MessageSquare aria-hidden />
                        </EmptyIcon>
                        <EmptyTitle>{status === 'pending' ? 'Nobody is waiting' : 'No hidden comments'}</EmptyTitle>
                        <EmptyDescription>
                            {status === 'pending'
                                ? 'When a signed-out visitor comments on a post, it shows up here first.'
                                : 'A comment you hide comes here, so you can bring it back.'}
                        </EmptyDescription>
                    </Empty>
                ) : (
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {items.map((comment) => (
                            <CommentRow
                                key={comment.id}
                                comment={comment}
                                post={postsById.get(comment.targetId)}
                                status={status}
                            />
                        ))}
                    </ul>
                )}

                {queue.hasNextPage && (
                    <Button
                        variant="outline"
                        className="self-center"
                        onClick={() => queue.fetchNextPage()}
                        loading={queue.isFetchingNextPage}
                    >
                        Show more
                    </Button>
                )}
            </div>
        </div>
    );
}

function CommentRow({
    comment,
    post,
    status,
}: {
    comment: CommentType;
    post: QueuePost | undefined;
    status: QueueStatus;
}) {
    const queryClient = useQueryClient();
    const [confirming, setConfirming] = useState(false);
    const isGuest = !comment.userId;
    const author = comment._user?.name || comment.authorName || 'Anonymous';

    // Delete is a soft delete: the server blanks the body and keeps the row so replies stay threaded.
    const setCommentStatus = useMutation({
        mutationFn: (next: 'active' | 'hidden' | 'deleted') =>
            api(`/api/ottaorm/comments/${encodeURIComponent(comment.id)}`, { method: 'PATCH', body: { status: next } }),
        onSuccess: (_data, next) => {
            toast.success(
                next === 'active' ? 'Comment published' : next === 'hidden' ? 'Comment hidden' : 'Comment deleted',
            );
            void queryClient.invalidateQueries({ queryKey: COMMENTS_QUEUE_QUERY_KEY });
        },
        onError: (err) => toast.error(getErrorMessage(err)),
    });

    // A decided comment leaves at once and comes back only if the server refuses: the next one is what matters now
    const leaving = setCommentStatus.isPending || setCommentStatus.isSuccess;

    return (
        <li
            className={cn(
                'grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 gap-y-3 px-5 py-5 transition duration-normal ease-theme',
                leaving && 'opacity-40',
            )}
        >
            <PersonAvatar person={{ name: author, email: null, image: comment._user?.image ?? null }} />
            <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                    <span className="font-medium">{author}</span>
                    {isGuest && <Tag>Guest</Tag>}
                    <span className="text-muted-foreground">
                        <RelativeTime value={comment.createdAt} /> on{' '}
                        {post ? (
                            <a
                                href={getPublicContentPath(post.slug, post.contentType)}
                                target="_blank"
                                rel="noreferrer"
                                className="link-line font-medium text-foreground"
                            >
                                {post.title || 'Untitled post'}
                            </a>
                        ) : comment.targetType === 'post' ? (
                            'a post you cannot open'
                        ) : (
                            <Tag mono>{comment.targetType}</Tag>
                        )}
                    </span>
                </div>
                {/* Plain text: React escapes it, and pre-wrap keeps the commenter's line breaks. */}
                <p className="max-w-[72ch] whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed">
                    {comment.body}
                </p>
                <div className="flex items-center gap-1 pt-1">
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={leaving}
                        onClick={() => setCommentStatus.mutate('active')}
                    >
                        <Check className="draw-line" aria-hidden />
                        {status === 'pending' ? 'Approve' : 'Restore'}
                    </Button>
                    {status === 'pending' && (
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={leaving}
                            onClick={() => setCommentStatus.mutate('hidden')}
                        >
                            <EyeOff className="draw-line" aria-hidden />
                            Hide
                        </Button>
                    )}
                    <Button
                        size="icon-sm"
                        variant="ghost"
                        className="ml-auto text-muted-foreground hover:text-destructive-text"
                        disabled={leaving}
                        onClick={() => setConfirming(true)}
                        aria-label={`Delete comment from ${author}`}
                    >
                        <Trash2 className="draw-line" />
                    </Button>
                </div>
            </div>
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Delete this comment?"
                description={`The comment from ${author} is removed for good. Replies to it stay, under a note that it was deleted.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={() => {
                    setCommentStatus.mutate('deleted');
                    setConfirming(false);
                }}
            />
        </li>
    );
}
