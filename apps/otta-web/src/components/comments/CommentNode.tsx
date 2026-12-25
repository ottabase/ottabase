/**
 * One comment and everything that hangs from it. The line down the left is the conversation: it leaves the picture of the
 * person who was answered, bends into each answer, and lights up from the comment under the pointer back to the start
 * (see `lightPath`). Pressing the line folds what hangs from it.
 *
 * Memoised, with its own state for what is open, so a keystroke or a reaction elsewhere does not redraw the thread.
 */
import { initials } from '@/components/Person';
import { RelativeTime } from '@/components/RelativeTime';
import type { CommentType } from '@/hooks/commentHooks';
import type { DefaultReaction } from '@ottabase/comments/types';
import {
    Avatar,
    AvatarFallback,
    AvatarImage,
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    ShowMore,
    StatusChip,
    Tag,
    cn,
    toast,
} from '@ottabase/ui';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Check, Eye, EyeOff, Flag, Link2, MessageCircleReply, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Composer, type ComposerMemory } from './Composer';
import { Reactions } from './Reactions';
import {
    MAX_DEPTH,
    REPLIES_SHOWN,
    authorOf,
    countReplies,
    type ConversationViewer,
    type GuestAuthor,
    type SettableStatus,
    type Thread,
} from './thread';

/** What every node in the thread shares. The view keeps this object's identity steady. */
export interface ThreadContext {
    viewer: ConversationViewer;
    keep: ComposerMemory;
    botCheck: boolean;
    /** The author of the thing the comments are on, marked where they join in. */
    authorId?: string | null;
    names: Map<string, string>;
    reply: (
        parent: CommentType,
        body: string,
        guest: GuestAuthor | undefined,
        headers: Record<string, string>,
    ) => Promise<unknown>;
    edit: (id: string, body: string) => Promise<void>;
    react: (id: string, emoji: DefaultReaction) => Promise<void>;
    setStatus: (id: string, status: SettableStatus) => Promise<void>;
}

/** Past this the text folds: a long comment should not bury the next one. */
const BODY_HEIGHT = 288;

const HELD: Record<string, { label: string; tone: 'amber' | 'smoke' }> = {
    pending: { label: 'Waiting', tone: 'amber' },
    flagged: { label: 'Flagged', tone: 'amber' },
    hidden: { label: 'Hidden', tone: 'smoke' },
};

const says = (failure: unknown) =>
    (failure instanceof Error && failure.message) || 'That did not go through. Try again.';

/** The picture sizes, by depth: the lines are measured from them. */
export const PICTURE = {
    root: 'var(--thread-root,2.25rem)',
    reply: 'var(--thread-reply,1.75rem)',
};
const pictureAt = (depth: number) => (depth === 0 ? PICTURE.root : PICTURE.reply);

/** The bend from the line above into this row. `centre` is how far down the row's picture sits. */
export function Elbow({ parent, centre, dashed }: { parent: string; centre: string; dashed?: boolean }) {
    return (
        <span
            aria-hidden="true"
            data-elbow
            className={cn(
                'pointer-events-none absolute top-0 rounded-bl-xl border-b-2 border-l-2 border-border transition-colors duration-normal ease-theme data-[lit]:z-[1] data-[lit]:border-primary',
                dashed && 'border-dashed',
            )}
            style={{
                left: `calc(-1 * (${parent} / 2 + var(--thread-gap,0.75rem)) - 1px)`,
                width: `calc(${parent} / 2 + var(--thread-gap,0.75rem) - 4px)`,
                height: centre,
            }}
        />
    );
}

/** The line going on past this row to the next answer. */
export function Trunk({ parent }: { parent: string }) {
    return (
        <span
            aria-hidden="true"
            data-trunk
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-border transition-colors duration-normal ease-theme data-[lit]:z-[1] data-[lit]:bg-primary"
            style={{ left: `calc(-1 * (${parent} / 2 + var(--thread-gap,0.75rem)) - 1px)` }}
        />
    );
}

/** A row that hangs from `parent`: its bend, and the line onwards when something follows. */
export function Hung({
    parent,
    last,
    centre,
    dashed,
    className,
    children,
}: {
    parent: string;
    last: boolean;
    centre: string;
    dashed?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <li className={cn('relative', className)} data-comment-node="">
            {!last && <Trunk parent={parent} />}
            <Elbow parent={parent} centre={centre} dashed={dashed} />
            {children}
        </li>
    );
}

export interface CommentNodeProps {
    comment: CommentType;
    depth: number;
    /** Nothing follows it under the same parent, so the line ends in its bend. */
    last: boolean;
    replies: Thread['replies'];
    context: ThreadContext;
    /** The comment to draw attention to: one just posted, or the one the address names. */
    pointedAt: string | null;
}

