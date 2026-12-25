/**
 * A conversation, drawn from any `ConversationSource`: the box to join in, then the thread. `Conversation` feeds it from
 * the database; the comments demo also feeds it from memory.
 */
import { rememberReturnPath } from '@/lib/auth-redirect';
import type { CommentType } from '@/hooks/commentHooks';
import {
    Alert,
    AlertDescription,
    Button,
    Empty,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Skeleton,
    cn,
} from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { ArrowDownUp, MessageCircle } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CommentNode, PICTURE, lightPath, plural, type ThreadContext } from './CommentNode';
import { Composer, type ComposerMemory } from './Composer';
import {
    authorOf,
    buildThread,
    mergeComments,
    type ConversationSource,
    type ConversationViewer,
    type NewComment,
} from './thread';

/** What the thread draws in the place of a parent that is not in the list, above its replies. */
const MISSING_PARENT_TEXT = 'This comment is not shown';
/** Below this many top-level comments there is no order to choose. */
const ORDER_FROM = 4;

export interface ConversationViewProps {
    source: ConversationSource;
    viewer: ConversationViewer;
    /** The author of the thing being discussed: their comments carry an "Author" tag. */
    authorId?: string | null;
    /** A guest's comment passes the bot check first. False for a thread that is not on a server. */
    botCheck?: boolean;
    className?: string;
}

