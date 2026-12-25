/**
 * The comments on one thing: a blog post, the demo page, anything with a type and an id. Signed-in people and guests
 * write, reply three levels deep and (signed in) react; authors edit and delete their own; moderators decide in place.
 *
 *     <Conversation targetType="post" targetId={post.id} authorId={post.authorId} headers={unlockHeaders} />
 *
 * Do not mount it where comments are closed or the thing is still locked.
 */
import { ConversationView } from './ConversationView';
import { useServerConversation, type ServerConversationOptions } from './useServerConversation';

export interface ConversationProps extends ServerConversationOptions {
    /** The author of the thing being discussed: their comments carry an "Author" tag. */
    authorId?: string | null;
    className?: string;
}

export function Conversation({ authorId, className, ...options }: ConversationProps) {
    const { source, viewer } = useServerConversation(options);
    return <ConversationView source={source} viewer={viewer} authorId={authorId} className={className} />;
}
