import {
    type AuthEvents,
    bumpProfileVersion as bumpSessionProfileVersion,
    CreateAuthConfigOptions,
    hashToken,
    readSessionIdentity,
    sessionOrganizationOf,
} from '@ottabase/auth/backend';
import { isCredentialsConfigured } from '@ottabase/auth/config';
import { userKey } from '@ottabase/cf';
import { PLATFORM_ORG_SENTINEL } from '@ottabase/config';
import { invalidateCache, invalidateCacheByPrefix } from '@ottabase/cf/kv-cache';
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { registerConnection, SecurityContext } from '@ottabase/ottaorm';
import { SYSTEM_ORGANIZATION_ID } from '@ottabase/rbac/admin-guard';
import {
    Account,
    Authenticator,
    OrganizationMember,
    User,
    UserGroup,
    UserGroupMember,
    VerificationToken,
} from '@ottabase/ottaorm/models';
import { sendTemplatedEmail } from '@ottabase/email';
import { redactErrorForLog, ServiceError } from '@ottabase/utils/http-errors';
import { sanitizeInlineHtml, sanitizeUrl } from '@ottabase/utils/sanitize';
import { getOttabaseConfig } from '../../ottabase/config.loader';
import { events } from '../../ottabase/events';
import { packages } from '../../ottabase/registry';
import { SUPPORTED_LANGUAGES } from '../../ottabase/locale';
import { registerAppEmailTemplates } from '../../src/email/templates';
import { recordAudit } from './audit-record';
import { logMailRefused, resolveAppMailer } from './email-provider';
import { ensurePersonalOrganization } from './user-provisioning';
import { createSecureToken, isDemoMode } from './utils';

export async function resolveMailer(env: CloudflareEnv) {
    return resolveAppMailer(env);
}

/**
 * Public demo only: a short welcome to a new account, pointing at what signing in unlocked and at
 * the deploy's call to action (`DEMO_CTA_LABEL` / `DEMO_CTA_URL`). Best-effort: a mail failure
 * never fails the sign-up that triggered it.
 */
export async function sendDemoWelcomeEmail(env: CloudflareEnv, to: string): Promise<void> {
    if (!isDemoMode(env)) return;
    try {
        const { mailer, from } = await resolveMailer(env);
        if (!mailer) return;
        const appName = sanitizeInlineHtml(getOttabaseConfig(env).appName || 'the demo');
        const origin = env.AUTH_URL?.replace(/\/+$/, '');
        const demoLink = origin ? `<p><a href="${sanitizeUrl(`${origin}/demo`)}">Open the demo</a></p>` : '';
        const cta =
            env.DEMO_CTA_URL && env.DEMO_CTA_LABEL
                ? `<p><a href="${sanitizeUrl(env.DEMO_CTA_URL)}">${sanitizeInlineHtml(env.DEMO_CTA_LABEL)}</a></p>`
                : '';

        registerAppEmailTemplates();
        const sent = await sendTemplatedEmail(mailer, {
            from,
            to,
            template: 'minimalist',
            subject: `Your ${appName} demo account is ready`,
            variables: {
                subject: `Your ${appName} demo account is ready`,
                header: 'Your demo account is ready',
                body: `<p>You have a workspace of your own, and the demos that need an account are open to you now: realtime pub/sub, screenshots, AI, PDF rendering and uploads.</p>
${demoLink}${cta}`,
                footer: `<p>This is a public demo. Treat what you store here as temporary.</p>`,
            },
        });
        // The providers report a refusal as { success: false }, not a throw.
        if (!sent.success) logMailRefused('demo-welcome', sent);
    } catch (error) {
        console.warn(JSON.stringify({ event: 'demo_welcome_email_failed', error: redactErrorForLog(error) }));
    }
}

export async function createVerificationToken(
    env: CloudflareEnv,
    identifier: string,
    ttlSeconds: number,
): Promise<{ token: string; expiresAt: number }> {
    if (!env.OBCF_D1) {
        throw new Error('D1 database binding not configured');
    }

    const token = createSecureToken(32);
    // Store only the hash: the plaintext token lives solely in the emailed link, so a
    // database read leak cannot be replayed to verify an email or reset a password.
    const tokenHash = await hashToken(token);
    const expiresAt = Date.now() + ttlSeconds * 1000;

    // One live token per identifier: a new link invalidates the previous one.
    await VerificationToken.deleteByIdentifier(identifier).catch(() => {
        // ignore cleanup errors
    });

    await VerificationToken.create({
        identifier,
        token: tokenHash,
        expires: expiresAt,
    });

    return { token, expiresAt };
}

