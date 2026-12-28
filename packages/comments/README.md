# @ottabase/comments

Threaded comment system for Ottabase apps with polymorphic targeting, reactions, and moderation.

## Features

- **Polymorphic targeting** — attach comments to any entity type (post, page, todo, etc.)
- **Threaded replies** — self-referencing parent/child with depth tracking
- **Emoji reactions** — normalized per-user rows in `comment_reactions`, enriched back into an aggregated map
- **Moderation** — flag, hide, soft-delete, and restore actions
- **Anonymous (guest) comments**: a display name, an optional private email, held for a moderator
- **OttaORM fat model** — all logic lives in the `Comment` model class
- **RLS-aware** — supports `organizationId` and `appId` for multi-tenant isolation

## Installation

```bash
pnpm add @ottabase/comments
```

Use `workspace:*` for internal workspace packages:

```json
{ "@ottabase/comments": "workspace:*" }
```

## Schema

| Column           | Type      | Description                                                 |
| ---------------- | --------- | ----------------------------------------------------------- |
| `id`             | text (PK) | Auto-generated UUID                                         |
| `body`           | text      | Comment content                                             |
| `targetType`     | text      | Entity type being commented on (e.g. `'post'`)              |
| `targetId`       | text      | ID of the entity being commented on                         |
| `parentId`       | text      | Parent comment ID (null = top-level)                        |
| `userId`         | text      | Author's user ID (null for an anonymous comment)            |
| `authorName`     | text      | Guest's display name (null for a signed-in author)          |
| `authorEmail`    | text      | Guest's optional email: `hidden`, never returned            |
| `status`         | text      | `active` \| `pending` \| `deleted` \| `flagged` \| `hidden` |
| `depth`          | integer   | Nesting depth (0 = top-level, 1 = reply, etc.)              |
| `appId`          | text      | Multi-app support                                           |
| `organizationId` | text      | Multi-tenant support                                        |
| `createdAt`      | integer   | Unix epoch ms                                               |
| `updatedAt`      | integer   | Unix epoch ms, auto-updated on save                         |

Reactions are stored separately in `comment_reactions` with `commentId`, `emoji`, `userId`, and `createdAt`. Comment
list responses enrich those rows into the familiar `reactions` map (`emoji` → user IDs); `reactions` is not a column on
`comments` and is not writable through generic CRUD.

## Usage

### Creating a comment

```typescript
import { Comment } from '@ottabase/comments';

const comment = await Comment.create({
    body: 'Great post!',
    targetType: 'post',
    targetId: 'post-abc-123',
    userId: 'user-xyz',
});
```

### Creating a reply

```typescript
const reply = await Comment.create({
    body: 'Totally agree!',
    targetType: 'post',
    targetId: 'post-abc-123',
    parentId: comment.get('id'),
    userId: 'user-456',
});
// depth is computed by Comment.create() from the parent (parent depth + 1); a supplied depth is ignored.
```

### Anonymous comments

A comment without a `userId` is a guest's. `Comment.create()` requires an `authorName` (control characters and runs of
whitespace collapsed, up to `COMMENT_AUTHOR_NAME_MAX_LENGTH` = 80), accepts an optional `authorEmail`, and starts the
comment `pending`; a moderator publishes it with `restore()` (status `active`). A missing name or a malformed email
throws a 422 `DomainValidationError` with field errors. For a signed-in author both guest fields are dropped: the name
comes from the account.

```typescript
const guest = await Comment.create({
    body: 'Lovely write-up.',
    targetType: 'post',
    targetId: 'post-abc-123',
    authorName: 'Ada',
    authorEmail: 'ada@example.com', // optional; stored for the site owner, never returned by toJson()
});
guest.get('status'); // 'pending'
await guest.restore(); // moderator approves: 'active'
```

`authorEmail` is in the model's `hidden` list, so no API read returns it.

### Toggling reactions

```typescript
// Toggle — adds if absent, removes if present
await comment.toggleReaction('👍', 'user-xyz');

// The server returns the aggregated reactions map after a toggle.
// For explicit add/remove behavior, call toggleReaction only when your UI knows the desired current state.
```

### Moderation actions

```typescript
await comment.flag(); // status → 'flagged'
await comment.hide(); // status → 'hidden'
await comment.softDelete(); // status → 'deleted', body → '[deleted]'
await comment.restore(); // status → 'active' (also publishes a pending comment)
```

