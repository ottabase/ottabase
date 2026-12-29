import { requireCsrf, requireRecentSignIn, resetTwoFactor, revokeAllUserSessions } from '@ottabase/auth/backend';
import { sendTemplatedEmail } from '@ottabase/email';
import { MAX_SEARCH_TERM_BYTES } from '@ottabase/ottaorm';
import {
    Authenticator,
    OrganizationMember,
    PLATFORM_ADMIN_PERMISSION,
    Role,
    User,
    UserRole,
} from '@ottabase/ottaorm/models';
import { errorResponse, redactErrorForLog } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { paginatedJsonResponse, parsePaginationParams } from '@ottabase/utils/pagination';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { SYSTEM_ORGANIZATION_ID } from '@ottabase/rbac/admin-guard';
import { registerAppEmailTemplates } from '../../src/email/templates';
import { requireAdminAccess } from '../lib/admin-guard';
import { getAuthOptions, resolveMailer } from '../lib/auth-utils';
import { logMailRefused } from '../lib/email-provider';
import type { ApiRouteContext } from './router';

function parseSearchLimit(rawValue: string | null): number {
    const parsed = Number.parseInt(rawValue || '', 10);
    if (!Number.isFinite(parsed)) return 12;
    return Math.min(25, Math.max(1, parsed));
}

/** A user row as admin views show it: `image` is the uploaded avatar, else the provider's picture. */
function withImage(record: Record<string, unknown>): Record<string, unknown> {
    return { ...record, image: User.imageUrl(record) };
}

interface SystemStanding {
    /** Names of the roles held in the system organization. Roles in other organizations are not said here. */
    systemRoles: string[];
    platformAdmin: boolean;
}

/** The roles these people were granted in these organizations, in two queries. */
async function rolesGranted(
    userIds: string[],
    organizationIds: string[],
): Promise<(userId: unknown, organizationId: unknown) => Role[]> {
    const grants =
        userIds.length && organizationIds.length
            ? await UserRole.where({ userId: { $in: userIds }, organizationId: { $in: organizationIds } })
            : [];
    const roleIds = [...new Set(grants.map((grant) => String(grant.get('roleId'))))];
    const roles = new Map(
        (roleIds.length ? await Role.where({ id: { $in: roleIds } }) : []).map((role) => [
            String(role.get('id')),
            role,
        ]),
    );
    return (userId, organizationId) =>
        grants
            .filter((grant) => grant.get('userId') === userId && grant.get('organizationId') === organizationId)
            .map((grant) => roles.get(String(grant.get('roleId'))))
            .filter((role) => role !== undefined);
}

/**
 * What each of these people may do on the platform. Platform admin is worked out from the permissions of system roles, as
 * the session does (@ottabase/auth session-store), so the two cannot disagree.
 */
async function systemStanding(userIds: string[]): Promise<(userId: unknown) => SystemStanding> {
    const granted = await rolesGranted(userIds, [SYSTEM_ORGANIZATION_ID]);
    return (userId) => {
        const held = granted(userId, SYSTEM_ORGANIZATION_ID);
        return {
            systemRoles: held.map((role) => String(role.get('name'))),
            platformAdmin: hasGrantedPermission(
                new Set(held.flatMap((role) => role.getPermissions())),
                PLATFORM_ADMIN_PERMISSION,
            ),
        };
    };
}

/**
 * GET /api/admin/users?page=1&per_page=25&search=... - List users with server-side pagination (admin only)
 */
export async function handleAdminUsers(context: ApiRouteContext): Promise<Response> {
    const auth = await requireAdminAccess(context, { scope: 'system' });
    if (auth instanceof Response) return auth;

    const url = new URL(context.request.url);
    const { page, perPage, search } = parsePaginationParams(url.searchParams, {
        defaults: { perPage: 25, orderBy: 'createdAt', order: 'desc' },
    });
    if (search && new TextEncoder().encode(search).byteLength > MAX_SEARCH_TERM_BYTES) {
        return errorResponse('Search term is too long', 400, { code: 'INVALID_SEARCH' });
    }

    let paginationResult;
    if (search) {
        paginationResult = await User.searchPaginate(search, ['name', 'email'], page, perPage, undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
        });
    } else {
        paginationResult = await User.paginate(page, perPage, undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
        });
    }

    const standing = await systemStanding(paginationResult.data.map((u) => String(u.get('id'))));
    return paginatedJsonResponse({
        data: paginationResult.data.map((u) => ({ ...withImage(u.toJson()), ...standing(u.get('id')) })),
        total: paginationResult.total,
        page: paginationResult.page,
        perPage: paginationResult.perPage,
        path: url.pathname + url.search,
    });
}

