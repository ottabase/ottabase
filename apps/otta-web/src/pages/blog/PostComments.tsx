import { Conversation } from '@/components/comments';
import { useMemo, type ReactNode } from 'react';

/** The conversation under a post. `unlockToken` proves this reader unlocked a protected one. */
export function PostComments({
    postId,
    unlockToken,
    authorId,
    askAgain,
}: {
    postId: string;
    unlockToken?: string;
    authorId?: string | null;
    /** The form that asks for the post's password again, for when the unlock ends while the page is open. */
    askAgain?: ReactNode;
}) {
    const headers = useMemo(() => (unlockToken ? { 'X-Post-Unlock': unlockToken } : undefined), [unlockToken]);
    return (
        <Conversation
            targetType="post"
            targetId={postId}
            authorId={authorId}
            headers={headers}
            // Only a reader who had opened the post is asked again: without a proof there is nothing that ended
            lockedNotice={unlockToken ? askAgain : undefined}
            className="mt-12 border-t pt-8"
        />
    );
}