otta-web's post page reads active comments only. A reply whose parent is not in that list (deleted, hidden, whatever the
reason) is drawn at the top level under a "This comment is not shown" line, with its own replies below it, so no reply
drops out of the thread with the comment it answered. The count above the thread is of active comments.

### Moderation before a comment is stored

A member's comment goes live at once; only a guest's waits. To catch spam and abuse from signed-in accounts, register a
moderator: `Comment.create()` shows it every comment that would start `active` by default, and a hold starts that
comment `pending` in the queue, exactly like a guest's. A guest comment is never sent (it already waits for a person),
and neither is one whose caller passes a `status` itself (a seed or an import has decided).

```typescript
import { configureComments, type CommentModerator } from '@ottabase/comments/moderation';

const noLinksFromNewcomers: CommentModerator = (comment) =>
    /https?:\/\//.test(comment.body) ? { hold: true, reason: 'link' } : null; // null: no opinion

configureComments({ moderator: noLinksFromNewcomers }); // per request or once, like registerConnection
```

- A moderator can only make a comment wait. It cannot publish, reject or change one.
- A moderator that throws, takes longer than `moderationTimeoutMs` (default 4000) or returns null changes nothing: the
  comment is stored as it would have been. A failure is logged by error name only.
- It is told the body, the target, the parent and the organization. Never the author's id or email.
- A hold logs one `comments.held` event with the reason and the target, not the text.
- `@ottabase/comments/moderation` imports no model, so the host can configure it before the ORM is ready.

`createDecisionModerator` builds a moderator over a decision model: one that answers yes/no questions with a
probability, such as Cloudflare's Clef 2 (`AiClient.decide` in `@ottabase/cf/ai`). The package makes no model call; the
host supplies `decide`. It asks two questions by default (`spam`, `abuse`) and holds at 0.8 or above.

```typescript
import {
    configureComments,
    createDecisionModerator,
    DEFAULT_COMMENT_MODERATION_QUESTIONS,
    type CommentDecide,
} from '@ottabase/comments/moderation';
import { createAiClient } from '@ottabase/cf/ai';

export function configureCommentModeration(env: { OBCF_AI: Ai }): void {
    // In an app whose env types are generated by wrangler, pass `env.OBCF_AI as never`: same binding, other typing.
    const ai = createAiClient({ ai: env.OBCF_AI });
    // Probability of yes per question id, or null when the model was not asked or failed.
    const decide: CommentDecide = async (state, questions) => {
        const decided = await ai.decide(state, questions);
        if (!decided.success) return null;
        return Object.fromEntries(
            Object.entries(decided.data.answers).flatMap(([id, a]) => (a.type === 'noul' ? [[id, a.noul]] : [])),
        );
    };
    configureComments({
        moderator: createDecisionModerator({
            decide,
            questions: {
                ...DEFAULT_COMMENT_MODERATION_QUESTIONS,
                // A house rule, with its own threshold.
                spoiler: { instructions: 'Does this comment reveal the ending or a major plot turn?', holdAt: 0.7 },
            },
            // What the comment is about, for questions that need it. Null adds nothing.
            context: async (comment) => (comment.targetType === 'film' ? { film: comment.targetId } : null),
        }),
    });
}
```

The comment travels in the model's `state` and never in a question, so a commenter cannot write instructions. The
thresholds are yours to set: try the questions on comments you have already approved and hidden before trusting them.

otta-web ships this as `worker/lib/comment-moderation.ts`, off by default. Set `COMMENTS_AI_MODERATION=true` (it needs
the `OBCF_AI` and `OBCF_KV` bindings) and a member's comment is checked by Clef 2 before it goes live. The call is
billed to the app's Cloudflare account, so it runs inside a budget of `COMMENTS_AI_MODERATION_PER_MINUTE` calls across
the app (default 30). Past the budget the model is not called and members' comments wait for a person until the next
minute, so one account cannot use it up and then post unchecked. Without KV, or when the model fails, comments go ahead
as if this were off. It has unit tests against Cloudflare's published request and response shapes and has not yet been
run against the live model.

### Querying via CRUD API

