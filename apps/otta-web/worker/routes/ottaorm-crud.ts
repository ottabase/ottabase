import { getSession } from '@ottabase/auth/backend';
import { hashPassword } from '@ottabase/auth/backend'; // otta:only ottablog
import { Comment, CommentReaction, UNPUBLISHED_COMMENT_STATUSES } from '@ottabase/comments'; // otta:only comments
import { createD1Driver } from '@ottabase/db/drizzle-d1';
// otta:begin ottablog
import {
    ContentValidationError,
    mayPublishInMode,
    Post,
    PostCategory,
    PostCategoryLink,
    PostTag,
    PostTagLink,
    PostVersion,
    validatePostWrite,
    verifyUnlockToken,
} from '@ottabase/ottablog';
import { globalRLS, RLSError } from '@ottabase/ottaorm';
import { getOttabaseConfig } from '../../ottabase/config.loader';
// otta:end ottablog
import {
    executeSecureCrudRequest,
    parseCrudRequest,
    registerConnection,
    type CrudResponse, // otta:only ottablog
    type PrepareAuthorizedMutation, // otta:only ottablog
    type SecurityContext,
} from '@ottabase/ottaorm';
import { Organization, OrganizationMember, UserGroupMember } from '@ottabase/ottaorm/models';
import { User } from '@ottabase/ottaorm/models'; // otta:only comments
import { ServiceError } from '@ottabase/utils/http-errors'; // otta:only mcp
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import type { FileRecord } from '@ottabase/ottaupload/server';
import { files } from '../../ottabase/files';
import { TURNSTILE_ACTIONS } from '../../ottabase/turnstile'; // otta:only comments
import { getAuthOptions, getSecurityContext, invalidateMembershipCache, secondFactorHeldBack } from '../lib/auth-utils';
import { refuseOutsideGrant, type CrudGrant } from '../lib/crud-grant';
import { guardPublicForm } from '../lib/turnstile'; // otta:only comments
import { blogTokenSecret, getClientIpAddress } from '../lib/utils'; // otta:only comments

export interface OttaormCrudContext {
    request: Request;
    env: CloudflareEnv;
    url: URL;
}

/**
 * Who is calling the model API. A session caller is resolved by `handleOttaormCrud`; a token
 * holder (an agent's key, the in-app assistant) is resolved by whoever accepted the token and
 * carries a `grant`, which `runOttaormCrud` enforces before any other policy.
 */
export interface CrudCaller {
    userId: string | null;
    securityContext: SecurityContext;
    grant?: CrudGrant;
}

// otta:begin comments
/**
 * Resolve the authoritative organizationId for a comment from its TARGET entity — never from
 * the caller's own ambient/header-supplied org context. This closes two problems:
 *
 * 1. getSecurityContext only validates a caller-supplied organizationId against real membership
 *    when there IS a session (the check is gated on `userId &&`) — an anonymous request's
 *    x-org-id header flows through completely unverified. Deriving the org from the target
 *    instead means an anonymous caller's header value is simply never consulted.
 * 2. Even for an authenticated caller, comments were previously tagged with the COMMENTER's own
 *    active org rather than the TARGET's org — wrong for public content (an Org-Y member
 *    commenting on an Org-X blog post should produce a comment belonging to Org X, the post's
 *    own org, not Org Y).
 *
 * For 'post' targets (the only target type this app currently defines), the post's own
 * organizationId is authoritative regardless of the caller's own org membership — a comment on
 * a post is exactly as visible/commentable as the post itself; requiring the commenter to also
 * be a *member* of the post's org would break ordinary public blog commenting. The caller's
 * memberOrganizationIds is extended (in a local copy only, never persisted) to include the
 * resolved org: that is how server code tells the RLS engine's enforceOrgMembership "I derived
 * this org from the target row myself". The engine denies an org it cannot verify — including
 * an anonymous caller's `undefined` list — so the copy is always an array here.
 *
 * Unknown/custom target types have no registered resolver — for those we fall back to requiring
 * authentication and trusting only the caller's own already-membership-validated organizationId
 * (which getSecurityContext only sets from session state, not from an unverified header, once a
 * session exists). This closes the anonymous-spoofing gap for the general case, at the cost of
 * not supporting anonymous commenting on target types this app doesn't itself define.
 */
async function resolveCommentSecurityContext(
    targetType: unknown,
    targetId: unknown,
    userId: string | null,
    ambient: Awaited<ReturnType<typeof getSecurityContext>>,
): Promise<
    | {
          ok: true;
          organizationId: string | null;
          securityContext: Awaited<ReturnType<typeof getSecurityContext>>;
          /** False when the target has comments turned off (a post's `allowComments`). */
          acceptsComments: boolean;
          /**
           * Set when the target is a post that is not open to everyone: `unpublished` (a draft, scheduled or archived)
           * or `locked` (its body is withheld until unlocked). See `refuseRestrictedPost`. `passwordHash` is the
           * stored hash of a locked post, for checking an unlock token: it goes into no answer and no log.
           */
          restrictedPost?: RestrictedPost;
      }
    | { ok: false; response: Response }
> {
    if (typeof targetType !== 'string' || !targetType || typeof targetId !== 'string' || !targetId) {
        return {
            ok: false,
            response: errorResponse('targetType and targetId are required', 400, { code: 'VALIDATION_ERROR' }),
        };
    }

    if (targetType === 'post') {
        // Resolve the target inside the caller's app scope before deriving the
        // comment tenant. A bare ID could otherwise point at a post belonging
        // to another app in the shared database.
        const post = await Post.first({ id: targetId, appId: ambient.appId });
        if (!post) {
            return { ok: false, response: errorResponse('Target post not found', 404, { code: 'NOT_FOUND' }) };
        }
        const targetOrgId = (post.get('organizationId') as string | null) ?? null;
        const memberOrganizationIds = [
            ...new Set([...(ambient.memberOrganizationIds ?? []), ...(targetOrgId ? [targetOrgId] : [])]),
        ];
        const why =
            post.get('status') !== 'published'
                ? 'unpublished'
                : // The same test the unlock route applies: protected and carrying a password.
                  post.get('isProtected') === true && post.get('passwordHash')
                  ? 'locked'
                  : null;
        return {
            ok: true,
            organizationId: targetOrgId,
            securityContext: { ...ambient, organizationId: targetOrgId, memberOrganizationIds },
            acceptsComments: post.get('allowComments') !== false,
            ...(why && {
                restrictedPost: {
                    why,
                    id: targetId,
                    authorId: (post.get('authorId') as string | null) ?? null,
                    passwordHash: why === 'locked' ? String(post.get('passwordHash')) : null,
                },
            }),
        };
    }

    // otta:begin demo
    // The /demo/comments page's thread is public, like a platform blog post: one thread for every
    // visitor, signed in or not, in the platform's null org (a platform admin moderates it).
    if (targetType === 'demo') {
        return {
            ok: true,
            organizationId: null,
            securityContext: { ...ambient, organizationId: null },
            acceptsComments: true,
        };
    }
    // otta:end demo

    if (!userId) {
        return { ok: false, response: errorResponse('Authentication required', 401, { code: 'UNAUTHENTICATED' }) };
    }
    if (!ambient.organizationId) {
        return { ok: false, response: errorResponse('No active organization', 400, { code: 'VALIDATION_ERROR' }) };
    }
    return { ok: true, organizationId: ambient.organizationId, securityContext: ambient, acceptsComments: true };
}

