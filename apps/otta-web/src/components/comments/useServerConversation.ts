/**
 * The comments on one thing in the database, as a `ConversationSource`.
 *
 * What it reads is what the public sees: active comments, a page at a time, oldest first. A moderator also gets the ones
 * held back (waiting, flagged, hidden) in their places, so a decision is made where the comment stands. The server
 * decides who a moderator is; anything it would not show or accept is not offered here either.
 */
import { useCommentsInfinite, useComments, useUpdateComment, type CommentType } from '@/hooks/commentHooks';
import { api } from '@/lib/api';
import { useSession } from '@/lib/auth';
import type { DefaultReaction } from '@ottabase/comments/types';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
    canModerateIn,
    mergeComments,
    toggledReaction,
    type ConversationSource,
    type ConversationViewer,
    type SettableStatus,
} from './thread';

/** Comments loaded per request. The list route allows at most 100. */
const PAGE_SIZE = 50;
const HELD_STATUSES = ['pending', 'flagged', 'hidden'];
/** One object, so a caller without extra headers does not make a new `post` on every render. */
const NO_HEADERS: Record<string, string> = {};

export interface ServerConversationOptions {
    targetType: string;
    /** Null while the thing the comments are on is still loading. */
    targetId: string | null;
    /** Sent with every new comment: a protected post's unlock proof (`X-Post-Unlock`). */
    headers?: Record<string, string>;
    /** False reads nothing: a locked post, or one that takes no comments. */
    enabled?: boolean;
}

type Reactions = NonNullable<CommentType['reactions']>;

