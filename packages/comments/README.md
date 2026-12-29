# @ottabase/comments

This package lets people comment on anything in your app: a post, a page, a task. It gives you threads, reactions, guest
comments that wait for approval, and a place for your own spam check. Use it when readers should talk to you or to each
other.

It holds the data and the rules. The web app has the screens: the thread under a blog post, and the queue for moderators
at `/admin/content/comments`. Try both at `/demo/comments`.

```typescript
import { Comment } from '@ottabase/comments';

const comment = await Comment.create({
    body: 'Great post!',
    targetType: 'post',
    targetId: 'post-abc-123',
    userId: 'user-xyz',
});

const reply = await Comment.create({
    body: 'I agree',
    targetType: 'post',
    targetId: 'post-abc-123',
    parentId: comment.get('id'),
    userId: 'user-456',
});
```

```bash
pnpm otta add comments my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) adds the dependency, the line in the package list and the two
tables. Then [run the migrations](../kernel/README.md#install-packages-in-an-app). otta-web and the `blog` preset have
it already, under their posts.

## Show and add comments in a page

Comments go through the same API as other models, so the usual hooks work:

```typescript
import { type CommentRecord, type ReactionsMap } from '@ottabase/comments';
import { createModelHooks } from '@ottabase/ottaorm/client';

type CommentRow = CommentRecord & {
    _user?: { id: string; name: string | null; image: string | null; createdAt: number } | null;
    reactions?: ReactionsMap;
};

export const comments = createModelHooks<CommentRow>({ entityName: 'comments' });
```

```typescript
const { data = [] } = comments.useList({
    where: { targetType: 'post', targetId: post.id, status: 'active' },
    orderBy: 'createdAt',
    limit: 100,
});
const create = comments.useCreate();
create.mutate({ body: 'Lovely', targetType: 'post', targetId: post.id });
```

- Each comment comes with its author in `_user` and its reactions, so you need no second request.
- **Name the target in every list.** Without `targetType` and `targetId` the answer is 400, except for a moderator, who
  gets every comment of the organization.
- The server decides who wrote a comment, in which organization, and how deep it is. What the page sends for those is
  ignored.
- To react, `PATCH` the comment with `{ "_reaction": "👍" }`. Sending the same one again takes it back. The six choices
  are in `DEFAULT_REACTIONS`.
- An answer whose parent is no longer shown should still be shown. The web app puts it at the top level with a note.

## Comment on something of your own

`targetType` is any word you like. What the API allows depends on it:

| Target        | Who can comment                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `post`        | Everyone, guests included, unless the post has `allowComments` off. The comment belongs to the post's organization |
| Anything else | People who are signed in, in their active organization                                                             |

For other types the API does not check that the thing exists or that the person may see it. If that matters, add your
type to `resolveCommentSecurityContext` in `apps/otta-web/worker/routes/ottaorm-crud.ts`.

A post with a password shows and takes comments only for readers who unlocked it. Send the token from the unlock route
as `X-Post-Unlock`: on the list, on new comments and replies, and when reading, editing or reacting to one comment by
its id. Without it the answer is 403 `POST_LOCKED`, and 404 for one comment by its id. `useUpdate` sends it when you
pass it: `mutate({ id, data, headers })`. The token lasts two hours and ends when the post's password changes, so a page
that stays open asks for the password again on `POST_LOCKED`. [`@ottabase/ottablog`](../ottablog/README.md) explains
where the token comes from.

The comments of a post that is not published (a draft, scheduled or archived) answer 404. The post's author, a comment
moderator and a post manager of its organization reach both kinds without a token, and everyone reaches a comment of
their own by its id.

## Let guests comment

A comment without a `userId` is a guest's. It needs an `authorName`, may have an `authorEmail`, and waits as `pending`
until a moderator approves it.

```typescript
import { Comment } from '@ottabase/comments';