export function getAuthOptions(env: CloudflareEnv, request?: Request): CreateAuthConfigOptions {
    const options: CreateAuthConfigOptions = {
        errorPage: '/login',
        supportedLanguages: SUPPORTED_LANGUAGES,
    };

    // The session length and the two sign-in rules come from the resolved config: the env var where one is set
    // (AUTH_SESSION_MAX_AGE, AUTH_REQUIRE_EMAIL_VERIFIED, AUTH_DISABLE_CREDENTIALS), else `features.authBehavior` in
    // ottabase.config.ts. Reading only the env vars left the file's values with no effect. Every
    // route that asks one of these questions asks it here, so the answers cannot drift.
    const behavior = getOttabaseConfig(env).features.authBehavior;
    if (behavior.sessionMaxAge > 0) options.sessionMaxAge = behavior.sessionMaxAge;
    if (behavior.requireEmailVerified) {
        options.requireVerifiedEmail = true;
    }
    // `isCredentialsConfigured` is what the login page hides the password form on. It reads the env
    // var a little more widely ("yes"), so it is asked here too: a hidden form is a refused password.
    if (behavior.disableCredentials || !isCredentialsConfigured(env as never)) {
        options.disableCredentials = true;
    }

    // An app that creates users ahead of an email invite lets Google/GitHub sign them in to that row
    // (`features.authBehavior.oauthClaimsUnclaimedUsers`; off by default).
    options.oauthClaimsUnclaimedUsers = behavior.oauthClaimsUnclaimedUsers;

    // Sign-in links through the app's own mailer, so DEMO_MODE holds them like any other mail to a stranger.
    options.mailer = () => resolveAppMailer(env);

    // Clear RBAC cache when user signs out so stale permissions aren't served
    options.onSignOut = async (_userId: string) => {
        if (!env.OBCF_KV) return;
        await invalidateCacheByPrefix(env.OBCF_KV, 'rbac:');
    };

    // On sign-in, activate any pending email invites (org + group) for this user so an invitee who
    // signs up is immediately a member. No-op until email invites exist.
    options.onSignIn = async ({ userId, email }) => {
        if (!env.OBCF_D1 || !email) return;
        try {
            registerConnection('default', createD1Driver(env.OBCF_D1));
            await Promise.all([
                OrganizationMember.activatePendingInvites(userId, email),
                UserGroupMember.activatePendingInvites(userId, email),
            ]);
            // Invites may have just granted memberships — drop this user's cached
            // security-context lookups so the new org/groups are visible immediately
            // instead of after MEMBERSHIP_CACHE_TTL_SECONDS.
            await invalidateMembershipCache(env.OBCF_KV, userId);
        } catch (error) {
            console.warn(
                JSON.stringify({
                    event: 'pending_invite_activation_failed',
                    error: redactErrorForLog(error),
                }),
            );
        }

        // Every account gets a workspace, whichever way it signed in (credentials sign-up already
        // provisions one). Not caught: @ottabase/auth turns a throw here into a refused sign-in,
        // because an account without its organization is not a successful sign-in.
        const organizationId = await ensurePersonalOrganization({
            userId,
            email,
            appId: getOttabaseConfig(env).appId,
        });
        if (organizationId) {
            await invalidateMembershipCache(env.OBCF_KV, userId);
            await sendDemoWelcomeEmail(env, email);
        }

        // Tell the bus, after provisioning. Never refuses the sign-in (see emitAccountEvent).
        await emitAccountEvent(env, 'user.signed-in', { userId, email, organizationId: organizationId ?? null });
        await recordAudit(env, request, {
            userId,
            userEmail: email, // Null above for everybody who had a workspace already: theirs is the one the session is about to get
            organizationId: organizationId ?? (await signInOrganization(env, userId)),
            action: 'login',
            resourceType: 'auth',
            resourceId: userId,
            status: 'success',
        });
    };

    // An account in use: every page load reads the session, so this is told to the bus at most once
    // an hour per account (per isolate; a subscriber that counts activity dedupes the rest).
    options.onSession = async ({ userId, email }) => {
        const now = Date.now();
        if (now - (seenAt.get(userId) ?? 0) < SEEN_EVERY_MS) return;
        if (seenAt.size >= SEEN_TRACKED) seenAt.clear();
        seenAt.set(userId, now);
        await emitAccountEvent(env, 'user.seen', { userId, email: email ?? '' });
    };

    // OAuth and magic-link accounts are created (and verified) inside @ottabase/auth, which tells
    // the bus through this. The env is this request's: the one the bus and its subscribers expect.
    options.emit = async (_env, name, payload) => {
        await emitAccountEvent<keyof AuthEvents>(env, name, payload);
        if (name === 'user.created') await recordSignUp(env, request, payload as AuthEvents['user.created']);
    };

    // Authenticator apps and passkeys carry the app's name; a package (an organization's two-factor
    // policy) may require two-factor of a person from a date, in the organization they work in.
    options.appName = getOttabaseConfig(env).appName;
    options.secondFactorRequiredFrom = (_env, input) => packages.secondFactorRequiredFrom(env, input);

    return options;
}