export function useServerConversation({
    targetType,
    targetId,
    headers: extraHeaders = NO_HEADERS,
    enabled = true,
}: ServerConversationOptions): { source: ConversationSource; viewer: ConversationViewer } {
    const { user } = useSession();
    const userId = user?.id ?? null;
    const on = enabled && Boolean(targetId);

    // A page at a time, oldest first: a plain list would stop at the route's first page.
    const list = useCommentsInfinite(
        {
            where: { targetType, targetId, status: 'active' },
            orderBy: 'createdAt',
            orderDirection: 'asc',
            headers: extraHeaders,
        },
        PAGE_SIZE,
        { enabled: on },
    );
    const { data, dataUpdatedAt, isLoading, isFetching, error, hasNextPage, refetch, fetchNextPage } = list;

    const viewer = useMemo<ConversationViewer>(
        () => ({
            id: userId,
            name: user?.name ?? null,
            image: user?.image ?? null,
            canModerate: (comment) => canModerateIn(user, comment.organizationId),
        }),
        [user, userId],
    );
    // Whether to ask for held comments at all. Which of them may be acted on is settled per comment, below.
    const mightModerate = canModerateIn(user, user?.organizationId);
    const held = useComments(
        {
            where: { targetType, targetId, status: { $in: HELD_STATUSES } },
            orderBy: 'createdAt',
            orderDirection: 'asc',
            limit: PAGE_SIZE,
        },
        { enabled: on && mightModerate },
    );
    const refetchHeld = held.refetch;

    const active = useMemo(() => data?.pages.flatMap((page) => page.data) ?? [], [data]);
    const heldForMe = useMemo(
        () => (mightModerate ? (held.data ?? []).filter((comment) => viewer.canModerate(comment)) : []),
        [held.data, mightModerate, viewer],
    );

    // A reaction shows at once. It stays until a list read after the server took it, so nothing flickers back.
    const [touched, setTouched] = useState<Record<string, { reactions: Reactions; at: number }>>({});
    const comments = useMemo(
        () =>
            mergeComments(active, heldForMe).map((comment) => {
                const mine = touched[comment.id];
                return mine && mine.at > dataUpdatedAt ? { ...comment, reactions: mine.reactions } : comment;
            }),
        [active, heldForMe, touched, dataUpdatedAt],
    );
    const latest = useRef(comments);
    latest.current = comments;

    // After a change: reload what is shown, then load on to the end, where the newest comment is.
    const reloadToEnd = useCallback(async () => {
        const reloaded = await refetch();
        let more = Boolean(reloaded.data?.pages.at(-1)?.hasNextPage);
        while (more) {
            const next = await fetchNextPage();
            more = Boolean(next.hasNextPage) && !next.isError;
        }
    }, [refetch, fetchNextPage]);
    const reload = useCallback(async () => {
        await Promise.all([refetch(), mightModerate ? refetchHeld() : null]);
    }, [refetch, refetchHeld, mightModerate]);

    // A direct call rather than useCreateComment: a guest's submit carries the Turnstile header, minted per submit, and
    // a protected post its unlock proof; a model mutation hook has no seam for either.
    const post = useCallback<ConversationSource['post']>(
        async ({ body, parentId, guest }, botCheck) => {
            const created = await api<CommentType>('/api/ottaorm/comments', {
                method: 'POST',
                body: {
                    body,
                    targetType,
                    targetId,
                    ...(parentId ? { parentId } : {}),
                    ...(guest ? { authorName: guest.name, ...(guest.email ? { authorEmail: guest.email } : {}) } : {}),
                },
                headers: { ...extraHeaders, ...botCheck },
            });
            if (created.status !== 'pending') await reloadToEnd();
            else if (mightModerate) await refetchHeld();
            return created;
        },
        [targetType, targetId, extraHeaders, reloadToEnd, refetchHeld, mightModerate],
    );

    // A failure is said where it happened, beside the comment, not in a toast.
    const { mutateAsync: update } = useUpdateComment({ meta: { errorPresentation: 'local' } });
    const edit = useCallback<ConversationSource['edit']>(
        async (id, body) => {
            await update({ id, data: { body } });
            await reload();
        },
        [update, reload],
    );
    const react = useCallback<ConversationSource['react']>(
        async (id, emoji: DefaultReaction) => {
            const comment = latest.current.find((entry) => entry.id === id);
            if (!comment || !userId) return;
            const before = (comment.reactions ?? {}) as Reactions;
            const show = (reactions: Reactions) =>
                // Infinity while the request runs: no list read before the answer can take it back
                setTouched((all) => ({ ...all, [id]: { reactions, at: Number.POSITIVE_INFINITY } }));
            show(toggledReaction(before, emoji, userId));
            try {
                // Only the emoji to toggle: the server applies it for this person, whatever the page believes.
                const answer = await update({ id, data: { _reaction: emoji } as Record<string, unknown> });
                const reactions = (answer?.reactions ?? toggledReaction(before, emoji, userId)) as Reactions;
                setTouched((all) => ({ ...all, [id]: { reactions, at: Date.now() } }));
            } catch (failure) {
                setTouched((all) => {
                    const { [id]: _undone, ...rest } = all;
                    return rest;
                });
                throw failure;
            }
        },
        [update, userId],
    );

    const setStatus = useCallback<ConversationSource['setStatus']>(
        async (id, status: SettableStatus) => {
            // The server blanks a deleted comment's text and clears its reactions itself.
            await update({ id, data: { status } as Record<string, unknown> });
            await reload();
        },
        [update, reload],
    );

    const total = data?.pages.at(-1)?.total ?? active.length;
    const source = useMemo<ConversationSource>(
        () => ({
            comments,
            total,
            // Every page reports the thread's size; the last one loaded is the freshest.
            isLoading,
            // Any request for the thread, the reload after a post included: "Show more" during that reload would cancel it
            // and leave the comments already shown stale.
            isFetching,
            error: error ? error.message || 'The comments did not load.' : null,
            retry: () => void refetch(),
            hasMore: Boolean(hasNextPage),
            loadMore: () => void fetchNextPage(),
            post,
            edit,
            react,
            setStatus,
        }),
        [
            comments,
            total,
            isLoading,
            isFetching,
            error,
            refetch,
            hasNextPage,
            fetchNextPage,
            post,
            edit,
            react,
            setStatus,
        ],
    );
    return { source, viewer };
}