const guest = await Comment.create({
    body: 'Lovely write-up.',
    targetType: 'post',
    targetId: 'post-abc-123',
    authorName: 'Ada',
    authorEmail: 'ada@example.com',
});
await guest.restore(); // approve it
```

The email is for you alone: no API answer has it, and nobody can search or sort by it. Guests are limited by IP address,
and pass a bot check when Turnstile is set up. In the form, use `useTurnstile('comment')` from
[`@ottabase/ui`](../ui/README.md#keep-bots-out-of-a-public-form).

## Moderate

| Method         | Status afterwards | Who sees it then                                                       |
| -------------- | ----------------- | ---------------------------------------------------------------------- |
| `restore()`    | `active`          | Everyone. This also approves a waiting comment                         |
| `flag()`       | `flagged`         | Everyone who asks the API for it. The web app shows only `active` ones |
| `hide()`       | `hidden`          | Moderators. Its author can still open it, but not find it in a list    |
| `softDelete()` | `deleted`         | The text is replaced by `[deleted]`, so answers keep their place       |

Over the API, `PATCH` the `status`. Moderators are platform admins, and people with `comments:moderate` in the comment's
organization. Authors can edit and delete their own comments. `DELETE` is refused, because it would leave the answers
without a parent.

## Check comments before they appear

Comments of people who are signed in appear at once. To hold back spam, register a check. It sees each comment before it
is stored, and can make it wait like a guest's.

```typescript
import { configureComments, type CommentModerator } from '@ottabase/comments/moderation';

const noLinks: CommentModerator = (comment) =>
    /https?:\/\//.test(comment.body) ? { hold: true, reason: 'link' } : null;

configureComments({ moderator: noLinks });
```

- It can only hold a comment. It cannot reject or change one.
- If it throws, or takes longer than `moderationTimeoutMs` (4 seconds by default), the comment goes ahead.
- It gets the text, the target, the parent and the organization, never the author.
- Guest comments are not sent to it, nor is a comment created with a `status`.

### Let a model check

The web app can ask an AI model whether a comment is spam or abuse. It is off by default. Set
`COMMENTS_AI_MODERATION=true`; it needs the `OBCF_AI` and `OBCF_KV` bindings, and your Cloudflare account pays for the
calls. `COMMENTS_AI_MODERATION_PER_MINUTE` limits them, 30 by default. Above that, comments wait for a person. If the
model fails, they appear as usual.

> [!NOTE]
>
> This has been tested against Cloudflare's published answers, and not yet against the live model.

To ask your own questions, build the check yourself:

```typescript
import {
    configureComments,
    createDecisionModerator,
    DEFAULT_COMMENT_MODERATION_QUESTIONS,
    type CommentDecide,
} from '@ottabase/comments/moderation';

// Returns how likely "yes" is for each question, from 0 to 1, or null when there is no answer.
export function askModel(decide: CommentDecide) {
    configureComments({
        moderator: createDecisionModerator({
            decide,
            questions: {
                ...DEFAULT_COMMENT_MODERATION_QUESTIONS, // spam and abuse
                spoiler: { instructions: 'Does this comment give away the ending?', holdAt: 0.7 },
            },
        }),
    });
}
```

A comment is held at 0.8 or more, or at the question's own `holdAt`. The comment travels as data and never as part of a
question, so nobody can write instructions in it. `apps/otta-web/worker/lib/comment-moderation.ts` shows `decide` with
`AiClient.decide` from [`@ottabase/cf`](../cf/README.md). Try your questions on comments you have already judged before
you trust them.

## Reference

| Column in `comments`        | What it holds                                                              |
| --------------------------- | -------------------------------------------------------------------------- |
| `body`                      | The text, up to 10,000 characters                                          |
| `targetType`, `targetId`    | What it is about                                                           |
| `parentId`, `depth`         | The comment it answers, and how deep it is. `create()` works out the depth |
| `userId`                    | The author, or `null` for a guest                                          |
| `authorName`, `authorEmail` | A guest's name, up to 80 characters, and email                             |
| `status`                    | `active`, `pending`, `flagged`, `hidden` or `deleted`                      |
| `appId`, `organizationId`   | Whose it is                                                                |

Reactions are rows of their own in `comment_reactions`, with `commentId`, `emoji` and `userId`. In code, use
`comment.toggleReaction('👍', userId)`.

| Answer                  | Status | When                                                                |
| ----------------------- | ------ | ------------------------------------------------------------------- |
| `VALIDATION_ERROR`      | 400    | No target, a parent from another target, or an unknown reaction     |
| `TURNSTILE_FAILED`      | 403    | A guest did not pass the bot check                                  |
| `COMMENTS_CLOSED`       | 403    | The post does not take comments                                     |
| `POST_LOCKED`           | 403    | The post has a password, and the reader has not unlocked it         |
| `NOT_FOUND`             | 404    | It does not exist, or it is waiting or hidden and not theirs to see |
| `COMMENT_DELETED`       | 409    | A reaction to a deleted comment                                     |
| `TURNSTILE_UNAVAILABLE` | 503    | Cloudflare could not be reached for the bot check                   |

`CommentRecord`, `CommentStatus`, `ReactionsMap` and the other types come from the root. `@ottabase/comments/moderation`
and `@ottabase/comments/types` load no database code.