/** Best-effort, as the audit row it is for: a sign-in is not refused because its row lacks an organization. */
async function signInOrganization(env: CloudflareEnv, userId: string): Promise<string | undefined> {
    try {
        return (await sessionOrganizationOf(userId, env as never)) ?? undefined;
    } catch {
        return undefined;
    }
}

/** The audit row of a new account, whichever way it was made. */
export async function recordSignUp(
    env: CloudflareEnv,
    request: Request | undefined,
    account: AuthEvents['user.created'],
): Promise<void> {
    await recordAudit(env, request, {
        userId: account.userId,
        userEmail: account.email,
        organizationId: account.organizationId ?? undefined,
        action: 'signup',
        resourceType: 'auth',
        resourceId: account.userId,
        metadata: { with: account.method },
        status: 'success',
    });
}

/** When each account was last told to the bus as seen, in this isolate. Bounded: cleared when full. */
const seenAt = new Map<string, number>();
const SEEN_EVERY_MS = 60 * 60 * 1000;
const SEEN_TRACKED = 5_000;

/** The account events on the app's bus. `@ottabase/auth` emits the first two through `options.emit`. */
type AccountEvents = AuthEvents & {
    'user.signed-in': { userId: string; email: string; organizationId: string | null };
    'user.seen': { userId: string; email: string };
};

/**
 * Tell the bus about an account: `user.created`, `user.verified`, `user.signed-in`. Packages
 * that keep a timeline or run sequences subscribe without the auth flow knowing them.
 * Best-effort: a listener's failure never fails the sign-up, the verification or the sign-in.
 */
export async function emitAccountEvent<K extends keyof AccountEvents>(
    env: CloudflareEnv,
    name: K,
    payload: AccountEvents[K],
): Promise<void> {
    const organizationId = (payload as { organizationId?: string | null }).organizationId ?? null;
    try {
        await events.emit(env, name, payload, {
            actor: { userId: payload.userId, organizationId, appId: getOttabaseConfig(env).appId },
        });
    } catch (error) {
        console.warn(JSON.stringify({ event: 'account_event_failed', name, error: redactErrorForLog(error) }));
    }
}

/**
 * TTL (seconds) for cached membership lookups powering the security context.
 *
 * 300s matches the RBAC permission cache precedent. The TTL is only the
 * FALLBACK bound (custom code that mutates memberships without calling
 * invalidateMembershipCache): every in-app mutation path invalidates eagerly —
 * sign-in invite activation, admin member invite/update/remove, org creation,
 * and generic CRUD on membership models (see ottaorm-crud.ts). Raising this
 * further buys little (an active user refreshes once per TTL anyway) while
 * widening the blast radius of any missed invalidation.
 */
const MEMBERSHIP_CACHE_TTL_SECONDS = 300;

export class SecurityContextUnavailableError extends ServiceError {
    public readonly membershipScope: 'organization' | 'group';

    constructor(membershipScope: 'organization' | 'group', internalCause?: unknown) {
        super('Security context temporarily unavailable', 503, {
            code: 'SECURITY_CONTEXT_UNAVAILABLE',
            internalCause,
        });
        this.name = 'SecurityContextUnavailableError';
        this.membershipScope = membershipScope;
    }
}

function normalizeMembershipIds(value: unknown): string[] {
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        throw new Error('Membership resolver returned an invalid result');
    }

    return [...new Set(value)];
}

