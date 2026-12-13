// Comments: tables and models from the package; the API is the generic OttaORM CRUD route.
// Moderation by a model before a comment goes live is worker/lib/comment-moderation.ts.
import { createCommentsPackage } from '@ottabase/comments';

export const commentsPackage = createCommentsPackage<CloudflareEnv>({
    env: {
        optional: [
            {
                key: 'COMMENTS_AI_MODERATION',
                secret: false,
                description:
                    '"true" holds a member\'s comment for review when Workers AI is confident it is spam or abuse.',
            },
            {
                key: 'COMMENTS_AI_MODERATION_PER_MINUTE',
                secret: false,
                description: 'Most moderation calls a minute across the app (default 30).',
            },
        ],
    },
});