/**
 * GET /api/admin/users/search?q=... - Search users for org membership invites (admin only)
 */
export async function handleAdminUserSearch(context: ApiRouteContext): Promise<Response> {
    const auth = await requireAdminAccess(context, { scope: 'either' });
    if (auth instanceof Response) return auth;

    const url = new URL(context.request.url);
    const query = (url.searchParams.get('q') || '').trim();
    if (new TextEncoder().encode(query).byteLength > MAX_SEARCH_TERM_BYTES) {
        return errorResponse('Search term is too long', 400, { code: 'INVALID_SEARCH' });
    }

    if (query.length < 2) {
        return jsonResponse({ data: [] });
    }

    const limit = parseSearchLimit(url.searchParams.get('limit'));
    // A platform admin by grant, not by the organization they are acting in: the platform owner is
    // usually acting in their own workspace, and a system-scoped role without the platform admin
    // permission must not search every tenant's users.
    const isSystemAdmin = auth.platformAdmin;

    // For everyone else, only allow exact-email lookup to avoid broad cross-tenant enumeration.
    let users;
    if (!isSystemAdmin) {
        if (!query.includes('@')) {
            return jsonResponse({ data: [] });
        }

        const candidateUsers = await User.search(query, ['email'], undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
            limit: 5,
        });

        const normalizedQuery = query.toLowerCase();
        users = candidateUsers.filter((user) => {
            const record = user.toJson() as { email?: string | null };
            return (record.email || '').toLowerCase() === normalizedQuery;
        });
    } else {
        users = await User.search(query, ['name', 'email', 'id'], undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
            limit,
        });
    }

    return jsonResponse({
        data: users.map((user) => {
            const record = user.toJson() as {
                id: string;
                name?: string | null;
                email?: string | null;
                avatarKey?: string | null;
                image?: string | null;
            };

            return {
                id: record.id,
                name: record.name ?? null,
                email: record.email ?? null,
                image: User.imageUrl(record),
            };
        }),
    });
}

/**
 * GET /api/admin/users/:id - Get a single user by ID (admin only)
 */
export async function handleAdminUserById(context: ApiRouteContext, userId: string): Promise<Response> {
    const auth = await requireAdminAccess(context, { scope: 'system' });
    if (auth instanceof Response) return auth;

    const user = await User.find(userId);
    if (!user) {
        return errorResponse('User not found', 404, { code: 'NOT_FOUND' });
    }

    // Fetch the target user's org memberships, but expose only the ones for organizations the
    // CALLER also belongs to. The global user directory is intentional platform-admin capability,
    // but a platform owner must not be able to enumerate which tenants a user belongs to beyond the
    // orgs they share — that is the same cross-tenant roster data gated in the org-members and
    // audit routes (reached here via a user id instead of an org id).
    let memberships: any[] = [];
    try {
        const callerOrgIds = auth.userId
            ? new Set(await OrganizationMember.organizationIdsForUser(auth.userId))
            : new Set<string>();
        const members = await OrganizationMember.where({ userId });
        const shared = members.map((m) => m.toJson()).filter((m: any) => callerOrgIds.has(m.organizationId));
        // The place on the team and the roles granted there are two things: only the roles carry permissions
        const granted = await rolesGranted(
            [userId],
            shared.map((m: any) => m.organizationId),
        );
        memberships = shared.map((m: any) => ({
            ...m,
            grantedRoles: granted(userId, m.organizationId).map((role) => String(role.get('name'))),
        }));
    } catch {
        // organization_members table may not exist yet
    }

    // The page stands without it: it then says that it could not be read
    const factors = await Authenticator.listForUser(userId)
        .then((rows) => rows.filter((row) => row.confirmedAt != null))
        .catch(() => null);

    return jsonResponse({
        data: {
            ...withImage(user.toJson()),
            ...(await systemStanding([userId]))(userId),
            memberships,
            // What stands between their password and a session. Counts only: a passkey's name is theirs.
            twoFactor: factors && {
                app: factors.some((row) => row.kind === 'totp'),
                passkeys: factors.filter((row) => row.kind === 'passkey').length,
            },
        },
    });
}