/**
 * Read-through cached membership lookup (KV in front of D1).
 *
 * KV is strictly an optimization: malformed/stale-unreadable cache data falls
 * back to one authoritative D1 lookup, and cache writes are best-effort. Keeping
 * cache and source failures separate avoids accidentally retrying a failed D1
 * query and ensures a cache outage cannot weaken membership resolution.
 */
async function cachedMembershipLookup(
    kv: CloudflareEnv['OBCF_KV'] | undefined,
    key: string,
    fetcher: () => Promise<string[]>,
): Promise<string[]> {
    if (kv) {
        try {
            const cached = await kv.get(key, 'text');
            if (cached !== null) {
                return normalizeMembershipIds(JSON.parse(cached));
            }
        } catch {
            // Cache reads and malformed cached values never replace the authoritative lookup.
        }
    }

    const memberships = normalizeMembershipIds(await fetcher());

    if (kv) {
        try {
            await kv.put(key, JSON.stringify(memberships), {
                expirationTtl: MEMBERSHIP_CACHE_TTL_SECONDS,
            });
        } catch {
            // Membership was resolved authoritatively; a failed cache write must not fail the request.
        }
    }

    return memberships;
}

/**
 * Drop a user's cached membership lookups (member-orgs + all member-groups keys).
 *
 * Call after ANY membership mutation (grant, role/status change, removal) so the
 * change takes effect on the next request instead of after MEMBERSHIP_CACHE_TTL_SECONDS.
 * Best-effort: failures are swallowed — the TTL still bounds staleness, and KV's
 * eventual consistency means cross-colo propagation can take up to ~60s regardless.
 */
export async function invalidateMembershipCache(
    kv: CloudflareEnv['OBCF_KV'] | undefined,
    userId: string | undefined | null,
): Promise<void> {
    if (!kv || !userId) return;
    try {
        await Promise.all([
            invalidateCache(kv, userKey('auth', userId, 'member-orgs')),
            invalidateCacheByPrefix(kv, userKey('auth', userId, 'member-groups')),
        ]);
    } catch {
        // Best-effort — TTL bounds staleness if KV invalidation fails.
    }
}

/**
 * Bump a user's session profile-version counter so their NEXT getSession re-reads the KV session
 * snapshot from D1 (see refreshSnapshotIfStale in @ottabase/auth). Call after ANY server mutation
 * of a session-reflected field (name/image/emailVerified/org/roles/permissions/membership) so live
 * sessions reflect the change instead of serving the stale snapshot until the cookie JWT expires.
 *
 * Best-effort: a KV failure only delays the refresh to the next natural bump. The write itself is
 * the package's (`bumpProfileVersion` in @ottabase/auth/backend, one key, TTL the session max-age);
 * this wrapper adds the app's argument order, the missing-user no-op and the swallow.
 */
export async function bumpProfileVersion(env: CloudflareEnv, userId: string | undefined | null): Promise<void> {
    if (!env.OBCF_KV || !userId) return;
    try {
        // With the options, so the key lives as long as the longest session it has to refresh
        await bumpSessionProfileVersion(userId, env as never, getAuthOptions(env));
    } catch (error) {
        console.warn(
            JSON.stringify({
                event: 'profile_version_bump_failed',
                error: redactErrorForLog(error),
            }),
        );
    }
}

/**
 * After a system-role RECONCILE (the `/__bootstrap__/seed` self-heal): drop RBAC caches and refresh
 * the sessions whose authority could have changed, so a healed permission set — and the derived
 * `platformAdmin` flag — takes effect without waiting out the ~30-day JWT.
 *
 * Bounded on purpose (Cloudflare Workers cap subrequests per invocation): it bumps only the
 * SYSTEM-SCOPED platform_owner holder set, which is tiny (usually one), and which is exactly the
 * security-critical, control-plane session. Org-scoped role holders (e.g. every user's personal
 * `owner`) are far too many to bump in one request AND their stale grants are org-bounded (RLS keeps
 * them to their own tenant), so they are intentionally left to refresh on next sign-in.
 */