/**
 * Comments are considered PUBLIC content scoped to their target (matching the target's own
 * visibility — a published blog post's comments are readable by anyone). Write actions that
 * mutate someone else's comment (edit body/status, moderate) require either authorship or a
 * moderation permission — plain tenant-membership is not authorship.
 *
 * `ambient` is the caller's ORIGINAL (pre-org-swap) security context, and `commentOrgId` is the
 * comment's resolved org. Moderation is ORG-scoped, so `comments:moderate`/`*:*` is honored only
 * when the caller is acting within the comment's own org (or is a platform admin) — otherwise a
 * moderator in org Y could edit/soft-delete a comment on a PUBLIC post belonging to org X.
 * Authorship stays identity-based and works across orgs.
 */
function isCommentOwnerOrModerator(
    comment: { get(field: string): unknown },
    userId: string | null,
    ambient: Awaited<ReturnType<typeof getSecurityContext>>,
    commentOrgId: string | null,
): boolean {
    if (userId && comment.get('userId') === userId) return true;
    return canModerateComments(ambient, commentOrgId);
}

/** Moderation authority over comments in `commentOrgId`: a platform admin, or `comments:moderate` in that org. */
function canModerateComments(
    ambient: Awaited<ReturnType<typeof getSecurityContext>>,
    commentOrgId: string | null,
): boolean {
    if (ambient.platformAdmin) return true;
    // Org-scoped moderation authority only applies inside the comment's own org.
    if (ambient.organizationId == null || ambient.organizationId !== commentOrgId) return false;
    const permissions = (ambient.permissions as string[] | undefined) ?? [];
    return hasGrantedPermission(permissions, 'comments:moderate');
}

// otta:begin ottablog
/** An unfiltered list of versions names at most this many posts in one query (D1 binds 100 values a statement). */
const VERSION_LIST_POSTS = 90;

/**
 * A version follows its post: the history of a post is for whoever may read that post. The row rules of
 * `post_versions` know the organization and the app only, because the table has no owner, so on their own a member
 * would get the versions of a colleague's draft, title and text. Someone the rules of `posts` let reach every post of
 * the organization passes as they are. For anyone else:
 * - one version (read, change, delete) answers 404 unless its post is theirs to read;
 * - a new version needs a post that is;
 * - a list is cut down to the versions of posts that are: the one post it names, or their newest ones.
 * Returns the refusal, or null to go on (the list's filter may have been narrowed).
 */
async function keepToVersionsOfReachablePosts(
    crudRequest: NonNullable<Awaited<ReturnType<typeof parseCrudRequest>>>,
    context: Awaited<ReturnType<typeof getSecurityContext>>,
): Promise<Response | null> {
    let posts: Record<string, unknown>;
    try {
        posts = globalRLS.getReadFilter('posts', context as never);
    } catch {
        // No rule lets this caller read posts at all: the versions' own rules answer below
        return null;
    }
    if (!('userId' in posts)) return null;
    const reaches = async (postId: unknown) =>
        typeof postId === 'string' && postId !== '' && !!(await Post.first({ ...posts, id: postId }));

    if (crudRequest.id) {
        const version = await PostVersion.find(crudRequest.id);
        return version && (await reaches(version.get('postId')))
            ? null
            : errorResponse('Version not found', 404, { code: 'NOT_FOUND' });
    }
    if (crudRequest.method === 'POST') {
        return (await reaches((crudRequest.body as Record<string, unknown> | undefined)?.postId))
            ? null
            : errorResponse('Post not found', 404, { code: 'NOT_FOUND' });
    }
    if (crudRequest.method !== 'GET') return null;

    const where = (crudRequest.query?.where ?? {}) as Record<string, unknown>;
    if (typeof where.postId === 'string') {
        // An empty list is "no version", as it is for a post that has none
        if (!(await reaches(where.postId)))
            crudRequest.query = { ...crudRequest.query, where: { ...where, postId: [] } };
        return null;
    }
    const own = await Post.where(posts, {
        select: ['id'],
        orderBy: 'updatedAt',
        orderDirection: 'desc',
        limit: VERSION_LIST_POSTS,
    });
    const ids = own.map((post) => String(post.get('id')));
    crudRequest.query = { ...crudRequest.query, where: { $and: [where, { postId: ids }] } };
    return null;
}
// otta:end ottablog

/** A post that is not open to everyone, as the comment routes see it. */
interface RestrictedPost {
    why: 'unpublished' | 'locked';
    id: string;
    authorId: string | null;
    /** The stored hash of a locked post, else null. Never leaves this file. */
    passwordHash: string | null;
}

/**
 * Who reaches the comments of a post that is not open to everyone, to read them or to write one. An unpublished post:
 * its author, a comment moderator, or a post manager in its org (the grants canManagePostInOrg in content-guard.ts
 * checks, read here from the ambient context). A password-protected post: the same people, and a reader who unlocked it
 * and sends the token of POST /api/blog/posts/unlock in `X-Post-Unlock`. The token is proof of the password the post has
 * now: one from before the password was changed opens nothing.
 */
async function reachesRestrictedPost(
    request: Request,
    env: CloudflareEnv,
    userId: string | null,
    ambient: Awaited<ReturnType<typeof getSecurityContext>>,
    post: RestrictedPost & { organizationId: string | null },
): Promise<boolean> {
    if (userId && post.authorId === userId) return true;
    if (canModerateComments(ambient, post.organizationId)) return true;
    const permissions = (ambient.permissions as string[] | undefined) ?? [];
    if (
        post.organizationId !== null &&
        ambient.organizationId === post.organizationId &&
        (hasGrantedPermission(permissions, 'posts:manage') || hasGrantedPermission(permissions, 'org:admin'))
    ) {
        return true;
    }
    if (post.why === 'unpublished') return false;
    const token = request.headers.get('x-post-unlock');
    const secret = blogTokenSecret(env);
    if (!token || !secret || !post.passwordHash) return false;
    return verifyUnlockToken(secret, token, {
        postId: post.id,
        appId: String(ambient.appId),
        organizationId: post.organizationId,
        passwordHash: post.passwordHash,
    });
}

/** The refusal for a caller who may not reach this post's comments, or `null`. An unpublished post is "not found". */
async function refuseRestrictedPost(
    request: Request,
    env: CloudflareEnv,
    userId: string | null,
    ambient: Awaited<ReturnType<typeof getSecurityContext>>,
    target: {
        organizationId: string | null;
        restrictedPost?: RestrictedPost;
    },
): Promise<Response | null> {
    const post = target.restrictedPost;
    if (!post) return null;
    const reaches = await reachesRestrictedPost(request, env, userId, ambient, {
        ...post,
        organizationId: target.organizationId,
    });
    if (reaches) return null;
    return post.why === 'unpublished'
        ? errorResponse('Target post not found', 404, { code: 'NOT_FOUND' })
        : errorResponse('Unlock this post with its password to see its comments', 403, { code: 'POST_LOCKED' });
}

/** True when a where clause, at any depth of its `$and`/`$or` groups, names `field`. */
function whereMentions(where: unknown, field: string): boolean {
    if (!where || typeof where !== 'object') return false;
    if (Array.isArray(where)) return where.some((child) => whereMentions(child, field));
    return Object.entries(where).some(([key, value]) => key === field || whereMentions(value, field));
}
// otta:end comments

