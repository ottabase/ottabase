import { Conversation } from '@/components/comments';
import { useMemo } from 'react';

/** The conversation under a post. `unlockToken` proves this reader unlocked a protected one. */
export function PostComments({
    postId,
    unlockToken,
    authorId,
}: {
    postId: string;
    unlockToken?: string;
    authorId?: string | null;
}) {
    const headers = useMemo(() => (unlockToken ? { 'X-Post-Unlock': unlockToken } : undefined), [unlockToken]);
    return (
        <Conversation
            targetType="post"
            targetId={postId}
            authorId={authorId}
            headers={headers}
            className="mt-12 border-t pt-8"
        />
    );
}