export async function reconcileSystemRoleSessions(env: CloudflareEnv): Promise<void> {
    if (!env.OBCF_KV) return;
    try {
        await invalidateCacheByPrefix(env.OBCF_KV, 'rbac:');
    } catch {
        // Non-fatal — TTL bounds staleness.
    }
    try {
        const { PLATFORM_OWNER_ROLE_NAME, Role, UserRole } = await import('@ottabase/ottaorm/models');
        const platformOwnerRole = await Role.findByName(PLATFORM_OWNER_ROLE_NAME);
        if (!platformOwnerRole) return;
        const holders = await UserRole.where({ roleId: platformOwnerRole.get('id') as string });
        const userIds = [...new Set(holders.map((h) => String(h.get('userId'))).filter(Boolean))];
        await Promise.allSettled(userIds.map((userId) => bumpProfileVersion(env, userId)));
    } catch (error) {
        console.warn(
            JSON.stringify({
                event: 'platform_owner_session_reconcile_failed',
                error: redactErrorForLog(error),
            }),
        );
    }
}

export async function getSecurityContext(
    request: Request,
    session: any | null,
    env?: CloudflareEnv,
): Promise<SecurityContext> {
    const url = new URL(request.url);

    const userId = session?.user?.id;

    let organizationId: string | null = null;

    // Explicit PLATFORM scope: a platform admin may act on platform-owned rows
    // (organizationId NULL — e.g. the platform's own blog in org mode) by sending
    // x-org-id: platform. This must override every other resolution path,
    // including the session's active org — that is the point of the switch.
    // For anyone else the sentinel is simply ignored (it is never a real org id).
    const orgHeaderRaw = request.headers.get('x-org-id');
    const explicitPlatformScope = session?.user?.platformAdmin === true && orgHeaderRaw === PLATFORM_ORG_SENTINEL;

    if (!explicitPlatformScope) {
        if (session?.user?.organizationId) {
            organizationId = session.user.organizationId;
        }

        if (!organizationId) {
            if (orgHeaderRaw && orgHeaderRaw !== 'null' && orgHeaderRaw !== PLATFORM_ORG_SENTINEL) {
                organizationId = orgHeaderRaw;
            }
        }
    }

    if (!organizationId && !explicitPlatformScope) {
        const host = request.headers.get('host') || url.hostname;
        const subdomain = host.split('.')[0];
        if (subdomain && subdomain !== 'www' && subdomain !== 'localhost' && !host.startsWith('127.0.0.1')) {
            organizationId = `org-${subdomain}`;
        }
    }

    if (!organizationId && !explicitPlatformScope) {
        const orgQuery = url.searchParams.get('organizationId');
        if (orgQuery && orgQuery !== 'null') {
            organizationId = orgQuery;
        }
    }

    // App scope is trusted server configuration. A browser-controlled x-app-id
    // header must never select an RLS partition.
    const configAppId = env ? getOttabaseConfig(env).appId : undefined;
    const appId = configAppId || 'web';
    const roles = session?.user?.roles as string[] | undefined;
    const permissions = session?.user?.permissions as string[] | undefined;
    // Scope-aware platform-admin flag (derived server-side from a SYSTEM-scoped grant). RLS
    // AdminOnly policies gate on this, NOT on role names — see packages/ottaorm rls/types.ts.
    const platformAdmin = session?.user?.platformAdmin === true;

    // Collect the organization IDs the user can access — ACTIVE MEMBERSHIPS only (organizationIdsForUser
    // no longer trusts the never-cleared Organization.ownerId; see that method for why).
    // Always keep the resolved list — INCLUDING when it is empty. An empty array is a positive
    // "this user belongs to zero organizations", which fails closed below. The RLS engine denies
    // BOTH an empty list and an unresolved (`undefined`) one for any org-scoped operation, so a
    // signed-in context must always carry this list; only anonymous callers (no org) go without.
    let memberOrganizationIds: string[] | undefined;
    if (userId) {
        try {
            memberOrganizationIds = await cachedMembershipLookup(
                env?.OBCF_KV,
                userKey('auth', userId, 'member-orgs'),
                () => OrganizationMember.organizationIdsForUser(userId),
            );
        } catch (error) {
            throw new SecurityContextUnavailableError('organization', error);
        }
    }

    // Defense-in-depth: never honor an active org the user isn't actually a member of.
    // The active org arrives via session/header/subdomain/query and is otherwise unverified,
    // so this is what prevents an X-Org-Id (or stale session) value from granting cross-tenant
    // access. (The ottaorm RLS engine also enforces this when memberOrganizationIds is passed.)
    // `Array.isArray` (not a truthiness check) so a resolved-but-empty list still drops the org:
    // a user with no memberships can never validate any active org.
    if (
        userId &&
        organizationId &&
        Array.isArray(memberOrganizationIds) &&
        !memberOrganizationIds.includes(organizationId)
    ) {
        organizationId = null;
    }

    // An ANONYMOUS caller has no membership to validate against, so a header/subdomain/query org
    // would otherwise reach RLS unverified and scope tenant-filtered reads to whichever org the
    // caller named. Anonymous requests never get an org partition; routes that legitimately serve
    // anonymous org-owned data (comments) derive the org from the target row instead.
    if (!userId) {
        organizationId = null;
    }

    // Group IDs the user can access (active memberships + groups they created). Powers the
    // membership-scoped RLS for user_groups / user_group_members, resolved against the final
    // organizationId so it is scoped to the active org.
    // Cache key includes the VALIDATED organizationId (it may have been nulled by the
    // membership check above) — do not parallelize this with the org lookup.
    let memberGroupIds: string[] | undefined;
    if (userId) {
        try {
            memberGroupIds = await cachedMembershipLookup(
                env?.OBCF_KV,
                userKey('auth', userId, 'member-groups', organizationId ?? 'none'),
                () => UserGroup.groupIdsForUser(userId, organizationId ?? undefined),
            );
        } catch (error) {
            throw new SecurityContextUnavailableError('group', error);
        }
    }

    return {
        userId,
        organizationId,
        appId,
        roles,
        permissions,
        platformAdmin,
        memberOrganizationIds,
        memberGroupIds,
    };
}