```bash
GET /api/ottaorm/comments?where={"targetType":"post","targetId":"post-abc-123"}
GET /api/ottaorm/comments?where={"targetType":"post","targetId":"post-abc-123","status":"active"}
GET /api/ottaorm/comments?where={"parentId":"comment-id-123"}
# A moderator's queue: no target, every pending comment in their scope
GET /api/ottaorm/comments?where={"status":"pending"}&orderBy=createdAt&orderDirection=asc
```

> **Note:** The route handler in `worker/routes/ottaorm-crud.ts` enforces these rules:
>
> 1. **`userId` / `organizationId` / `appId`** are always overwritten on POST: the user from the session, the
>    organization from the target post, the app from server config, so clients cannot impersonate other users or cross
>    tenants.
> 2. **Reactions** are not directly writable via PATCH. Send `_reaction: "<emoji>"` instead; the server calls
>    `comment.toggleReaction(emoji, userId)`, scoping the change to the authenticated user only. Sending a raw
>    `reactions` map in a PATCH body is refused, as the field is not writable. The response includes the aggregated map
>    even though it is not persisted on the comment row. Only the six reactions in `DEFAULT_REACTIONS` are accepted;
>    anything else gets 400 `VALIDATION_ERROR`. Reacting to a deleted comment gets 409 `COMMENT_DELETED`.
> 3. **Anonymous POST** (no session, no API key) is a public form: a per-IP rate limit (`comments:create:<ip>`), then
>    Turnstile with the action `comment` (header `X-Turnstile-Token`; 403 `TURNSTILE_FAILED` without a valid one, 503
>    `TURNSTILE_UNAVAILABLE` when Cloudflare cannot be reached). Bot checks run only when the app sets both
>    `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Signed-in commenters skip both.
> 4. **The post decides**: a post with `allowComments: false` refuses every comment (403 `COMMENTS_CLOSED`). A post that
>    allows comments accepts them from guests too; there is no separate "signed-in only" switch.
> 5. **Moderation**: `pending` and `hidden` comments are listed to moderators only (a platform admin, or
>    `comments:moderate` in the comment's org), whatever `status` the caller asks for. Anyone but the author and
>    moderators gets 404 when they read, edit or react to one, the same as for a comment that does not exist. They
>    cannot reply to one either: pass `canSeeUnpublished` to `validateReplyParent` to say who can. Only a moderator may
>    change a status, except an author deleting their own comment. `authorEmail` cannot be filtered, looked up (`field`)
>    or sorted on (400).
> 6. **A list names its target** (`targetType` + `targetId`, else 400), except a moderator's queue: a moderator of the
>    caller's own scope may list without a target and gets every comment in that scope, in the app. The scope is the
>    ambient one, from the org switcher: the active org (where they hold `comments:moderate`), or for a platform admin
>    in Platform scope the null org, which is the platform blog's.
> 7. **A password-protected post** shows and takes comments only for a reader who unlocked it: send the unlock route's
>    `unlockToken` (see `@ottabase/ottablog`, valid 2 hours) as `X-Post-Unlock`, on the list, on new comments and
>    replies, and when reading, editing or reacting to one comment by its id. Without a valid token for that post the
>    answer is 403 `POST_LOCKED`, and by id 404, the same as for a comment that does not exist. `useUpdate` cannot send
>    the header, so a page with reactions on such posts sends that request itself. The post's author, a comment
>    moderator and a post manager in its org (`posts:manage` or `org:admin`) read it without the password, so they need
>    no token. The comments of an **unpublished post** (draft, scheduled, archived) are for those people only: anyone
>    else gets 404, except for a comment of their own by its id.
>
> RLS: the package registers `TenantScoped(true)` for `comments` (`commentsPolicies()`): comments carry their target's
> organization, which is null for a platform blog post, and the route derives the context's organization from the target
> row, never from the caller.

### Moderation queue

otta-web's admin page `/admin/content/comments` (Content > Comments, org admins) is the queue: pending comments oldest
first, a Hidden filter, and Approve (`status: 'active'`), Hide (`'hidden'`) and Delete (`'deleted'`, the soft delete)
through `PATCH /api/ottaorm/comments/:id`. It lists without a target (rule 6), so it shows whatever scope the org
switcher selects, and resolves the titles of a page's posts in one `GET /api/ottaorm/posts?where={"id":{"$in":[...]}}`.

### Client hooks

```typescript
// src/hooks/commentHooks.ts
import { type CommentRecord, type ReactionsMap } from '@ottabase/comments';
import { createModelHooks } from '@ottabase/ottaorm/client';