/**
 * POST /api/admin/users/:userId/two-factor/reset: take every sign-in factor off an account (authenticator app,
 * passkeys, recovery codes) and sign it out everywhere. For a person who lost their device, and for an account whose
 * only factor is one a stranger added: its owner cannot sign in to remove it, and whoever holds that factor, or the
 * lost device, is still signed in until the sessions end too. A platform admin only, with the CSRF token the pages
 * send, signed in within the last 15 minutes, so a borrowed session or another site cannot do it. Their own two-factor
 * is theirs to turn off on their security page, which knows the rules of their organization. The person is told by
 * mail.
 */
export async function handleAdminUserTwoFactorReset(context: ApiRouteContext, userId: string): Promise<Response> {
    const { env, request } = context;
    const auth = await requireAdminAccess(context, { scope: 'system' });
    if (auth instanceof Response) return auth;

    const body = (await request.json().catch(() => ({}))) as { csrfToken?: unknown };
    const forged = await requireCsrf(request, env as never, body?.csrfToken);
    if (forged) return forged;

    const user = await User.find(userId);
    if (!user) return errorResponse('User not found', 404, { code: 'NOT_FOUND' });
    if (auth.userId === userId) {
        return errorResponse('Turn your own two-factor off on your security page', 400, { code: 'OWN_ACCOUNT' });
    }

    // Last, so nobody signs in again for a reset that would be refused anyway
    const options = getAuthOptions(env);
    const stale = await requireRecentSignIn(request, env as never, options);
    if (stale) return stale;

    let removed: boolean;
    try {
        ({ removed } = await resetTwoFactor(userId, env as never, options));
    } catch (error) {
        // The factors are deleted before the sessions are told (KV). When that last step fails they are gone all the
        // same, and the sessions end below: go on, so that the person still hears of it.
        if (await Authenticator.hasTwoFactor(userId)) throw error;
        console.error(JSON.stringify({ event: 'admin_two_factor_reset_incomplete', error: redactErrorForLog(error) }));
        removed = true;
    }
    // Whoever holds the factor that was not theirs, or the lost device, is signed in with it
    await revokeAllUserSessions(userId, env as never, options);
    if (removed) await mailTwoFactorReset(user, context);
    return jsonResponse({ data: { removed, signedOut: true } });
}

/** Best-effort: the reset is done, and a mail that fails is logged. */
async function mailTwoFactorReset(user: User, { env, request }: ApiRouteContext): Promise<void> {
    try {
        const email = user.get('email');
        const { mailer, from } = await resolveMailer(env);
        if (!mailer || typeof email !== 'string' || !email) return;
        const securityUrl = new URL('/security', env.AUTH_URL || request.url);
        registerAppEmailTemplates();
        const subject = 'Two-factor sign-in was turned off for your account';
        const sent = await sendTemplatedEmail(mailer, {
            from,
            to: email,
            template: 'minimalist',
            subject,
            variables: {
                subject,
                header: subject,
                body: `<p>An administrator removed your authenticator app, your passkeys and your recovery codes, and signed you out on every device. Sign in again the way you usually do: you are not asked for a second step.</p>
<p>You can turn two-factor on again on your <a href="${securityUrl.toString()}">security page</a>.</p>`,
                footer: `<p>If you did not ask for this, change your password and contact the people who run this app.</p>`,
            },
        });
        if (!sent.success) logMailRefused('two-factor-reset', sent);
    } catch (error) {
        console.error(JSON.stringify({ event: 'admin_two_factor_reset_mail_failed', error: redactErrorForLog(error) }));
    }
}