// otta:begin ottablog
/**
 * Blog taxonomy: the vocabulary (series, categories, tags) and a post's links to it. The row
 * rules alone would let ANY caller, even a signed-out one, write all of it: the vocabulary's
 * policy asks for no permission and the link tables are public. Reads stay open (the editor
 * lists them). Writes are gated here, in three steps:
 *
 * 1. Every write needs a content administrator: `org:admin` or `taxonomy:manage`.
 * 2. The vocabulary is one list for the WHOLE APP unless its policy is tenant-scoped (org mode).
 *    A merged permission cannot say where it was granted, and every sign-up owns a workspace, so
 *    `org:admin` there says nothing about the app's list: changing a shared list needs a platform
 *    administrator. In org mode the tenant policy confines the write to the caller's organization.
 * 3. A link is part of its post: adding or removing one needs a post the caller's own posts
 *    policy lets them manage, and a term they can see. Links are never edited in place.
 */
const BLOG_TERM_MODELS = new Set(['series', 'categories', 'tags', 'post_tags']);

const POST_LINK_MODELS = {
    post_tag_links: { Link: PostTagLink, Term: PostTag, termEntity: 'post_tags', termField: 'tagId' },
    post_category_links: {
        Link: PostCategoryLink,
        Term: PostCategory,
        termEntity: 'categories',
        termField: 'categoryId',
    },
} as const;

const isPostLinkModel = (model: string): model is keyof typeof POST_LINK_MODELS =>
    Object.prototype.hasOwnProperty.call(POST_LINK_MODELS, model);

/** A vocabulary whose policy is not tenant-scoped is one list shared by every organization. */
function sharedByWholeApp(model: string): boolean {
    return globalRLS.getPolicy(model)?.policy.level !== 'tenant';
}

/**
 * Whether the row is one the caller's own row rules for `entity` let them reach. The rule's
 * filter is compared with the loaded row here: only plain values are matched (`null` included,
 * which is how "the platform's own posts" are written), and a rule that refuses, or a filter value
 * that is not a plain one (`$or`, a list), answers no rather than being trusted.
 */
function rowWithinCallerRules(
    entity: string,
    row: { get(field: string): unknown } | null,
    context: SecurityContext,
): boolean {
    if (!row) return false;
    let filter: Record<string, unknown>;
    try {
        filter = globalRLS.getReadFilter(entity, context);
    } catch (error) {
        if (error instanceof RLSError) return false;
        throw error;
    }
    if (!filter) return false;
    return Object.entries(filter).every(([field, wanted]) => {
        if (wanted !== null && typeof wanted === 'object') return false;
        const actual = row.get(field) ?? null;
        return actual === (wanted ?? null);
    });
}

/** The gate for a write to the taxonomy; null lets the request through. See the three steps above. */
async function refuseTaxonomyWrite(
    crudRequest: { model: string; method: string; id?: string; body?: Record<string, unknown> },
    securityContext: SecurityContext,
): Promise<Response | null> {
    const perms = securityContext.permissions as string[] | undefined;
    if (!hasGrantedPermission(perms, 'org:admin') && !hasGrantedPermission(perms, 'taxonomy:manage')) {
        return errorResponse('Blog taxonomy changes require an organization administrator', 403, {
            code: 'FORBIDDEN',
        });
    }

    if (BLOG_TERM_MODELS.has(crudRequest.model)) {
        if (sharedByWholeApp(crudRequest.model) && securityContext.platformAdmin !== true) {
            return errorResponse(
                'This vocabulary is shared by the whole app: a platform administrator manages it',
                403,
                {
                    code: 'FORBIDDEN',
                },
            );
        }
        return null;
    }

    if (!isPostLinkModel(crudRequest.model)) return null;
    const { Link, Term, termEntity, termField } = POST_LINK_MODELS[crudRequest.model];
    const notFound = () => errorResponse('Post or term not found', 404, { code: 'NOT_FOUND' });

    if (crudRequest.method === 'POST') {
        const postId = crudRequest.body?.postId;
        const termId = crudRequest.body?.[termField];
        if (typeof postId !== 'string' || !postId || typeof termId !== 'string' || !termId) {
            return errorResponse(`postId and ${termField} are required`, 400, { code: 'VALIDATION_ERROR' });
        }
        if (!rowWithinCallerRules('posts', await Post.find(postId), securityContext)) return notFound();
        if (!rowWithinCallerRules(termEntity, await Term.find(termId), securityContext)) return notFound();
        return null;
    }

    if (crudRequest.method === 'DELETE') {
        const link = crudRequest.id ? await Link.find(crudRequest.id) : null;
        const postId = link?.get('postId');
        if (typeof postId !== 'string' || !postId) return notFound();
        const post = await Post.find(postId);
        // A link left behind by a post that is gone has no owner to ask: a platform admin clears it.
        if (!post && link && securityContext.platformAdmin === true) return null;
        if (!rowWithinCallerRules('posts', post, securityContext)) return notFound();
        return null;
    }

    return errorResponse('A link is added or removed, never edited', 405, { code: 'METHOD_NOT_ALLOWED' });
}

const CRUD_WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const POST_SERVER_OWNED_FIELDS = [
    'authorId',
    'userId',
    'organizationId',
    'appId',
    'passwordHash',
    'publishedAt',
    'postedAt',
    'readingTimeMinutes',
    'wordCount',
    'viewCount',
    'createdAt',
    'updatedAt',
] as const;

function postMutationFailure(
    error: string,
    status: number,
    code: string,
    fieldErrors?: Record<string, string[]>,
): CrudResponse {
    return { success: false, error, code, fieldErrors, status };
}

/**
 * Post-specific policy runs inside secure CRUD, after its RLS read-before-write. This is the only
 * place an update may inspect password/updatedAt/publication state: probing with `Post.find()`
 * before RLS both leaked row existence and duplicated the authorized read.
 */