/** User data attached by the server-side enrichment in ottaorm-crud.ts */
export interface CommentUser {
    id: string;
    name: string | null;
    image: string | null;
    createdAt: number;
}

/** Comment row enriched by GET responses */
export type CommentType = CommentRecord & {
    _user?: CommentUser | null;
    reactions?: ReactionsMap; // Aggregated on GET; absent on a raw create result
};

export const {
    useList: useComments,
    useDetail: useComment,
    useCreate: useCreateComment,
    useUpdate: useUpdateComment,
    useDelete: useDeleteComment,
} = createModelHooks<CommentType>({ entityName: 'comments' });

// Usage in a component:
const { data: comments } = useComments({
    where: { targetType: 'post', targetId: 'post-abc-123', status: 'active' },
});

// Each comment has `_user` with { id, name, image, createdAt } for avatar rendering
comments?.forEach((c) => console.log(c._user?.name));
```

### User enrichment

When fetching comments via `GET /api/ottaorm/comments`, the CRUD route handler automatically enriches each comment with
the author's `name`, `image`, and `createdAt` from the User model. The enriched data is available under the `_user`
property.

This enables rendering user avatars and "member since" tooltips without extra API calls. The enrichment is a batch
lookup (`User.whereIn`) — one query regardless of how many unique authors appear in the result set.

If the User lookup fails, comments are returned normally with `_user: null`.

## App Integration

When integrating into an app:

1. **`ottabase/packages.ts`** — list `createCommentsPackage()`. Its manifest carries both tables and both models;
   reaction CRUD remains disabled and reactions are mutated through `Comment.toggleReaction`
2. **`ottabase/db/schema.ts`** — statically export both tables so Drizzle Kit sees them, for example:
   `export { commentsTable, commentReactionsTable } from '@ottabase/comments/schema'`

Then run migrations:

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

## Demo Page

The template app includes a demo at `/demo/comments` with two modes:

- **In-memory** (default) — local state with mock users/comments; works offline, no database required
- **Database**: reads and writes to the actual D1 database via the CRUD API. Its `demo` target is public, like a
  platform blog post: one thread for every visitor, in the null org. A signed-out visitor posts as a guest (a name and
  the `comment` Turnstile check) and is told the comment waits for approval; it then sits in the Platform scope queue.

Both modes use the same `CommentThread` renderer which supports:

- **User avatars** — rendered from `_user.name`/`_user.image` with initials fallback and "member since" tooltip
- **Load-more for root comments** — initially shows 5 root comments, click to load more
- **Load-more for nested replies** — initially shows 3 replies per parent, click to expand
- **Reaction toggling** — per-user emoji reactions
- **Inline reply form** — reply to any comment up to depth 3
- **Moderation actions** — flag, hide, soft-delete

## Types

| Type                             | Description                                                   |
| -------------------------------- | ------------------------------------------------------------- |
| `CommentRecord`                  | Full row type inferred from `commentsTable`                   |
| `NewCommentRecord`               | Insert type for creating new comments                         |
| `CommentReactionRecord`          | Row type inferred from `commentReactionsTable`                |
| `NewCommentReactionRecord`       | Insert type for reaction rows                                 |
| `CommentStatus`                  | `'active' \| 'pending' \| 'deleted' \| 'flagged' \| 'hidden'` |
| `UNPUBLISHED_COMMENT_STATUSES`   | `['pending', 'hidden']`: listed to moderators only            |
| `COMMENT_AUTHOR_NAME_MAX_LENGTH` | `80`, the longest guest display name                          |
| `CommentModerator`               | `(comment) => { hold: true, reason } \| null`, sync or async  |
| `CommentDecide`                  | The host's model call behind `createDecisionModerator`        |
| `ReactionsMap`                   | `Record<string, string[]>`: emoji → user IDs                  |
| `DefaultReaction`                | Union of the 6 built-in emoji strings                         |
| `CreateCommentParams`            | Parameters for creating a comment                             |
| `ListCommentsParams`             | Parameters for listing comments on a target                   |
| `DEFAULT_REACTIONS`              | `['👍', '👎', '❤️', '😂', '😮', '😢']`                        |