export function ConversationView({ source, viewer, authorId, botCheck = true, className }: ConversationViewProps) {
    const headingId = useId();
    const { comments, total, isLoading, isFetching, error, hasMore, post, edit, react, setStatus } = source;
    // Comments this person sent that wait for a moderator: the server does not list them back, so they are kept here.
    const [waiting, setWaiting] = useState<CommentType[]>([]);
    const [pointedAt, setPointedAt] = useState<string | null>(() => commentInAddress());
    const [newestFirst, setNewestFirst] = useState(false);
    const [said, setSaid] = useState('');
    const list = useRef<HTMLOListElement>(null);
    const keep = useRef<ComposerMemory>({ drafts: new Map(), guest: { name: '', email: '' } }).current;

    const all = useMemo(() => (waiting.length ? mergeComments(comments, waiting) : comments), [comments, waiting]);
    const { roots, replies } = useMemo(() => buildThread(all), [all]);
    // Turning the order round is only honest when every comment is here
    const canOrder = !hasMore && roots.length >= ORDER_FROM;
    const ordered = useMemo(
        () => (canOrder && newestFirst ? [...roots].reverse() : roots),
        [roots, canOrder, newestFirst],
    );
    const names = useMemo(() => {
        const known = new Map<string, string>();
        for (const comment of all) if (comment.userId) known.set(comment.userId, authorOf(comment));
        return known;
    }, [all]);
    // What a moderator still has to decide; a hidden comment is decided. Nobody else is given any of these.
    const undecided = useMemo(
        () =>
            comments.filter(
                (comment) =>
                    (comment.status === 'pending' || comment.status === 'flagged') && viewer.canModerate(comment),
            ),
        [comments, viewer],
    );

    const send = useCallback(
        async (comment: NewComment, headers: Record<string, string>) => {
            setSaid('');
            const created = await post(comment, headers);
            if (created.status === 'pending') {
                const { guest } = comment;
                setWaiting((prev) => [
                    ...prev,
                    {
                        ...created,
                        body: created.body ?? comment.body,
                        parentId: created.parentId ?? comment.parentId ?? null,
                        createdAt: created.createdAt ?? Date.now(),
                        authorName: guest?.name ?? null,
                        _user: viewer.id
                            ? { id: viewer.id, name: viewer.name ?? null, image: viewer.image ?? null, createdAt: 0 }
                            : null,
                    } as CommentType,
                ]);
            }
            setSaid(
                created.status === 'pending'
                    ? 'Thanks. Your comment appears for everyone once a moderator approves it.'
                    : comment.parentId
                      ? 'Reply posted.'
                      : 'Comment posted.',
            );
            setPointedAt(created.id ?? null);
            return created;
        },
        [post, viewer],
    );

    const context = useMemo<ThreadContext>(
        () => ({
            viewer,
            keep,
            botCheck,
            authorId,
            names,
            reply: (parent, body, guest, headers) => send({ body, parentId: parent.id, guest }, headers),
            edit,
            react,
            setStatus,
        }),
        [viewer, keep, botCheck, authorId, names, send, edit, react, setStatus],
    );

    // Following a link to a comment on this page points at it, the same as arriving with one
    useEffect(() => {
        const follow = () => setPointedAt(commentInAddress());
        window.addEventListener('hashchange', follow);
        return () => window.removeEventListener('hashchange', follow);
    }, []);

    const more = Math.max(total - comments.filter((comment) => comment.status === 'active').length, 0);

    return (
        <section
            aria-labelledby={headingId}
            data-slot="conversation"
            className={cn(
                'flex flex-col gap-6 [--thread-gap:0.625rem] [--thread-reply:1.75rem] [--thread-root:2rem] sm:[--thread-gap:0.75rem] sm:[--thread-root:2.25rem]',
                className,
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                <h2 id={headingId} className="text-xl font-semibold tabular-nums tracking-[-0.03em]">
                    {total === 0 ? 'Comments' : plural(total, 'comment', 'comments')}
                </h2>
                <div className="flex items-center gap-1">
                    {undecided.length > 0 && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="text-warning-text hover:text-warning-text"
                            onClick={() => {
                                setPointedAt(null);
                                // The next one each time, so pressing it walks through them
                                const at = undecided.findIndex((comment) => comment.id === pointedAt);
                                const next = undecided[(at + 1) % undecided.length].id;
                                window.setTimeout(() => setPointedAt(next), 0);
                            }}
                        >
                            {undecided.length} waiting for you
                        </Button>
                    )}
                    {canOrder && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground"
                            aria-label={`${newestFirst ? 'Newest' : 'Oldest'} first. Turn the order round`}
                            onClick={() => setNewestFirst((is) => !is)}
                        >
                            <ArrowDownUp className="draw-line" />
                            {newestFirst ? 'Newest first' : 'Oldest first'}
                        </Button>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-3">
                <Composer
                    draftKey="new"
                    keep={keep}
                    viewer={viewer}
                    botCheck={botCheck}
                    label="Write a comment"
                    submitLabel="Post comment"
                    onSubmit={(body, guest, headers) => send({ body, guest }, headers)}
                    className="[--composer-avatar:var(--thread-root)]"
                />
                {!viewer.id && (
                    <p className="text-sm text-muted-foreground [padding-left:calc(var(--thread-root)+var(--thread-gap))]">
                        Post as a guest, or{' '}
                        <Link
                            to="/login"
                            onClick={() => rememberReturnPath()}
                            className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                        >
                            sign in
                        </Link>{' '}
                        to react and edit what you wrote.
                    </p>
                )}
                {/* Said for a screen reader; everyone else sees the comment arrive */}
                <p role="status" className="sr-only">
                    {said}
                </p>
            </div>

            {error && comments.length === 0 ? (
                <Alert variant="destructive">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                        <span>{error}</span>
                        {source.retry && (
                            <Button variant="outline" size="sm" onClick={source.retry}>
                                Try again
                            </Button>
                        )}
                    </AlertDescription>
                </Alert>
            ) : isLoading ? (
                <div className="flex flex-col gap-6" aria-busy="true">
                    <span className="sr-only">Loading comments</span>
                    {[72, 46, 60].map((width) => (
                        <div key={width} className="flex gap-[var(--thread-gap)]">
                            <Skeleton className="size-[var(--thread-root)] shrink-0 rounded-full" />
                            <div className="flex flex-1 flex-col gap-2.5 pt-2">
                                <Skeleton className="h-3.5 w-32" />
                                <Skeleton className="h-3.5" style={{ width: `${width}%` }} />
                            </div>
                        </div>
                    ))}
                </div>
            ) : roots.length === 0 ? (
                <Empty variant="plain" className="py-8">
                    <EmptyIcon>
                        <MessageCircle />
                    </EmptyIcon>
                    <EmptyTitle>No comments yet</EmptyTitle>
                    <EmptyDescription>Yours would be the first.</EmptyDescription>
                </Empty>
            ) : (
                <ol
                    ref={list}
                    className="flex flex-col"
                    onPointerOver={(event) => {
                        if (event.pointerType !== 'touch') lightPath(event.currentTarget, event.target as Element);
                    }}
                    onPointerLeave={(event) => lightPath(event.currentTarget, null)}
                    onFocus={(event) => lightPath(event.currentTarget, event.target)}
                    onBlur={(event) => lightPath(event.currentTarget, null)}
                >
                    {ordered.map((root, index) => {
                        if (root.kind === 'comment') {
                            return (
                                <CommentNode
                                    key={root.comment.id}
                                    comment={root.comment}
                                    depth={0}
                                    last={index === ordered.length - 1}
                                    replies={replies}
                                    context={context}
                                    pointedAt={pointedAt}
                                />
                            );
                        }
                        // The place of a parent that is not in the list, its replies below
                        const under = replies.get(root.parentId) ?? [];
                        return (
                            <li
                                key={`missing-${root.parentId}`}
                                className="relative pt-6 first:pt-0"
                                data-comment-node=""
                            >
                                <div className="flex items-stretch gap-[var(--thread-gap)]">
                                    <div
                                        className="flex shrink-0 flex-col items-center"
                                        style={{ width: PICTURE.root }}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="rounded-full border-2 border-dashed border-border"
                                            style={{ width: PICTURE.root, height: PICTURE.root }}
                                        />
                                    </div>
                                    <p className="py-1.5 text-sm text-muted-foreground">{MISSING_PARENT_TEXT}</p>
                                </div>
                                <ol style={{ paddingLeft: `calc(${PICTURE.root} + var(--thread-gap))` }}>
                                    {under.map((reply, at) => (
                                        <CommentNode
                                            key={reply.id}
                                            comment={reply}
                                            depth={1}
                                            last={at === under.length - 1}
                                            replies={replies}
                                            context={context}
                                            pointedAt={pointedAt}
                                        />
                                    ))}
                                </ol>
                            </li>
                        );
                    })}
                </ol>
            )}

            {hasMore && (
                <Button
                    variant="outline"
                    size="sm"
                    className="self-center"
                    // Off during any request for the thread: a press during the reload after a post would cancel it
                    loading={isFetching}
                    onClick={source.loadMore}
                >
                    Show more comments ({more.toLocaleString()} more)
                </Button>
            )}
        </section>
    );
}

/** The comment the page's address names (`#comment-<id>`), if it names one. */
function commentInAddress(): string | null {
    if (typeof window === 'undefined') return null;
    const [, id] = /^#comment-(.+)$/.exec(window.location.hash) ?? [];
    return id ? decodeURIComponent(id) : null;
}