/**
 * The organizations, of those given, whose two-factor policy holds this person back: the policy's
 * date has come and they have no second factor.
 *
 * A session is asked this about the organization it is ACTIVE in, and is confined there. A route
 * that acts on another organization, one named in the URL, a query or a row, has to ask about
 * that one: otherwise an admin of a strict organization keeps running it from their own workspace,
 * where no policy applies.
 *
 * The policy is asked with the sign-in method of the session on this request, read from its
 * cookie: the same value the session check used, so the two never disagree about the active
 * organization, and a policy that exempts a way of signing in (single sign-on) exempts it here
 * too. A request with no session of this user's (a token caller) asks with null, the strictest
 * answer a policy gives. With no policy this is one in-memory call per organization. A failed
 * lookup is a 503, never "no policy".
 */
export async function organizationsHoldingBack(
    env: CloudflareEnv,
    request: Request,
    userId: string,
    organizationIds: readonly string[],
): Promise<Set<string>> {
    const held = new Set<string>();
    try {
        const identity = await readSessionIdentity(request, env as never);
        const signInMethod = identity?.userId === userId ? identity.signInMethod : null;
        const now = Date.now();
        // One policy question per organization, asked together: a route may name several.
        const ids = [...new Set(organizationIds)];
        const answers = await Promise.all(
            ids.map((organizationId) =>
                packages.secondFactorRequiredFrom(env, { userId, organizationId, signInMethod }),
            ),
        );
        const due = ids.filter((_, i) => typeof answers[i] === 'number' && now >= (answers[i] as number));
        if (due.length > 0 && !(await Authenticator.hasTwoFactor(userId))) {
            for (const organizationId of due) held.add(organizationId);
        }
    } catch (error) {
        throw new SecurityContextUnavailableError('organization', error);
    }
    return held;
}

/** Whether one organization's two-factor policy holds this person back. See `organizationsHoldingBack`. */
export async function secondFactorHeldBack(
    env: CloudflareEnv,
    request: Request,
    userId: string,
    organizationId: string,
): Promise<boolean> {
    return (await organizationsHoldingBack(env, request, userId, [organizationId])).has(organizationId);
}

/**
 * The security context of a token holder (an agent's API key, the in-app assistant): one user
 * acting in the one organization the token names, nothing a request header can widen.
 *
 * Unlike a session it leaves system-scoped grants out entirely: no `platformAdmin`, no `*:*`
 * from a platform role, and `memberOrganizationIds` is that organization alone, so RLS never
 * reaches the user's other tenants. A platform owner's token is an ordinary member's.
 *
 * Null when the user is gone, is held back by the organization's two-factor policy (as their
 * session would be), or is no longer an active member of that organization (the membership
 * list is the same cached lookup a session uses, so a removal takes effect when the member
 * routes invalidate it, and within its TTL otherwise). Throws `SecurityContextUnavailableError`
 * when membership cannot be resolved: a 503, never "no restrictions".
 */