const prepareAuthorizedPostMutation: PrepareAuthorizedMutation = async (mutation) => {
    if (mutation.model !== 'posts') return { body: mutation.body };

    const next = { ...mutation.body };
    const current = mutation.currentData;
    const suppliedPassword = next.password;
    for (const field of POST_SERVER_OWNED_FIELDS) delete next[field];

    const expectedUpdatedAt = next.expectedUpdatedAt;
    delete next.expectedUpdatedAt;
    if (mutation.method === 'PATCH' && expectedUpdatedAt !== undefined) {
        const expectedTimestamp =
            expectedUpdatedAt instanceof Date ? expectedUpdatedAt.getTime() : Number(expectedUpdatedAt);
        const currentValue = current?.updatedAt;
        const currentTimestamp = currentValue instanceof Date ? currentValue.getTime() : Number(currentValue);
        if (!Number.isFinite(expectedTimestamp)) {
            return postMutationFailure('expectedUpdatedAt must be a valid timestamp', 400, 'VALIDATION_ERROR', {
                expectedUpdatedAt: ['Invalid timestamp'],
            });
        }
        if (!Number.isFinite(currentTimestamp) || currentTimestamp !== expectedTimestamp) {
            return postMutationFailure('Post was updated by another session', 409, 'CONFLICT');
        }
    }

    const currentStatus = current?.status;
    const effectiveStatus = next.status === undefined ? currentStatus : next.status;
    const touchesLivePost =
        currentStatus === 'published' ||
        currentStatus === 'scheduled' ||
        effectiveStatus === 'published' ||
        effectiveStatus === 'scheduled';
    // The one rule the blog's own write paths use. The mode is structural (read from the config file,
    // never from env), so it is the same value the blog router resolves. In platform mode the blog is
    // one public surface for the whole app and only a platform administrator may put a post live.
    const blogMode = getOttabaseConfig().features.ottablog.mode;
    if (touchesLivePost && !mayPublishInMode(mutation.context, blogMode)) {
        return blogMode === 'platform'
            ? postMutationFailure('Only a platform administrator can publish on this blog', 403, 'FORBIDDEN')
            : postMutationFailure('Forbidden', 403, 'FORBIDDEN');
    }

    const hasPasswordInput = Object.prototype.hasOwnProperty.call(next, 'password');
    delete next.password;
    if (hasPasswordInput && (typeof suppliedPassword !== 'string' || suppliedPassword.trim().length === 0)) {
        return postMutationFailure('Password must be a non-empty string', 400, 'VALIDATION_ERROR', {
            password: ['Enter a password'],
        });
    }

    const effectiveProtected =
        next.isProtected === undefined ? current?.isProtected === true : next.isProtected === true;
    if (typeof suppliedPassword === 'string' && suppliedPassword.trim() && !effectiveProtected) {
        return postMutationFailure('A password can only be set on a protected post', 400, 'VALIDATION_ERROR', {
            password: ['Enable password protection first'],
        });
    }
    if (effectiveProtected && typeof suppliedPassword !== 'string' && !current?.passwordHash) {
        return postMutationFailure('Password is required to protect a post', 400, 'VALIDATION_ERROR', {
            password: ['Password is required when enabling protection'],
        });
    }
    if (typeof suppliedPassword === 'string' && suppliedPassword.trim()) {
        next.passwordHash = await hashPassword(suppliedPassword.trim());
    } else if (next.isProtected === false) {
        next.passwordHash = null;
        next.passwordHint = null;
    }

    return { body: next };
};
// otta:end ottablog

/**
 * Methods that mutate or destroy an EXISTING organization row (i.e. everything except create).
 * PUT is included deliberately: secure CRUD treats PUT as a full update exactly like PATCH, so any
 * authorization gate that lists only PATCH/DELETE leaves PUT as a silent bypass.
 */
const ORG_MUTATING_METHODS = new Set(['PATCH', 'PUT', 'DELETE']);

/**
 * DEFAULT-DENY allowlist for the generic `/api/ottaorm/*` route. ONLY these app-data models may be
 * read/written through generic CRUD; every other model is refused. That deliberately closes:
 *  - grant/auth/system tables (user_roles, user_group_members, accounts, verification_tokens,
 *    audit_logs, kill switches, …) — accessed server-side or via dedicated admin endpoints, never here,
 *  - app-global control-plane data (menus, menu_items, menu_slot_assignments, ottablog_themes/plugins,
 *    shortlinks, scheduled_tasks, …) — managed through their own scope-gated routes.
 *
 * This replaces the old DENYLIST, which repeatedly missed sensitive tables (first `user_roles`, then
 * `user_group_members`): a newly-added model is now closed by default until it is explicitly listed
 * here. The specific hard-blocks above are kept ONLY for their more helpful "use X endpoint" hints.
 * If you add a model that the frontend drives through generic CRUD, add it here (and give it a real
 * RLS policy).
 */
export const GENERIC_CRUD_ALLOWLIST: ReadonlySet<string> = new Set([
    // otta:begin ottablog
    // Blog / content
    'posts',
    'post_versions',
    'series',
    'categories',
    'tags',
    'post_tags',
    'post_tag_links',
    'post_category_links',
    // otta:end ottablog
    // Media library
    'media',
    // otta:begin comments
    // Comments (org is derived from the target entity, special-cased below)
    'comments',
    // otta:end comments
    // Organizations (member-scoped reads; a create also provisions the owner membership below)
    'organizations',
    // otta:begin demo
    // Demo data-table
    'todos',
    // otta:end demo
]);

export async function handleOttaormCrud(context: OttaormCrudContext): Promise<Response> {
    const { request, env } = context;

    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    registerConnection('default', createD1Driver(env.OBCF_D1));

    // otta:begin mcp
    // One of the app's API keys (Authorization: Bearer, or X-Api-Key) instead of a session: the
    // principal and grant the MCP endpoint builds, so a key reaches only the models
    // `agentModels` lists, and only as its scopes allow. A request that carries a key is never
    // also read as a session; any other Authorization header (Basic, a proxy's) is left alone.
    if (request.headers.has('authorization') || request.headers.has('x-api-key')) {
        const agentAccess = await import('../../ottabase/packages/mcp');
        if (agentAccess.carriesAgentToken(request)) {
            const agent = await agentAccess.authenticateAgent(request, env, 'rest');
            if (agent instanceof Response) return agent;
            // One audit row per call, the same as the MCP tools leave: a key used here instead
            // of /api/mcp must not be the quiet door. A thrown refusal (the 503 when membership
            // cannot be read) is still a call, so it gets its row too, then goes on up.
            const started = Date.now();
            let response: Response;
            try {
                response = await runOttaormCrud(context, agent);
            } catch (error) {
                const status = error instanceof ServiceError ? error.status : 500;
                await agentAccess.auditAgentRest(request, agent, new Response(null, { status }), Date.now() - started);
                throw error;
            }
            await agentAccess.auditAgentRest(request, agent, response, Date.now() - started);
            return response;
        }
    }
    // otta:end mcp

    const session = await getSession(request, env as any, getAuthOptions(env));
    const securityContext = await getSecurityContext(request, session, env);
    return runOttaormCrud(context, { userId: session?.user?.id ?? null, securityContext });
}

/**
 * The model API's policy, for any caller: the allowlist, the hard blocks, the post, taxonomy,
 * organization and comment rules, then secure CRUD. The REST route reaches it with a session
 * caller; the agent tools and the assistant reach it in process with a token caller, so every
 * rule here holds for them too. A caller's `grant` is checked first.
 */
