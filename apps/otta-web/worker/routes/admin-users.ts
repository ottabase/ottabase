import { MAX_SEARCH_TERM_BYTES } from '@ottabase/ottaorm';
import { OrganizationMember, PLATFORM_ADMIN_PERMISSION, Role, User, UserRole } from '@ottabase/ottaorm/models';
import { errorResponse } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';
import { paginatedJsonResponse, parsePaginationParams } from '@ottabase/utils/pagination';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { SYSTEM_ORGANIZATION_ID } from '@ottabase/rbac/admin-guard';
import { requireAdminAccess } from '../lib/admin-guard';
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

    return jsonResponse({
        data: {
            ...withImage(user.toJson()),
            ...(await systemStanding([userId]))(userId),
            memberships,
        },
    });
}
