/**
 * The comments on one thing: a blog post, the demo page, anything with a type and an id. Signed-in people and guests
 * write, reply three levels deep and (signed in) react; authors edit and delete their own; moderators decide in place.
 *
 *     <Conversation targetType="post" targetId={post.id} authorId={post.authorId} headers={unlockHeaders} />
 *
 * Do not mount it where comments are closed or the thing is still locked. A thing that was unlocked can lock again
 * while the page is open (the proof lasts two hours, and a new password ends it): give `lockedNotice` the form that
 * asks again, and it is shown above the thread, which stays as it is, words half written included.
 */
import { useMemo, type ReactNode } from 'react';
import { ConversationView } from './ConversationView';
import { useServerConversation, type ServerConversationOptions } from './useServerConversation';

export interface ConversationProps extends ServerConversationOptions {
    /** The author of the thing being discussed: their comments carry an "Author" tag. */
    authorId?: string | null;
    /** Shown above the thread while the server says the reader has to unlock the thing again. */
    lockedNotice?: ReactNode;
    className?: string;
}

export function Conversation({ authorId, lockedNotice, className, ...options }: ConversationProps) {
    const { source, viewer } = useServerConversation({ ...options, asksAgain: Boolean(lockedNotice) });
    const asking = Boolean(lockedNotice && source.locked);
    // The notice says it: the thread does not say it a second time
    const shown = useMemo(() => (asking ? { ...source, error: null } : source), [asking, source]);
    return (
        <>
            {asking && lockedNotice}
            <ConversationView source={shown} viewer={viewer} authorId={authorId} className={className} />
        </>
    );
}
