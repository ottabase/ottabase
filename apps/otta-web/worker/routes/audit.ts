import { getSession } from '@ottabase/auth/backend';
import { errorResponse } from '@ottabase/utils/http-errors';
import { paginatedJsonResponse, parsePaginationParams } from '@ottabase/utils/pagination';
import { requireAdminAccess, SYSTEM_ORGANIZATION_ID } from '../lib/admin-guard';
import { getAuthOptions, organizationsHoldingBack } from '../lib/auth-utils';
import { requireSignedIn } from '../lib/utils';
import type { ApiRouteContext } from './router';

export interface AuditRouteContext {
    request: Request;
    env: CloudflareEnv;
    url: URL;
}

export async function handleAuditLogs(context: AuditRouteContext): Promise<Response> {
    const { env, request, url } = context;

    if (!env.OBCF_D1) {
        return errorResponse('D1 database binding not configured', 500, {
            code: 'CONFIG_ERROR',
        });
    }

    const session = await getSession(request, env as any, getAuthOptions(env));
    const userId = session?.user?.id;

    const authError = requireSignedIn(userId);
    if (authError) return authError;

    const sessionUser = session?.user as any | undefined;
    const userOrgId = sessionUser?.organizationId as string | undefined;

    // Admin status is validated against the live RBAC context, not the session snapshot's
    // role names — role names alone are ambiguous ('owner' exists in every personal org).
    // Non-admins fall through to seeing their own rows only. No dev bypass: wrangler.jsonc's
    // top-level ENVIRONMENT is 'development', so a deploy without --env would otherwise hand
    // every signed-in user every tenant's audit rows.
    const adminAuth = await requireAdminAccess(context as unknown as ApiRouteContext, { scope: 'either' });
    const adminContext = adminAuth && !(adminAuth instanceof Response) ? adminAuth : null;
    const isAdmin = adminContext !== null;

    // Audit rows are tenant data: admins, the platform owner included, see every row only for
    // organizations they are an active owner or admin of. Passing the admin guard is not enough for
    // that: everyone is an admin of their own workspace, and being a plain member of another
    // organization must show them their own rows there and nobody else's. A platform admin additionally sees
    // platform-level rows (organization_id 'system' or NULL), but never another tenant's rows.
    // "Platform admin" is the SYSTEM-scoped grant, not the organization the caller is acting in:
    // a signed-in owner is always acting in a real organization, their workspace.
    const isSystemAdmin = adminContext?.platformAdmin === true;
    let allowedOrgIds: string[] = [];
    // Organizations the caller is only a member of: their own rows, as a non-admin sees them.
    const ownRowOrgIds: string[] = [];
    if (adminContext && userId) {
        const memberships = await env.OBCF_D1.prepare(
            `SELECT organization_id, role FROM organization_members WHERE user_id = ? AND status = 'active'`,
        )
            .bind(userId)
            .all<any>();
        // An organization whose two-factor policy holds the caller back counts as one they are not in:
        // the session is only confined for the organization it is active in, and these are the others.
        const rows = memberships.results || [];
        const heldBack = await organizationsHoldingBack(
            env,
            request,
            userId,
            rows.map((row) => String(row.organization_id)),
        );
        for (const row of rows) {
            const organizationId = String(row.organization_id);
            if (heldBack.has(organizationId)) continue;
            const runsIt = row.role === 'owner' || row.role === 'admin';
            (runsIt ? allowedOrgIds : ownRowOrgIds).push(organizationId);
        }
        if (isSystemAdmin && !allowedOrgIds.includes(SYSTEM_ORGANIZATION_ID)) {
            allowedOrgIds.push(SYSTEM_ORGANIZATION_ID);
        }
    }

    const { page, perPage } = parsePaginationParams(url.searchParams);
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const action = url.searchParams.get('action') || '';
    const resourceType = url.searchParams.get('entityType') || '';
    const requestedUserId = url.searchParams.get('userId') || '';
    const requestedOrgId = url.searchParams.get('organizationId') || '';

    const effectiveUserId = isAdmin ? requestedUserId || null : userId;

    const conditions: string[] = [];
    const values: any[] = [];

    if (effectiveUserId) {
        conditions.push('user_id = ?');
        values.push(effectiveUserId);
    }

    if (!isAdmin) {
        if (userOrgId) {
            conditions.push('organization_id = ?');
            values.push(userOrgId);
        }
    } else if (requestedOrgId) {
        if (allowedOrgIds.includes(requestedOrgId)) {
            conditions.push('organization_id = ?');
            values.push(requestedOrgId);
        } else if (ownRowOrgIds.includes(requestedOrgId)) {
            conditions.push('organization_id = ? AND user_id = ?');
            values.push(requestedOrgId, userId);
        } else {
            return errorResponse('Forbidden', 403, { code: 'FORBIDDEN' });
        }
    } else {
        const orgClauses: string[] = [];
        if (allowedOrgIds.length > 0) {
            orgClauses.push(`organization_id IN (${allowedOrgIds.map(() => '?').join(', ')})`);
            values.push(...allowedOrgIds);
        }
        if (ownRowOrgIds.length > 0) {
            orgClauses.push(`(organization_id IN (${ownRowOrgIds.map(() => '?').join(', ')}) AND user_id = ?)`);
            values.push(...ownRowOrgIds, userId);
        }
        if (isSystemAdmin) {
            orgClauses.push('organization_id IS NULL');
        }
        conditions.push(orgClauses.length > 0 ? `(${orgClauses.join(' OR ')})` : '0 = 1');
    }

    if (action) {
        conditions.push('action = ?');
        values.push(action);
    }

    if (resourceType) {
        conditions.push('resource_type = ?');
        values.push(resourceType);
    }

    if (search) {
        const like = `%${search}%`;
        conditions.push(
            `(LOWER(user_email) LIKE ? OR user_id IN (SELECT id FROM users WHERE LOWER(email) LIKE ?) OR LOWER(resource_type) LIKE ? OR LOWER(resource_id) LIKE ? OR LOWER(action) LIKE ?)`,
        );
        values.push(like, like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * perPage;

    const countResult = await env.OBCF_D1.prepare(`SELECT count(*) as total FROM audit_logs ${whereClause}`)
        .bind(...values)
        .first<any>();

    const total = Number(countResult?.total || 0);

    const results = await env.OBCF_D1.prepare(
        `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
        .bind(...values, perPage, offset)
        .all<any>();

    // Not every writer knows the address (an API key acts by account id alone), and a row that names nobody would
    // read as something the app did by itself.
    const rows = results.results || [];
    const unnamed = [...new Set(rows.filter((row) => row.user_id && !row.user_email).map((row) => row.user_id))];
    if (unnamed.length > 0) {
        const people = await env.OBCF_D1.prepare(
            `SELECT id, email FROM users WHERE id IN (SELECT value FROM json_each(?))`,
        )
            .bind(JSON.stringify(unnamed))
            .all<{ id: string; email: string | null }>();
        const emails = new Map(people.results.map((person) => [person.id, person.email]));
        for (const row of rows) row.user_email ||= emails.get(row.user_id) ?? null;
    }

    return paginatedJsonResponse({
        data: rows,
        total,
        page,
        perPage,
        path: url.pathname + url.search,
    });
}
