import { beforeEach, describe, expect, it, vi } from 'vitest';

const getRequestContext = vi.fn();
const getSecurityContext = vi.fn();
const hasPermission = vi.fn();
const secondFactorHeldBack = vi.fn();

vi.mock('@ottabase/rbac/request-context', () => ({
    getRequestContext: (...args: unknown[]) => getRequestContext(...args),
}));

vi.mock('@ottabase/rbac/admin-guard', () => ({
    hasPermission: (...args: unknown[]) => hasPermission(...args),
    isPlatformAdmin: vi.fn(),
}));

vi.mock('../auth-utils', () => ({
    getAuthOptions: vi.fn(),
    getSecurityContext: (...args: unknown[]) => getSecurityContext(...args),
    secondFactorHeldBack: (...args: unknown[]) => secondFactorHeldBack(...args),
}));

vi.mock('../db-utils', () => ({
    initDbConnection: vi.fn(),
}));

import { canManagePostInOrg, requireContentPermission, requireStudioAdminForScope } from '../content-guard';

function context(headers?: HeadersInit) {
    const request = new Request('http://127.0.0.1:3003/api/blog/photo-journals', {
        method: 'POST',
        headers,
    });
    return {
        request,
        env: { OBCF_D1: {}, OBCF_KV: {}, APP_ID: 'otta-web' },
        url: new URL(request.url),
    } as any;
}

describe('requireContentPermission', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('returns the canonical platform security context instead of the RBAC system sentinel', async () => {
        const session = {
            user: {
                id: 'owner-1',
                organizationId: 'org-personal',
                permissions: ['*:*'],
                platformAdmin: true,
            },
        };
        const reqCtx = {
            session,
            user: { id: 'owner-1' },
            userId: 'owner-1',
            organizationId: 'system',
            appId: 'web',
            roles: ['platform_owner'],
            permissions: ['*:*'],
            systemRoles: ['platform_owner'],
            systemPermissions: ['*:*'],
            isAuthenticated: true,
            isSystemScope: true,
        };
        const canonical = {
            userId: 'owner-1',
            organizationId: null,
            appId: 'otta-web',
            roles: ['platform_owner'],
            permissions: ['*:*'],
            platformAdmin: true,
            memberOrganizationIds: ['org-personal'],
        };
        getRequestContext.mockResolvedValue(reqCtx);
        hasPermission.mockReturnValue(true);
        getSecurityContext.mockResolvedValue(canonical);
        const ctx = context({ 'x-org-id': 'platform' });

        const result = await requireContentPermission(ctx, 'posts:create');

        expect(result).toEqual({ session, securityContext: canonical });
        expect(getSecurityContext).toHaveBeenCalledWith(ctx.request, session, ctx.env);
        expect((result as any).securityContext).not.toBe(reqCtx);
    });

    it('preserves a membership-validated organization context for an author', async () => {
        const session = {
            user: {
                id: 'author-1',
                organizationId: 'org-1',
                permissions: ['posts:create', 'posts:update'],
                platformAdmin: false,
            },
        };
        getRequestContext.mockResolvedValue({
            session,
            user: { id: 'author-1' },
            organizationId: 'org-1',
            permissions: ['posts:create', 'posts:update'],
            isAuthenticated: true,
        });
        hasPermission.mockReturnValue(true);
        const canonical = {
            userId: 'author-1',
            organizationId: 'org-1',
            appId: 'otta-web',
            permissions: ['posts:create', 'posts:update'],
            platformAdmin: false,
            memberOrganizationIds: ['org-1'],
        };
        getSecurityContext.mockResolvedValue(canonical);

        const result = await requireContentPermission(context(), 'posts:create');

        expect(result).toEqual({ session, securityContext: canonical });
    });

    it('denies a missing permission before resolving the write security context', async () => {
        getRequestContext.mockResolvedValue({
            session: { user: { id: 'member-1' } },
            user: { id: 'member-1' },
            organizationId: 'org-1',
            permissions: ['*:read'],
            isAuthenticated: true,
        });
        hasPermission.mockReturnValue(false);

        const result = await requireContentPermission(context(), 'posts:create');

        expect(result).toBeInstanceOf(Response);
        expect((result as Response).status).toBe(403);
        expect(getSecurityContext).not.toHaveBeenCalled();
    });
});

describe('an organization named by the request and its two-factor policy', () => {
    // An admin of org-strict, acting from another workspace: the grant is read in org-strict.
    const adminOfTarget = () => {
        getRequestContext.mockResolvedValue({
            session: { user: { id: 'admin-1' } },
            user: { id: 'admin-1' },
            organizationId: 'org-strict',
            permissions: ['org:admin'],
            isAuthenticated: true,
        });
        hasPermission.mockReturnValue(true);
    };

    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('refuses the Studio of an organization whose policy holds the caller back', async () => {
        adminOfTarget();
        secondFactorHeldBack.mockResolvedValue(true);
        const ctx = context();

        const result = await requireStudioAdminForScope(ctx, { organizationId: 'org-strict' });

        expect(result).toBeInstanceOf(Response);
        expect((result as Response).status).toBe(403);
        expect(((await (result as Response).json()) as { code?: string }).code).toBe('SECOND_FACTOR_REQUIRED');
        expect(secondFactorHeldBack).toHaveBeenCalledWith(ctx.env, ctx.request, 'admin-1', 'org-strict');
        expect(getSecurityContext).not.toHaveBeenCalled();
    });

    it('opens the Studio when the policy does not hold the caller back', async () => {
        adminOfTarget();
        secondFactorHeldBack.mockResolvedValue(false);
        getSecurityContext.mockResolvedValue({ userId: 'admin-1' });

        const result = await requireStudioAdminForScope(context(), { organizationId: 'org-strict' });

        expect(result).not.toBeInstanceOf(Response);
        expect(result).toMatchObject({ securityContext: { userId: 'admin-1' } });
    });

    it('answers the same for a post of that organization', async () => {
        adminOfTarget();
        secondFactorHeldBack.mockResolvedValue(true);
        expect(await canManagePostInOrg(context(), { organizationId: 'org-strict' })).toBe(false);

        secondFactorHeldBack.mockResolvedValue(false);
        expect(await canManagePostInOrg(context(), { organizationId: 'org-strict' })).toBe(true);
    });

    it('refuses the post when the policy cannot be read', async () => {
        adminOfTarget();
        secondFactorHeldBack.mockRejectedValue(new Error('policy lookup failed'));
        expect(await canManagePostInOrg(context(), { organizationId: 'org-strict' })).toBe(false);
    });
});
