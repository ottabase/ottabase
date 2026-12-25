import { OrganizationMember, Role, User, UserRole } from '@ottabase/ottaorm/models';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAdminUserById, handleAdminUsers, handleAdminUserSearch } from '../admin-users';

vi.mock('../../lib/admin-guard', () => ({
    requireAdminAccess: vi.fn(),
}));

import { requireAdminAccess } from '../../lib/admin-guard';

describe('handleAdminUserSearch', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns an empty list for short queries without hitting the database', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'admin-1',
            userEmail: null,
            platformAdmin: false,
            organizationId: 'org-1',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        const searchSpy = vi.spyOn(User, 'search');

        const response = await handleAdminUserSearch({
            request: new Request('http://localhost/api/admin/users/search?q=a&organizationId=org-1'),
            env: {},
        } as any);

        expect(requireAdminAccess).toHaveBeenCalledWith(expect.anything(), { scope: 'either' });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: [] });
        expect(searchSpy).not.toHaveBeenCalled();

        searchSpy.mockRestore();
    });

    it('returns an empty list for org admins when query is not an email', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'admin-1',
            userEmail: null,
            platformAdmin: false,
            organizationId: 'org-1',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        const searchSpy = vi.spyOn(User, 'search');

        const response = await handleAdminUserSearch({
            request: new Request('http://localhost/api/admin/users/search?q=ada&limit=5&organizationId=org-1'),
            env: {},
        } as any);

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: [] });
        expect(searchSpy).not.toHaveBeenCalled();

        searchSpy.mockRestore();
    });

    it('allows org admins to lookup exact email only', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'admin-1',
            userEmail: null,
            platformAdmin: false,
            organizationId: 'org-1',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        const searchSpy = vi.spyOn(User, 'search').mockResolvedValue([
            {
                toJson: () => ({
                    id: 'user_123',
                    name: 'Ada Lovelace',
                    email: 'ada@example.com',
                    image: 'https://example.com/ada.png',
                    createdAt: Date.now(),
                }),
            } as any,
        ]);

        const response = await handleAdminUserSearch({
            request: new Request(
                'http://localhost/api/admin/users/search?q=ada@example.com&limit=5&organizationId=org-1',
            ),
            env: {},
        } as any);

        expect(searchSpy).toHaveBeenCalledWith('ada@example.com', ['email'], undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
            limit: 5,
        });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            data: [
                {
                    id: 'user_123',
                    name: 'Ada Lovelace',
                    email: 'ada@example.com',
                    image: 'https://example.com/ada.png',
                },
            ],
        });

        searchSpy.mockRestore();
    });

    it('keeps a system-scoped admin without the platform grant to exact-email lookup', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'admin-2',
            userEmail: null,
            platformAdmin: false,
            organizationId: 'system',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        const searchSpy = vi.spyOn(User, 'search').mockResolvedValue([] as any);

        const response = await handleAdminUserSearch({
            request: new Request('http://localhost/api/admin/users/search?q=ada&limit=5'),
            env: {},
        } as any);

        expect(searchSpy).not.toHaveBeenCalled();
        expect(await response.json()).toEqual({ data: [] });

        searchSpy.mockRestore();
    });

    it('allows a platform admin broad search by name, email, or id, whatever organization they act in', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'admin-1',
            userEmail: null,
            platformAdmin: true,
            organizationId: 'org-workspace',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        const searchSpy = vi.spyOn(User, 'search').mockResolvedValue([] as any);

        const response = await handleAdminUserSearch({
            request: new Request('http://localhost/api/admin/users/search?q=ada&limit=5'),
            env: {},
        } as any);

        expect(searchSpy).toHaveBeenCalledWith('ada', ['name', 'email', 'id'], undefined, {
            orderBy: 'createdAt',
            orderDirection: 'desc',
            limit: 5,
        });
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: [] });

        searchSpy.mockRestore();
    });

    it('returns the auth failure response when admin access is denied', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue(new Response('Forbidden', { status: 403 }));

        const response = await handleAdminUserSearch({
            request: new Request('http://localhost/api/admin/users/search?q=ada'),
            env: {},
        } as any);

        expect(response.status).toBe(403);
    });
});