export async function runOttaormCrud(context: OttaormCrudContext, caller: CrudCaller): Promise<Response> {
    const { request, env, url } = context;
    const { securityContext } = caller;
    // Comments override this per-request below (organizationId must come from the comment's
    // TARGET, never the caller's own ambient/header-supplied org) — every other model uses the
    // ambient securityContext unchanged.
    let effectiveSecurityContext: typeof securityContext = securityContext;
    let commentReactionsToDeleteId: string | null = null; // otta:only comments
    const crudRequest = await parseCrudRequest(request, url, '/api/ottaorm');

    if (!crudRequest) {
        return errorResponse('Invalid CRUD request', 400, {
            code: 'INVALID_REQUEST',
            hint: 'Use /api/ottaorm/{model}/{id?} format',
        });
    }

    if (caller.grant) {
        const refused = refuseOutsideGrant(caller.grant, crudRequest, env as unknown as Record<string, unknown>);
        if (refused) return refused;
    }

    if (crudRequest.model === 'users') {
        return errorResponse('Users CRUD is disabled', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/users/me for profile access',
        });
    }

    if (crudRequest.model === 'menus' || crudRequest.model === 'menu_items') {
        return errorResponse('Menus CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/brand/menus for menu CRUD (includes cache invalidation)',
        });
    }

    // otta:begin comments
    if (crudRequest.model === 'comment_reactions') {
        return errorResponse('Comment reactions CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: "Use /api/ottaorm/comments/:id PATCH with a '_reaction' field",
        });
    }

    if (crudRequest.model === 'comments' && crudRequest.method === 'DELETE') {
        // parentId has no FK/cascade — hard-deleting a comment would leave any replies as
        // permanently unreachable orphans (still in the table, but never reachable from a
        // parentId===null root walk). Moderation must go through PATCH status:'deleted'
        // (soft-delete), which preserves the row and thread structure.
        return errorResponse('Comments cannot be hard-deleted via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: "PATCH status to 'deleted' instead — soft-delete preserves thread structure for replies",
        });
    }
    // otta:end comments

    if (crudRequest.model === 'organization_members') {
        return errorResponse('Organization members CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/admin/organizations/:organizationId/members endpoints (includes last-owner safety guardrails)',
        });
    }

    // RBAC grant + definition tables. These GRANT the very roles/permissions the whole auth layer
    // reads from, so generic CRUD on them is a privilege-escalation vector — `user_roles` in
    // particular is org-scoped (its TenantScoped RLS FUNCTIONS but carries no permission gate), so
    // without this block an anonymous `POST /api/ottaorm/user_roles {roleId:<platform_owner>,
    // organizationId:'system'}` mints a real platform_owner grant, and `GET` dumps every grant.
    // (`roles`/`permissions` are additionally fail-closed today only by an RLS-field/column mismatch
    // — do NOT rely on that; this block is the real gate.) Manage roles via /api/admin/roles and
    // grants via the org-members / promote endpoints, all of which are properly scope-gated.
    //
    // NOTE: this hard-block list is a DENYLIST — every sensitive model must be remembered here. That
    // is fragile (this table was the miss that motivated the block). Treat any new grant-bearing or
    // system table as internal until it has an explicit permission gate.
    if (crudRequest.model === 'user_roles' || crudRequest.model === 'roles' || crudRequest.model === 'permissions') {
        return errorResponse('RBAC role/permission CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/admin/roles (role definitions) and the org-members / platform-owner promote endpoints (grants) — all platform-admin scoped.',
        });
    }

    if (crudRequest.model === 'shortlinks') {
        // The shortlinks RLS policy is platform-admin gated (requirePlatformAdmin, registry.ts), so
        // generic CRUD is no longer open to org owners. This hard-block is retained as API design +
        // defense-in-depth: all shortlink management goes through the dedicated /api/shortlinks
        // routes (requireAdminAccess({ scope: 'system' })), which own analytics and slug handling.
        return errorResponse('Shortlinks CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/shortlinks endpoints (platform-admin scoped)',
        });
    }

    if (crudRequest.model === 'verification_tokens') {
        // PRE-EXISTING, UNRELATED TO PLATFORM_OWNER — surfaced during the platform_owner audit.
        // verification_tokens carries a PublicReadOnly RLS policy (packages/ottaorm rls/registry),
        // which yields an empty filter and no role check, and this generic CRUD route has no auth
        // gate — so anyone could `GET /api/ottaorm/verification_tokens` and read every live
        // password-reset / magic-link / email-verification token (stored in plaintext) and take
        // over accounts. Nothing legitimate reaches these through generic CRUD (they are consumed
        // server-side by the auth flows), so hard-block the model here. The deeper fix is to give
        // the model a non-public RLS policy; tracked separately.
        return errorResponse('Verification tokens are not accessible via OttaORM', 403, {
            code: 'CRUD_DISABLED',
        });
    }

    if (crudRequest.model === 'referral_tracking') {
        // PRE-EXISTING, UNRELATED TO PLATFORM_OWNER — surfaced during the platform_owner audit.
        // referral_tracking uses an app-scoped RLS policy that filters on appId only (no user/org
        // row filter), so any caller could read every user's referral rows (IP, user-agent,
        // referrer graph) and forge/delete them via this unauthenticated generic CRUD route. These
        // rows are written server-side by the referrals package, never by a browser, so hard-block
        // the model here. The deeper fix is a userId/appId-scoped RLS policy; tracked separately.
        return errorResponse('Referral tracking is not accessible via OttaORM', 403, {
            code: 'CRUD_DISABLED',
        });
    }

    // Media rows are written only by the files service (an upload, an edit, a delete through
    // /api/files): a row created or deleted here would point at the wrong object or orphan one.
    // Generic CRUD lists and reads them, nothing more.
    if (crudRequest.model === 'media' && crudRequest.method !== 'GET') {
        return errorResponse('Media is read-only through OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use POST/PATCH/DELETE /api/files',
        });
    }

    if (crudRequest.model === 'scheduled_tasks') {
        // scheduled_tasks carries RLSPolicies.AdminOnly(), which now gates on the scope-aware
        // `platformAdmin` flag (requirePlatformAdmin) rather than a role NAME, so it correctly
        // restricts to platform admins. This hard-block is retained as API design +
        // defense-in-depth: management goes through /api/admin/cron (requireAdminAccess({ scope:
        // 'system' })), which owns run history and scheduling semantics.
        return errorResponse('Scheduled tasks CRUD is disabled via OttaORM', 403, {
            code: 'CRUD_DISABLED',
            hint: 'Use /api/admin/cron endpoints (platform-admin scoped)',
        });
    }

    // DEFAULT-DENY: anything not explicitly allow-listed for generic CRUD is refused. This closes
    // grant/auth/system + app-global control-plane tables (e.g. user_group_members,
    // menu_slot_assignments, ottablog_themes/plugins, audit_logs) by default, instead of relying on
    // the denylist above to remember every one — see GENERIC_CRUD_ALLOWLIST.
    if (!GENERIC_CRUD_ALLOWLIST.has(crudRequest.model)) {
        return errorResponse(`Generic CRUD is not enabled for '${crudRequest.model}'`, 403, {
            code: 'CRUD_NOT_ALLOWED',
            hint: 'This model is not exposed via /api/ottaorm; use its dedicated endpoint.',
        });
    }

    // otta:begin ottablog
    // Posts intentionally expose PATCH semantics only. A generic PUT cannot express the model's
    // omitted-means-unchanged subtype contract and historically bypassed post-specific password,
    // attribution, and publication handling.
    if (crudRequest.model === 'posts' && crudRequest.method === 'PUT') {
        return errorResponse('Posts do not support replacement writes', 405, {
            code: 'METHOD_NOT_ALLOWED',
            hint: 'Use PATCH for post updates',
        });
    }

    // Taxonomy writes: see BLOG_TERM_MODELS. Reads (GET) fall through so the blog editor can list them.
    if (
        (BLOG_TERM_MODELS.has(crudRequest.model) || isPostLinkModel(crudRequest.model)) &&
        CRUD_WRITE_METHODS.has(crudRequest.method)
    ) {
        const refusal = await refuseTaxonomyWrite(crudRequest, securityContext);
        if (refusal) return refusal;
    }
    // otta:end ottablog

    // Mutating or deleting an organization requires owner/admin authority in the TARGET org. The
    // organizations RLS policy only scopes rows to the caller's memberships (ANY role) with no
    // permission/role gate, so without this a plain member could rewrite name/slug/metadata/settings
    // or DELETE the org outright (orphaning every other member + all org-scoped posts/media/comments).
    // Stripping plan/status below is not enough. POST (create) stays open — the creator isn't a
    // member until membership is provisioned right after insert (see the organizations POST block
    // below). Gate on the target org id (crudRequest.id), never the caller's ambient active org.
    // NOTE: PUT must be included — secure CRUD treats PUT as a full update just like PATCH, so
    // listing only PATCH/DELETE here would leave PUT as an unguarded bypass.
    if (
        crudRequest.model === 'organizations' &&
        ORG_MUTATING_METHODS.has(crudRequest.method) &&
        !securityContext.platformAdmin
    ) {
        const actorId = caller.userId;
        const targetOrgId = crudRequest.id;
        if (!actorId || !targetOrgId || !(await OrganizationMember.isOwnerOrAdmin(actorId, targetOrgId))) {
            return errorResponse('Only an organization owner or admin can modify or delete the organization', 403, {
                code: 'FORBIDDEN',
            });
        }
        // The session's two-factor check covered the organization it is active in; the target is
        // named by the request. Its policy is asked here, so an admin it holds back does not
        // rename or delete it from another workspace.
        if (await secondFactorHeldBack(env, request, actorId, targetOrgId)) {
            return errorResponse('This organization requires two-factor authentication', 403, {
                code: 'SECOND_FACTOR_REQUIRED',
            });
        }
    }

    // Organization plan/status are billing/lifecycle fields owned by the PLATFORM, not self-service.
    // The organizations RLS policy scopes rows to the caller's memberships but does not check the
    // membership ROLE, so without this any member could self-upgrade `plan` or flip `status` on
    // their own org. Strip both from non-platform-admin writes (a platform owner passes untouched).
    // PUT is included for the same reason as the guard above.
    if (
        crudRequest.model === 'organizations' &&
        crudRequest.body &&
        (crudRequest.method === 'POST' || crudRequest.method === 'PATCH' || crudRequest.method === 'PUT') &&
        !securityContext.platformAdmin
    ) {
        const body = crudRequest.body as Record<string, unknown>;
        delete body.plan;
        delete body.status;
    }

    // otta:begin ottablog
    // Post.prepareForDatabase runs the content validators on every write, so this route-level pass
    // is NOT what makes the caps hold — it makes failures return a 400 naming the offending field
    // instead of surfacing from inside the ORM. Keep both: delete this and the rules still bind,
    // but the editor stops being able to tell the author what went wrong.
    // Publication authorization cannot run here: it needs the RLS-authorized stored status as well
    // as the requested status. `prepareAuthorizedPostMutation` performs that check inside secure
    // CRUD after the row has been authorized, preventing an unscoped existence probe.
    if (
        crudRequest.model === 'posts' &&
        crudRequest.body &&
        (crudRequest.method === 'POST' || crudRequest.method === 'PATCH' || crudRequest.method === 'PUT')
    ) {
        const body = crudRequest.body as Record<string, unknown>;

        try {
            // Mutated in place: `crudRequest.body` is what executes below, and the validators
            // NORMALIZE as well as check (sanitized photo URLs, trimmed text, blank album → null).
            Object.assign(body, validatePostWrite(body));
        } catch (error) {
            if (error instanceof ContentValidationError) {
                return errorResponse(error.message, 400, { code: 'VALIDATION_ERROR' });
            }
            throw error;
        }
    }

    if (
        crudRequest.model === 'posts' &&
        crudRequest.body &&
        (crudRequest.method === 'POST' || crudRequest.method === 'PATCH')
    ) {
        // A null organizationId means "platform-owned" (see the posts RLS policy in
        // registry.ts) — only a platform admin may author those rows. The custom
        // policy's platformAdmin gate is READ-only (generateFilter), so without this
        // check anyone with no active org (e.g. after clearing activeOrganizationId)
        // could stamp an author-invisible, admin-only draft onto the platform blog.
        const resolvedOrgId = securityContext.organizationId ?? null;
        if (resolvedOrgId === null && !securityContext.platformAdmin) {
            return errorResponse('An active organization is required to create or edit posts', 403, {
                code: 'FORBIDDEN',
            });
        }
    }

    if (crudRequest.model === 'post_versions') {
        const refused = await keepToVersionsOfReachablePosts(crudRequest, securityContext);
        if (refused) return refused;
    }
    // otta:end ottablog

    // otta:begin comments
    if (crudRequest.model === 'comments') {
        const userId = caller.userId;

        if (crudRequest.method === 'POST' && crudRequest.body) {
            const body = crudRequest.body as Record<string, unknown>;
            // An anonymous comment is a public form: the per-IP rate limit, then Turnstile, before
            // any lookup. A signed-in commenter (session or API key) skips both.
            if (!userId) {
                const denied = await guardPublicForm(request, env, {
                    action: TURNSTILE_ACTIONS.comment,
                    key: `comments:create:${getClientIpAddress(request)}`,
                    unreachable: 'refuse',
                });
                if (denied) return denied;
            }
            const orgResolution = await resolveCommentSecurityContext(
                body.targetType,
                body.targetId,
                userId,
                securityContext,
            );
            if (!orgResolution.ok) return orgResolution.response;
            const refused = await refuseRestrictedPost(request, env, userId, securityContext, orgResolution);
            if (refused) return refused;
            if (!orgResolution.acceptsComments) {
                return errorResponse('Comments are closed for this post', 403, { code: 'COMMENTS_CLOSED' });
            }

            // parentId must be a string. Anything else is refused, so it cannot skip the check below.
            const rawParent = body.parentId;
            const malformedParent = rawParent !== undefined && rawParent !== null && typeof rawParent !== 'string';
            const parentId = typeof rawParent === 'string' && rawParent ? rawParent : null;
            if (!parentId) body.parentId = null;
            const replyContext = malformedParent
                ? ({ ok: false } as const)
                : await Comment.validateReplyParent(parentId, {
                      targetType: body.targetType as string,
                      targetId: body.targetId as string,
                      organizationId: orgResolution.organizationId,
                      // Only the author and moderators can reply to a pending or hidden comment.
                      canSeeUnpublished: (parent) =>
                          isCommentOwnerOrModerator(parent, userId, securityContext, orgResolution.organizationId),
                  });
            if (!replyContext.ok) {
                return errorResponse('parentId does not belong to this target', 400, {
                    code: 'VALIDATION_ERROR',
                    fieldErrors: { parentId: ['Parent comment not found for this target'] },
                });
            }

            // Comment.create() checks an anonymous comment's authorName/authorEmail, starts it
            // 'pending' for a moderator, and drops both fields for a signed-in author.
            body.userId = userId;
            body.organizationId = orgResolution.organizationId;
            // The app from server config, so a moderator's queue (listed without a target) stays in its app.
            body.appId = securityContext.appId;
            // Never trust a client-supplied depth — always the server-computed value from the
            // validated parent (0 for a top-level comment).
            body.depth = replyContext.depth;
            effectiveSecurityContext = orgResolution.securityContext;
        }

        // Both PATCH branches (reaction toggle and regular field update) act on an EXISTING
        // row, so resolve the authoritative org from the comment's own stored target rather
        // than the request body (which for a reaction toggle is just `{ _reaction: emoji }` and
        // carries no target info at all). This is also what closes the cross-tenant reaction
        // IDOR: a comment whose stored organizationId doesn't match its own target's real org
        // (which can't happen for comments created after this fix, but is checked regardless)
        // is treated as not-found rather than acted upon.
        if (
            (crudRequest.method === 'PATCH' || crudRequest.method === 'PUT' || crudRequest.method === 'GET') &&
            crudRequest.id
        ) {
            const comment = await Comment.find(crudRequest.id);
            if (!comment) {
                return errorResponse('Comment not found', 404, { code: 'NOT_FOUND' });
            }
            const orgResolution = await resolveCommentSecurityContext(
                comment.get('targetType'),
                comment.get('targetId'),
                userId,
                securityContext,
            );
            // The caller cannot reach what this comment is on (signed out, no active org, or the
            // post is gone). Say "not found", so the answer does not reveal that the comment exists.
            if (!orgResolution.ok) return errorResponse('Comment not found', 404, { code: 'NOT_FOUND' });
            if ((comment.get('organizationId') ?? null) !== orgResolution.organizationId) {
                // The row's org doesn't match its own target's real org (or the caller can't
                // establish that org) — fail closed as not-found rather than leaking existence.
                return errorResponse('Comment not found', 404, { code: 'NOT_FOUND' });
            }
            // On a post this caller may not read, only their own comment is theirs to reach.
            if (
                !(userId && comment.get('userId') === userId) &&
                (await refuseRestrictedPost(request, env, userId, securityContext, orgResolution))
            ) {
                return errorResponse('Comment not found', 404, { code: 'NOT_FOUND' });
            }
            effectiveSecurityContext = orgResolution.securityContext;

            // Only the author and moderators can see a pending or hidden comment. Everyone else
            // gets "not found", whether they read it, edit it or react to it.
            if (
                (UNPUBLISHED_COMMENT_STATUSES as readonly unknown[]).includes(comment.get('status')) &&
                !isCommentOwnerOrModerator(comment, userId, securityContext, orgResolution.organizationId)
            ) {
                return errorResponse('Comment not found', 404, { code: 'NOT_FOUND' });
            }

            if ((crudRequest.method === 'PATCH' || crudRequest.method === 'PUT') && crudRequest.body) {
                const body = crudRequest.body as Record<string, unknown>;
                const emoji = body._reaction;

                if (emoji && typeof emoji === 'string') {
                    if (!userId) {
                        return errorResponse('Authentication required', 401, { code: 'UNAUTHENTICATED' });
                    }
                    if (comment.get('status') === 'deleted') {
                        return errorResponse('This comment was deleted', 409, { code: 'COMMENT_DELETED' });
                    }
                    if (!Comment.isAllowedReaction(emoji)) {
                        return errorResponse('Unknown reaction', 400, {
                            code: 'VALIDATION_ERROR',
                            fieldErrors: { _reaction: ['Not one of the reactions comments accept'] },
                        });
                    }
                    try {
                        await comment.toggleReaction(emoji, userId);
                        const reactions = await CommentReaction.reactionsFor([comment.get('id') as string]);
                        return jsonResponse(
                            { ...comment.toJson(), reactions: reactions.get(comment.get('id') as string) ?? {} },
                            200,
                        );
                    } catch (err) {
                        console.error(
                            JSON.stringify({
                                event: 'comment_reaction_update_failed',
                                commentId: String(comment.get('id')).slice(0, 128),
                                error: redactErrorForLog(err),
                            }),
                        );
                        return errorResponse('Failed to update reaction', 500, {
                            code: 'REACTION_UPDATE_FAILED',
                        });
                    }
                }

                // Any other PATCH (body edit and/or moderation status change) requires the
                // caller to be the comment's author or hold a moderation permission — plain
                // tenant scoping is not authorship. Pass the AMBIENT (pre-swap) context and the
                // comment's org so moderation authority is scoped to the comment's own org and
                // can't be exercised cross-tenant via the caller's other-org permissions.
                if (!isCommentOwnerOrModerator(comment, userId, securityContext, orgResolution.organizationId)) {
                    return errorResponse('Forbidden', 403, { code: 'FORBIDDEN' });
                }
                // An author may edit and delete their own comment; any other status change
                // (publishing a pending comment, un-hiding a hidden one) is a moderator's.
                if (
                    body.status !== undefined &&
                    body.status !== 'deleted' &&
                    !canModerateComments(securityContext, orgResolution.organizationId)
                ) {
                    return errorResponse('Forbidden', 403, { code: 'FORBIDDEN' });
                }

                // A transition to 'deleted' must blank the body and clear reactions
                // server-side, regardless of what the client sent — this is the same guarantee
                // Comment.softDelete() provides, applied uniformly so every consumer gets it
                // even if they only PATCH {status: 'deleted'} without reimplementing the
                // side-effects client-side.
                if (body.status === 'deleted') {
                    body.body = '[deleted]';
                    // Defer the side effect until the snapshot/RLS-guarded comment update wins.
                    // Otherwise a stale failed PATCH can strip reactions from an active comment.
                    commentReactionsToDeleteId = comment.get('id') as string;
                }
            }
        }

        if (crudRequest.method === 'GET' && !crudRequest.id) {
            const query = crudRequest.query ?? {};
            const where = query.where ?? {};

            // authorEmail is hidden from reads, so it may not be filtered, looked up or sorted on
            // either: each would answer "did this address comment here".
            if (
                whereMentions(where, 'authorEmail') ||
                query.field === 'authorEmail' ||
                query.orderBy === 'authorEmail'
            ) {
                return errorResponse('authorEmail cannot be queried', 400, { code: 'VALIDATION_ERROR' });
            }

            if (
                !whereMentions(where, 'targetId') &&
                canModerateComments(securityContext, securityContext.organizationId ?? null)
            ) {
                // The moderation queue: no target, so every comment in the moderator's own scope.
                // The ambient context already is that scope (the active org, or the platform's
                // null org), and RLS filters to it; the app filter keeps another app's rows out.
                crudRequest.query = { ...query, where: { $and: [where, { appId: securityContext.appId }] } };
            } else {
                // Anyone else lists one target's comments: requiring targetType/targetId gives the
                // org derivation a target to resolve against, and prevents "browse every comment
                // across every target in some org" as an unintended side channel.
                const orgResolution = await resolveCommentSecurityContext(
                    where.targetType,
                    where.targetId,
                    userId,
                    securityContext,
                );
                if (!orgResolution.ok) return orgResolution.response;
                const refused = await refuseRestrictedPost(request, env, userId, securityContext, orgResolution);
                if (refused) return refused;
                effectiveSecurityContext = orgResolution.securityContext;

                // Pending and hidden comments are listed to moderators only, whatever the caller asked for.
                if (!canModerateComments(securityContext, orgResolution.organizationId)) {
                    crudRequest.query = {
                        ...query,
                        where: { $and: [where, { status: { $nin: [...UNPUBLISHED_COMMENT_STATUSES] } }] },
                    };
                }
            }
        }
    }
    // otta:end comments

    if (crudRequest.model === 'organizations' && crudRequest.body && crudRequest.method === 'POST') {
        const userId = caller.userId;
        if (!userId) {
            return errorResponse('Authentication required', 401, { code: 'UNAUTHENTICATED' });
        }

        (crudRequest.body as any).ownerId = userId;
        if ((crudRequest.body as any).status === undefined) {
            (crudRequest.body as any).status = 'active';
        }
        if ((crudRequest.body as any).plan === undefined) {
            (crudRequest.body as any).plan = 'free';
        }
    }

    // Group-membership mutations flow through this generic endpoint (org membership
    // is blocked above in favour of the admin routes, which invalidate directly).
    // Resolve whose membership caches are affected BEFORE executing — a DELETE
    // target row is gone afterwards.
    const affectedMembershipUserIds = await resolveAffectedMembershipUsers(crudRequest, securityContext);

    const result = await executeSecureCrudRequest(crudRequest, effectiveSecurityContext, {
        prepareAuthorizedMutation: prepareAuthorizedPostMutation, // otta:only ottablog
    });

    if (!result.success) {
        // Expected 4xx outcomes are not server errors and RLS denials already have
        // their own redacted audit event. For 5xx, log bounded routing metadata only;
        // result text/details may contain a driver exception.
        if (result.status >= 500) {
            console.error(
                JSON.stringify({
                    event: 'ottaorm_crud_failed',
                    method: crudRequest.method,
                    model: crudRequest.model.slice(0, 128),
                    status: result.status,
                    code: result.code?.slice(0, 64),
                }),
            );
        }

        return errorResponse(result.error || 'Unknown error', result.status, {
            code: result.code,
            details: result.details,
            hint: result.hint,
            messages: result.messages,
            fieldErrors: result.fieldErrors,
        });
    }

    // otta:begin comments
    if (commentReactionsToDeleteId) {
        try {
            await CommentReaction.deleteForComment(commentReactionsToDeleteId);
        } catch (error) {
            console.error(
                JSON.stringify({
                    event: 'comment_soft_delete_reaction_cleanup_failed',
                    commentId: commentReactionsToDeleteId.slice(0, 128),
                    error: redactErrorForLog(error),
                }),
            );
            return errorResponse('Comment cleanup failed', 500, { code: 'COMMENT_CLEANUP_FAILED' });
        }
    }
    // otta:end comments

    if (affectedMembershipUserIds.length > 0) {
        await Promise.all(affectedMembershipUserIds.map((uid) => invalidateMembershipCache(env.OBCF_KV, uid)));
    }

    if (crudRequest.model === 'organizations' && crudRequest.method === 'POST') {
        const userId = caller.userId;
        const data = result.data as any;
        const orgId = data?.id;
        if (userId && orgId) {
            try {
                await OrganizationMember.create({
                    userId,
                    organizationId: orgId,
                    role: 'owner',
                    status: 'active',
                    invitedBy: userId,
                    joinedAt: Date.now(),
                } as any);
                // getSecurityContext cached this user's PRE-creation membership list
                // earlier in this very request — drop it, or the creator can't use
                // their new org until the cache TTL expires.
                await invalidateMembershipCache(env.OBCF_KV, userId);
            } catch (err) {
                // The org row was inserted but its owner membership was not. Since the tenant
                // boundary (organizationIdsForUser) is membership-only, that would ORPHAN the org —
                // the creator couldn't even reach the org they just made. Compensating-delete the
                // org so creation is all-or-nothing (best-effort atomicity without a cross-table txn).
                try {
                    await Organization.delete(orgId);
                } catch (rollbackErr) {
                    console.error(
                        JSON.stringify({
                            event: 'organization_rollback_failed',
                            organizationId: String(orgId).slice(0, 128),
                            error: redactErrorForLog(rollbackErr),
                        }),
                    );
                }
                console.error(
                    JSON.stringify({
                        event: 'organization_owner_membership_create_failed',
                        organizationId: String(orgId).slice(0, 128),
                        error: redactErrorForLog(err),
                    }),
                );
                return errorResponse(
                    'Failed to create organization; membership setup failed and was rolled back',
                    500,
                    {
                        code: 'ORG_MEMBER_CREATE_FAILED',
                    },
                );
            }
        }
    }

    // otta:begin comments
    // Enrich comment list responses with author info (name, image, createdAt)
    if (crudRequest.model === 'comments' && crudRequest.method === 'GET' && result.data) {
        try {
            const payload = result.data as { data?: any[]; pagination?: any } | any;
            const rows: any[] = crudRequest.id
                ? [payload]
                : Array.isArray(payload.data)
                  ? payload.data
                  : Array.isArray(payload)
                    ? payload
                    : [];
            const userIds = [...new Set(rows.map((r: any) => r.userId).filter(Boolean))] as string[];
            const commentIds = rows.map((r: any) => r.id).filter(Boolean) as string[];

            const [userMap, reactionsMap] = await Promise.all([
                userIds.length > 0
                    ? User.whereIn('id', userIds).then(
                          (users) =>
                              new Map(
                                  users.map((u) => [
                                      u.get('id'),
                                      {
                                          id: u.get('id'),
                                          name: u.get('name'),
                                          image: User.imageUrl({
                                              avatarKey: u.get('avatarKey'),
                                              image: u.get('image'),
                                          }),
                                          createdAt: u.get('createdAt'),
                                      },
                                  ]),
                              ),
                      )
                    : Promise.resolve(new Map()),
                CommentReaction.reactionsFor(commentIds),
            ]);

            for (const row of rows) {
                row._user = userMap.get(row.userId) ?? null;
                row.reactions = reactionsMap.get(row.id) ?? {};
            }
        } catch (error) {
            // Non-fatal: comments still returned without user/reaction enrichment, but said in the log
            console.error(JSON.stringify({ event: 'comment_list_enrichment_failed', error: redactErrorForLog(error) }));
        }
    }
    // otta:end comments

    // URLs are never stored: every media row read here gets the view fields (url, thumbnailUrl,
    // previewUrl) the files service computes from its key, audience and variants.
    if (crudRequest.model === 'media' && result.data) {
        const payload = result.data as { data?: unknown } | Record<string, unknown>;
        const rows = Array.isArray((payload as { data?: unknown }).data)
            ? ((payload as { data: Record<string, unknown>[] }).data as Record<string, unknown>[])
            : crudRequest.id
              ? [payload as Record<string, unknown>]
              : [];
        for (const row of rows) Object.assign(row, files.view(env, row as unknown as FileRecord));
    }

    return jsonResponse(result.data, result.status);
}

