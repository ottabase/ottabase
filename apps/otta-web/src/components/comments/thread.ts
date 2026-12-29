/**
 * The shape of a conversation, without any drawing: who may do what, what hangs under what, and what a source of comments
 * has to be able to do. `ConversationView` draws it; `useServerConversation` and the demo's in-memory thread feed it.
 */
import type { CommentType } from '@/hooks/commentHooks';
import type { DefaultReaction } from '@ottabase/comments/types';
import { hasGrantedPermission } from '@ottabase/utils/permissions';

/** Replies nest this deep; the deepest comments take no reply of their own. */
export const MAX_DEPTH = 3;
/** Replies shown under one comment before the rest fold away. */
export const REPLIES_SHOWN = 3;

export type SettableStatus = 'active' | 'flagged' | 'hidden' | 'deleted';

export interface GuestAuthor {
    name: string;
    email: string;
}

export interface NewComment {
    body: string;
    parentId?: string;
    /** Set for a signed-out commenter. */
    guest?: GuestAuthor;
}

/** Who is reading. `canModerate` is asked per comment: moderation belongs to the comment's own organization. */
export interface ConversationViewer {
    id: string | null;
    name?: string | null;
    image?: string | null;
    canModerate: (comment: Pick<CommentType, 'organizationId'>) => boolean;
}

/** Where the comments come from and where changes go. Every write rejects with an Error a person can read. */
export interface ConversationSource {
    comments: CommentType[];
    /** How many there are in all, loaded or not. */
    total: number;
    isLoading: boolean;
    isFetching?: boolean;
    error?: string | null;
    /** The server says this reader has to unlock the thing first: the proof they sent is over, or they sent none. */
    locked?: boolean;
    retry?: () => void;
    hasMore?: boolean;
    loadMore?: () => void;
    /** `headers` carry the bot check's token. Resolves to what was stored: its status says if it waits for a moderator. */
    post: (comment: NewComment, headers: Record<string, string>) => Promise<CommentType>;
    edit: (id: string, body: string) => Promise<void>;
    react: (id: string, emoji: DefaultReaction) => Promise<void>;
    setStatus: (id: string, status: SettableStatus) => Promise<void>;
}

/** The parts of the session's user the rule reads. */
export interface MaybeModerator {
    platformAdmin?: unknown;
    permissions?: unknown;
    organizationId?: unknown;
}

/** The server's rule (`canModerateComments` in ottaorm-crud), mirrored so the page offers only what it would accept. */
export function canModerateIn(user: MaybeModerator | null | undefined, organizationId: unknown): boolean {
    if (!user) return false;
    if (user.platformAdmin === true) return true;
    if (!user.organizationId || user.organizationId !== organizationId) return false;
    return hasGrantedPermission(user.permissions as string[] | undefined, 'comments:moderate');
}

/** The name a comment is signed with. */
export function authorOf(comment: Pick<CommentType, '_user' | 'authorName'>): string {
    return comment._user?.name || comment.authorName || 'Anonymous';
}

/** A top-level entry: a comment without a parent, or the place of a parent that is not in the list. */
export type ThreadRoot = { kind: 'comment'; comment: CommentType } | { kind: 'missing'; parentId: string };

export interface Thread {
    roots: ThreadRoot[];
    replies: Map<string, CommentType[]>;
}

/**
 * The thread in list order: each comment without a parent, and, for a reply whose parent is not in the list (deleted,
 * hidden, whatever the reason), a "not shown" entry in the parent's place where its first such reply falls. The replies
 * are drawn under that entry, so none drops out of the conversation with the comment it answered.
 *
 * The list is read oldest first from the start, and a reply is newer than its parent, so a parent is almost always loaded
 * before its replies. Only a parent and reply stored in the same millisecond can fall on either side of a page break; the
 * reply then sits under the "not shown" line until the next page brings the parent, and moves under it.
 */
export function buildThread(comments: CommentType[]): Thread {
    const ids = new Set(comments.map((comment) => comment.id));
    const roots: ThreadRoot[] = [];
    const replies = new Map<string, CommentType[]>();
    const placedMissing = new Set<string>();
    for (const comment of comments) {
        const parentId = comment.parentId ?? null;
        if (parentId === null) {
            roots.push({ kind: 'comment', comment });
            continue;
        }
        const siblings = replies.get(parentId);
        if (siblings) siblings.push(comment);
        else replies.set(parentId, [comment]);
        if (!ids.has(parentId) && !placedMissing.has(parentId)) {
            placedMissing.add(parentId);
            roots.push({ kind: 'missing', parentId });
        }
    }
    return { roots, replies };
}

/** Everything under a comment, however deep: what a folded thread says it holds. */
export function countReplies(replies: Thread['replies'], id: string): number {
    let count = 0;
    for (const reply of replies.get(id) ?? []) count += 1 + countReplies(replies, reply.id);
    return count;
}

/** Several lists as one, oldest first, each comment once (the first list that has it wins). */
export function mergeComments(...lists: CommentType[][]): CommentType[] {
    const byId = new Map<string, CommentType>();
    for (const list of lists) for (const comment of list) if (!byId.has(comment.id)) byId.set(comment.id, comment);
    return [...byId.values()].sort((a, b) => timeOf(a) - timeOf(b));
}

function timeOf(comment: CommentType): number {
    return new Date(comment.createdAt).getTime();
}

/** The reactions map with one person's reaction flipped, and no empty entries left behind. */
export function toggledReaction(
    reactions: CommentType['reactions'],
    emoji: string,
    userId: string,
): NonNullable<CommentType['reactions']> {
    const next = { ...(reactions ?? {}) };
    const people = next[emoji] ?? [];
    const rest = people.filter((id) => id !== userId);
    if (rest.length === people.length) next[emoji] = [...people, userId];
    else if (rest.length > 0) next[emoji] = rest;
    else delete next[emoji];
    return next;
}

/** "You, Mara Quillon and 3 others", from the people whose names the conversation knows. */
export function whoReacted(people: string[], names: Map<string, string>, viewerId: string | null): string {
    const known = people
        .filter((id) => id !== viewerId && names.has(id))
        .slice(0, 3)
        .map((id) => names.get(id) as string);
    const said = [...(viewerId && people.includes(viewerId) ? ['You'] : []), ...known];
    const others = people.length - said.length;
    if (said.length === 0) return others === 1 ? '1 person' : `${others} people`;
    if (others > 0) return `${said.join(', ')} and ${others} ${others === 1 ? 'other' : 'others'}`;
    return said.length === 1 ? said[0] : `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}`;
}