export const CommentNode = memo(function CommentNode({
    comment,
    depth,
    last,
    replies,
    context,
    pointedAt,
}: CommentNodeProps) {
    const { viewer, keep, authorId } = context;
    const [replying, setReplying] = useState(false);
    const [editing, setEditing] = useState(false);
    const [folded, setFolded] = useState(false);
    const [showAll, setShowAll] = useState(false);
    // Undefined until first asked: a long thread should not carry a dialog per comment
    const [asking, setAsking] = useState<boolean>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const row = useRef<HTMLElement>(null);

    const children = replies.get(comment.id) ?? [];
    const pointedHere = pointedAt === comment.id;
    // Something new under a folded or shortened list opens it, or the reader would be pointed at nothing
    const pointedBelow = pointedAt !== null && children.some((child) => child.id === pointedAt);
    // Never a button for the sake of one reply: it would take the room the reply needs
    const shown =
        showAll || pointedBelow || children.length <= REPLIES_SHOWN + 1 ? children : children.slice(0, REPLIES_SHOWN);
    const more = children.length - shown.length;
    const isFolded = folded && !pointedBelow;

    useEffect(() => {
        if (!pointedHere || !row.current) return;
        row.current.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        const li = row.current.parentElement;
        if (!li?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        // The line reaches the new comment: drawn from above, then its words settle
        const elbow = li.querySelector<HTMLElement>(':scope > [data-elbow]');
        elbow?.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], {
            duration: 420,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
        const lit = 'hsl(var(--accent))';
        const plain = 'hsl(var(--accent) / 0)';
        row.current.animate(
            [
                { backgroundColor: lit, boxShadow: `0 0 0 8px ${lit}` },
                { backgroundColor: plain, boxShadow: `0 0 0 8px ${plain}` },
            ],
            { duration: 1800, easing: 'ease-in' },
        );
    }, [pointedHere]);

    const name = authorOf(comment);
    const isOwn = Boolean(viewer.id && comment.userId === viewer.id);
    const isModerator = viewer.canModerate(comment);
    const isDeleted = comment.status === 'deleted';
    const held = HELD[comment.status];
    // Only the person who wrote it sees a waiting comment without being a moderator
    const isMineWaiting = comment.status === 'pending' && !isModerator;
    const canReply = !isDeleted && !held && depth < MAX_DEPTH;
    const picture = pictureAt(depth);
    const since = comment._user?.createdAt
        ? `Member since ${formatDateForUser(comment._user.createdAt, 'date')}`
        : undefined;
    const hangs = children.length > 0 || replying;

    const run = async (work: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        } catch (failure) {
            setError(says(failure));
        } finally {
            setBusy(false);
        }
    };
    const copyLink = async () => {
        const url = `${window.location.origin}${window.location.pathname}${window.location.search}#comment-${comment.id}`;
        try {
            await navigator.clipboard.writeText(url);
            toast.success('Link copied');
        } catch {
            toast.error('Could not copy the link');
        }
    };

    const body = (
        <p
            className={cn(
                'whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed',
                held ? 'text-muted-foreground' : 'text-foreground',
            )}
        >
            {comment.body}
        </p>
    );

    const inside = (
        <>
            <article
                ref={row}
                data-comment={comment.id}
                aria-label={`Comment by ${name}`}
                className="relative flex gap-[var(--thread-gap,0.75rem)] rounded-lg"
            >
                <div className="flex shrink-0 flex-col items-center" style={{ width: picture }}>
                    <Avatar style={{ width: picture, height: picture }} title={since} aria-hidden="true">
                        {!isDeleted && comment._user?.image && <AvatarImage src={comment._user.image} alt="" />}
                        <AvatarFallback className={depth > 0 ? 'text-[0.625rem]' : undefined}>
                            {isDeleted ? '' : initials({ name })}
                        </AvatarFallback>
                    </Avatar>
                    {hangs && !isFolded && depth < MAX_DEPTH && (
                        <button
                            type="button"
                            data-stem
                            aria-label={`Fold the replies to ${name}`}
                            title="Fold the replies"
                            disabled={children.length === 0}
                            onClick={() => setFolded(true)}
                            className="group/stem mt-1.5 flex w-full flex-1 justify-center rounded-sm"
                        >
                            <span
                                data-stem-line
                                className="h-full w-0.5 bg-border transition-colors duration-normal ease-theme group-enabled/stem:group-hover/stem:bg-primary data-[lit]:bg-primary"
                            />
                        </button>
                    )}
                </div>

                <div className={cn('min-w-0 flex-1', depth === 0 ? 'pt-1.5' : 'pt-0.5', 'pb-1')}>
                    {isDeleted ? (
                        <p className="pb-3 text-sm text-muted-foreground">This comment was deleted</p>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                <span title={since} className="font-semibold">
                                    {name}
                                </span>
                                {isOwn ? <Tag>You</Tag> : authorId && comment.userId === authorId && <Tag>Author</Tag>}
                                {!comment.userId && isModerator && <Tag>Guest</Tag>}
                                {held && <StatusChip tone={held.tone}>{held.label}</StatusChip>}
                                <a
                                    href={`#comment-${comment.id}`}
                                    className="link-line rounded-sm text-[0.8125rem] text-muted-foreground"
                                >
                                    <RelativeTime value={comment.createdAt} />
                                </a>
                            </div>

                            {editing ? (
                                <Composer
                                    bare
                                    open
                                    className="mt-2 pb-3"
                                    draftKey={`edit:${comment.id}`}
                                    keep={keep}
                                    viewer={viewer}
                                    botCheck={false}
                                    label="Edit your comment"
                                    submitLabel="Save"
                                    initial={comment.body}
                                    onSubmit={async (text) => {
                                        await context.edit(comment.id, text);
                                        setEditing(false);
                                    }}
                                    onCancel={() => setEditing(false)}
                                />
                            ) : (
                                <>
                                    <div className="mt-1 max-w-[68ch]">
                                        {comment.body.length > 700 || comment.body.split('\n').length > 12 ? (
                                            <ShowMore maxHeight={BODY_HEIGHT} showLabel="Read all of it">
                                                {body}
                                            </ShowMore>
                                        ) : (
                                            body
                                        )}
                                    </div>

                                    {isMineWaiting && (
                                        <p className="mt-1.5 pb-3 text-sm text-warning-text">
                                            Only you see this. It joins the conversation once a moderator approves it.
                                        </p>
                                    )}

                                    {!isMineWaiting && (
                                        <div className="-ml-2 mt-1 flex flex-wrap items-center gap-1 pb-2">
                                            {held ? (
                                                <span className="flex items-center gap-2 py-1 pl-2">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        loading={busy}
                                                        onClick={() =>
                                                            void run(() => context.setStatus(comment.id, 'active'))
                                                        }
                                                    >
                                                        <Check className="draw-line" />
                                                        {comment.status === 'pending'
                                                            ? 'Approve'
                                                            : comment.status === 'hidden'
                                                              ? 'Show again'
                                                              : 'Keep it'}
                                                    </Button>
                                                    {comment.status !== 'hidden' && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            disabled={busy}
                                                            onClick={() =>
                                                                void run(() => context.setStatus(comment.id, 'hidden'))
                                                            }
                                                        >
                                                            <EyeOff className="draw-line" />
                                                            Hide
                                                        </Button>
                                                    )}
                                                </span>
                                            ) : (
                                                <>
                                                    {canReply && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            aria-expanded={replying}
                                                            className="px-2 text-muted-foreground"
                                                            onClick={() => {
                                                                setReplying((is) => !is);
                                                                setFolded(false);
                                                            }}
                                                        >
                                                            <MessageCircleReply className="draw-line" />
                                                            Reply
                                                        </Button>
                                                    )}
                                                    <Reactions
                                                        reactions={comment.reactions}
                                                        viewerId={viewer.id}
                                                        names={context.names}
                                                        onReact={(emoji) => {
                                                            setError(null);
                                                            context
                                                                .react(comment.id, emoji)
                                                                .catch((failure) => setError(says(failure)));
                                                        }}
                                                    />
                                                </>
                                            )}
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        aria-label={`More for the comment by ${name}`}
                                                        className="text-muted-foreground"
                                                    >
                                                        <MoreHorizontal />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="start" className="min-w-44">
                                                    <DropdownMenuItem onSelect={() => void copyLink()}>
                                                        <Link2 />
                                                        Copy link
                                                    </DropdownMenuItem>
                                                    {(isOwn || isModerator) && (
                                                        <DropdownMenuItem onSelect={() => setEditing(true)}>
                                                            <Pencil />
                                                            Edit
                                                        </DropdownMenuItem>
                                                    )}
                                                    {isModerator && !held && (
                                                        <>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem
                                                                onSelect={() =>
                                                                    void run(() =>
                                                                        context.setStatus(comment.id, 'flagged'),
                                                                    )
                                                                }
                                                            >
                                                                <Flag />
                                                                Flag for review
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem
                                                                onSelect={() =>
                                                                    void run(() =>
                                                                        context.setStatus(comment.id, 'hidden'),
                                                                    )
                                                                }
                                                            >
                                                                <EyeOff />
                                                                Hide
                                                            </DropdownMenuItem>
                                                        </>
                                                    )}
                                                    {(isOwn || isModerator) && (
                                                        <>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem
                                                                variant="destructive"
                                                                onSelect={() => setAsking(true)}
                                                            >
                                                                <Trash2 />
                                                                Delete
                                                            </DropdownMenuItem>
                                                        </>
                                                    )}
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </div>
                                    )}
                                    {error && (
                                        <p role="alert" className="pb-3 text-sm text-destructive-text">
                                            {error}
                                        </p>
                                    )}
                                </>
                            )}
                        </>
                    )}
                    {isFolded && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-2 mb-2 px-2 text-accent-foreground"
                            onClick={() => setFolded(false)}
                        >
                            <Eye className="draw-line" />
                            {plural(countReplies(replies, comment.id), 'reply', 'replies')}, folded
                        </Button>
                    )}
                </div>
            </article>

            {hangs && !isFolded && (
                <ol
                    className="relative"
                    style={
                        depth < MAX_DEPTH
                            ? ({ paddingLeft: `calc(${picture} + var(--thread-gap,0.75rem))` } as CSSProperties)
                            : undefined
                    }
                >
                    {replying && (
                        <Hung
                            parent={picture}
                            last={children.length === 0}
                            centre="calc(0.5rem + var(--thread-reply,1.75rem) / 2)"
                            dashed
                            className="pb-4 pt-2 [--composer-avatar:var(--thread-reply,1.75rem)]"
                        >
                            <Composer
                                open
                                draftKey={`reply:${comment.id}`}
                                keep={keep}
                                viewer={viewer}
                                botCheck={context.botCheck}
                                label={`Reply to ${name}`}
                                submitLabel="Post reply"
                                onSubmit={async (text, guest, headers) => {
                                    await context.reply(comment, text, guest, headers);
                                    setReplying(false);
                                }}
                                onCancel={() => setReplying(false)}
                            />
                        </Hung>
                    )}
                    {shown.map((child, index) => (
                        <CommentNode
                            key={child.id}
                            comment={child}
                            depth={depth + 1}
                            last={index === shown.length - 1 && more === 0}
                            replies={replies}
                            context={context}
                            pointedAt={pointedAt}
                        />
                    ))}
                    {more > 0 && (
                        <Hung parent={picture} last centre="1.25rem" className="py-1">
                            <Button
                                variant="ghost"
                                size="sm"
                                className="-ml-1 px-2 text-accent-foreground"
                                onClick={() => setShowAll(true)}
                            >
                                Show {plural(more, 'more reply', 'more replies')}
                            </Button>
                        </Hung>
                    )}
                </ol>
            )}

            {asking !== undefined && (
                <ConfirmDialog
                    open={asking}
                    onOpenChange={setAsking}
                    tone="destructive"
                    title={isOwn ? 'Delete your comment?' : `Delete the comment by ${name}?`}
                    description={
                        children.length > 0
                            ? 'The text and its reactions go for good. The replies to it stay.'
                            : 'The text and its reactions go for good.'
                    }
                    confirmLabel="Delete"
                    onConfirm={() => void run(() => context.setStatus(comment.id, 'deleted'))}
                />
            )}
        </>
    );

    const anchor = { id: `comment-${comment.id}`, 'data-comment-node': '' };
    if (depth === 0) {
        return (
            <li {...anchor} className="relative scroll-mt-[calc(var(--header-h,4rem)+1rem)] pt-6 first:pt-0">
                {inside}
            </li>
        );
    }
    const parent = pictureAt(depth - 1);
    return (
        <li {...anchor} className="relative scroll-mt-[calc(var(--header-h,4rem)+1rem)] pt-2">
            {depth <= MAX_DEPTH && (
                <>
                    {!last && <Trunk parent={parent} />}
                    <Elbow parent={parent} centre={`calc(0.5rem + ${picture} / 2)`} dashed={Boolean(held)} />
                </>
            )}
            {inside}
        </li>
    );
});

export function plural(count: number, one: string, many: string): string {
    return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/**
 * Lights the line from the comment under the pointer back to where the thread began: its own bend, the line past the
 * answers before it, and the stem it all leaves from. Straight on the elements, because it follows the pointer and nothing
 * else on the page depends on it.
 */
export function lightPath(host: HTMLElement, target: Element | null): void {
    for (const lit of host.querySelectorAll('[data-lit]')) lit.removeAttribute('data-lit');
    let node = target?.closest('[data-comment-node]') ?? null;
    while (node && host.contains(node)) {
        const list = node.parentElement;
        const above = list?.closest('[data-comment-node]') ?? null;
        if (!above || !host.contains(above)) return;
        node.querySelector(':scope > [data-elbow]')?.setAttribute('data-lit', '');
        for (let before = node.previousElementSibling; before; before = before.previousElementSibling) {
            before.querySelector(':scope > [data-trunk]')?.setAttribute('data-lit', '');
        }
        above.querySelector(':scope > [data-comment] [data-stem-line]')?.setAttribute('data-lit', '');
        node = above;
    }
}