/**
 * Group-membership models whose generic-CRUD mutations must invalidate the
 * security-context membership cache. (organization_members is blocked from
 * this endpoint; the admin member routes invalidate directly.)
 */
const GROUP_MEMBERSHIP_MODELS = new Set(['user_groups', 'user_group_members']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Resolve which users' membership caches a CRUD mutation affects.
 *
 * - user_group_members: the target user (from the body, or read from the row
 *   before an id-based update/delete removes it).
 * - user_groups: the acting user — their created-groups set feeds
 *   groupIdsForUser. Other members of a mutated/deleted group converge via the
 *   cache TTL (their cached group id points at a gone/renamed group — benign).
 *
 * Best-effort: failures return what was resolved so far; the TTL bounds staleness.
 */
async function resolveAffectedMembershipUsers(
    crudRequest: { model: string; method: string; id?: string | number; body?: unknown },
    securityContext: { userId?: string | null },
): Promise<string[]> {
    if (!GROUP_MEMBERSHIP_MODELS.has(crudRequest.model) || !MUTATING_METHODS.has(crudRequest.method)) {
        return [];
    }

    const affected = new Set<string>();
    if (securityContext.userId) {
        affected.add(String(securityContext.userId));
    }

    if (crudRequest.model === 'user_group_members') {
        const bodyUserId = (crudRequest.body as { userId?: unknown } | undefined)?.userId;
        if (typeof bodyUserId === 'string' && bodyUserId) {
            affected.add(bodyUserId);
        } else if (crudRequest.id !== undefined && crudRequest.id !== null) {
            try {
                const record = await UserGroupMember.find(String(crudRequest.id));
                const uid = record?.get('userId');
                if (uid) affected.add(String(uid));
            } catch {
                // Row unreadable — TTL bounds the residual staleness.
            }
        }
    }

    return [...affected];
}