export async function securityContextFor(
    principal: { userId: string; organizationId: string },
    env: CloudflareEnv,
): Promise<SecurityContext | null> {
    const { userId, organizationId } = principal;
    // Platform authority is never delegated: its grants live in 'system', so a token never acts there.
    if (organizationId === SYSTEM_ORGANIZATION_ID) return null;
    let memberships: string[];
    try {
        memberships = await cachedMembershipLookup(env.OBCF_KV, userKey('auth', userId, 'member-orgs'), () =>
            OrganizationMember.organizationIdsForUser(userId),
        );
    } catch (error) {
        throw new SecurityContextUnavailableError('organization', error);
    }
    if (!memberships.includes(organizationId)) return null;

    let user: User | null;
    try {
        user = await User.find(userId);
    } catch (error) {
        // A failed lookup is a 503, never "no such user": the docstring's promise.
        throw new SecurityContextUnavailableError('organization', error);
    }
    if (!user) return null;

    // An organization's two-factor policy confines a token holder: once its date has come, a
    // person without a second factor is confined in the app, and a key or a connection they made
    // earlier must not go on working around that. With no policy (no package sets one) this is
    // one in-memory call. A failed lookup is a 503, never "no policy".
    //
    // A token has no sign-in of its own, so the question asked is whether ANY way this person
    // signs in would give them an unconfined session: a second factor of their own, or a linked
    // account the policy exempts. That union is LOOSER than one session: a member of an SSO
    // organization keeps their keys through the exemption even though their password session is
    // confined (stamping the minting session's sign-in method on the key would close that).
    // Linked accounts are matched by their stored `provider`. SSO links store the sign-in method
    // itself (`sso:<connectionId>`), so the Pro exemption matches; an OAuth link stores the bare
    // provider (`google`) while its sessions say `oauth:google`, so a policy written for OAuth
    // sign-ins never exempts a token. That mismatch fails closed and stays: do not "fix" it by
    // mapping, it would widen the union above. `due(null)` must be the strictest answer a policy
    // gives: the kernel hook documents that contract.
    let confined = false;
    try {
        const due = async (signInMethod: string | null) => {
            const from = await packages.secondFactorRequiredFrom(env, { userId, organizationId, signInMethod });
            return typeof from === 'number' && Date.now() >= from;
        };
        if ((await due(null)) && !(await Authenticator.hasTwoFactor(userId))) {
            const providers = (await Account.forUser(userId)).map((account) => String(account.get('provider') ?? ''));
            const exempt = await Promise.all(providers.filter(Boolean).map(async (provider) => !(await due(provider))));
            confined = !exempt.some(Boolean);
        }
    } catch (error) {
        throw new SecurityContextUnavailableError('organization', error);
    }
    if (confined) return null;

    // The organization's grants only, read the way a session reads them (packages/auth
    // session-store.ts: role names for RLS `requiredRoles`, each role's permissions), minus the
    // system-scope roles a session adds.
    const roleNames = new Set<string>();
    const permissions = new Set<string>();
    try {
        for (const role of await user.roles({ organizationId })) {
            roleNames.add(String(role.get('name')));
            for (const permission of role.getPermissions()) permissions.add(permission);
        }
    } catch (error) {
        throw new SecurityContextUnavailableError('organization', error);
    }

    let memberGroupIds: string[];
    try {
        memberGroupIds = await cachedMembershipLookup(
            env.OBCF_KV,
            userKey('auth', userId, 'member-groups', organizationId),
            () => UserGroup.groupIdsForUser(userId, organizationId),
        );
    } catch (error) {
        throw new SecurityContextUnavailableError('group', error);
    }

    return {
        userId,
        organizationId,
        appId: getOttabaseConfig(env).appId || 'web',
        roles: [...roleNames],
        permissions: [...permissions],
        platformAdmin: false,
        memberOrganizationIds: [organizationId],
        memberGroupIds,
    };
}

export async function getUserLinkedAccounts(
    userId: string,
): Promise<Array<{ provider: string; type: string; createdAt: number | null }>> {
    const accounts = await Account.forUser(userId);
    return accounts.map((account) => {
        const json = account.toJson();
        return {
            provider: json.provider ?? 'unknown',
            type: json.type ?? 'oauth',
            createdAt: json.createdAt ? new Date(json.createdAt).getTime() : null,
        };
    });
}