describe('handleAdminUserById', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(UserRole, 'where').mockResolvedValue([]);
    });

    it('exposes only memberships for organizations the caller also belongs to', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'platform-owner-1',
            userEmail: null,
            platformAdmin: true,
            organizationId: 'system',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        vi.spyOn(User, 'find').mockResolvedValue({ toJson: () => ({ id: 'target-user', email: 't@e.com' }) } as any);
        // Caller shares only org-shared with the target; org-secret must be filtered out.
        vi.spyOn(OrganizationMember, 'organizationIdsForUser').mockResolvedValue(['org-shared']);
        vi.spyOn(OrganizationMember, 'where').mockResolvedValue([
            { toJson: () => ({ userId: 'target-user', organizationId: 'org-shared', role: 'member' }) },
            { toJson: () => ({ userId: 'target-user', organizationId: 'org-secret', role: 'owner' }) },
        ] as any);
        const row = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] });
        const grants = vi
            .spyOn(UserRole, 'where')
            .mockImplementation(
                async (where: any) =>
                    (where.organizationId.$in.includes('org-shared')
                        ? [row({ userId: 'target-user', organizationId: 'org-shared', roleId: 'r-editor' })]
                        : []) as any,
            );
        vi.spyOn(Role, 'where').mockResolvedValue([
            { ...row({ id: 'r-editor', name: 'editor' }), getPermissions: () => ['posts:*'] },
        ] as any);

        const response = await handleAdminUserById(
            { request: new Request('http://localhost/api/admin/users/target-user'), env: {} } as any,
            'target-user',
        );

        expect(response.status).toBe(200);
        const body = (await response.json()) as any;
        // A member of the team who was granted another role: the page answers from the grant
        expect(body.data.memberships).toEqual([
            { userId: 'target-user', organizationId: 'org-shared', role: 'member', grantedRoles: ['editor'] },
        ]);
        // Nothing was asked about the organization the caller is not in
        expect(JSON.stringify(grants.mock.calls)).not.toContain('org-secret');
    });

    it('returns no memberships when the caller shares no organization with the target', async () => {
        vi.mocked(requireAdminAccess).mockResolvedValue({
            user: {},
            userId: 'platform-owner-1',
            userEmail: null,
            platformAdmin: true,
            organizationId: 'system',
            appId: 'web',
            rbac: {} as any,
            session: {},
        });
        vi.spyOn(User, 'find').mockResolvedValue({ toJson: () => ({ id: 'target-user' }) } as any);
        vi.spyOn(OrganizationMember, 'organizationIdsForUser').mockResolvedValue([]);
        vi.spyOn(OrganizationMember, 'where').mockResolvedValue([
            { toJson: () => ({ userId: 'target-user', organizationId: 'org-secret', role: 'owner' }) },
        ] as any);

        const response = await handleAdminUserById(
            { request: new Request('http://localhost/api/admin/users/target-user'), env: {} } as any,
            'target-user',
        );

        expect(response.status).toBe(200);
        const body = (await response.json()) as any;
        expect(body.data.memberships).toEqual([]);
    });
});

describe('handleAdminUsers', () => {
    it('says who runs the platform, from system roles alone and in one query for the page', async () => {
        vi.clearAllMocks();
        vi.mocked(requireAdminAccess).mockResolvedValue({ userId: 'platform-owner-1' } as any);
        const row = (values: Record<string, unknown>) => ({ get: (key: string) => values[key], toJson: () => values });
        vi.spyOn(User, 'paginate').mockResolvedValue({
            data: [row({ id: 'u1' }), row({ id: 'u2' })],
            total: 2,
            page: 1,
            perPage: 25,
        } as any);
        const grants = vi
            .spyOn(UserRole, 'where')
            .mockResolvedValue([row({ userId: 'u1', organizationId: 'system', roleId: 'r1' })] as any);
        vi.spyOn(Role, 'where').mockResolvedValue([
            { ...row({ id: 'r1', name: 'platform_owner' }), getPermissions: () => ['*:*'] },
        ] as any);

        const response = await handleAdminUsers({
            request: new Request('http://localhost/api/admin/users'),
            env: {},
        } as any);
        const { data } = (await response.json()) as any;

        expect(data).toEqual([
            expect.objectContaining({ id: 'u1', systemRoles: ['platform_owner'], platformAdmin: true }),
            expect.objectContaining({ id: 'u2', systemRoles: [], platformAdmin: false }),
        ]);
        expect(grants).toHaveBeenCalledOnce();
        expect(grants.mock.calls[0][0]).toMatchObject({ organizationId: { $in: ['system'] } });
    });
});
