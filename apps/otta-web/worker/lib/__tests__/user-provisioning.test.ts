import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ensurePersonalOrganization,
    provisionDefaultOrganizationForUser,
    signupRoleFallbacks,
} from '../user-provisioning';

const mocks = vi.hoisted(() => ({
    organizationFindBySlug: vi.fn(),
    organizationCreate: vi.fn(),
    organizationDelete: vi.fn(),
    membershipWhere: vi.fn(),
    membershipCreate: vi.fn(),
    ensureDefaultRoles: vi.fn(),
    roleFindByName: vi.fn(),
    brandKitFirst: vi.fn(),
    brandKitCreate: vi.fn(),
    mappingWhere: vi.fn(),
    mappingCreate: vi.fn(),
    userFind: vi.fn(),
}));

vi.mock('@ottabase/brand-engine', () => ({
    DEFAULT_ROUTE_MAPPINGS: [],
    UNNAMED_BRAND: 'My App',
}));

vi.mock('@ottabase/brand-engine/persistence', () => ({
    BrandKit: {
        first: mocks.brandKitFirst,
        create: mocks.brandKitCreate,
    },
    LayoutRouteMapping: {
        where: mocks.mappingWhere,
        create: mocks.mappingCreate,
    },
}));

vi.mock('@ottabase/ottaorm/models', () => ({
    Organization: {
        findBySlug: mocks.organizationFindBySlug,
        create: mocks.organizationCreate,
        delete: mocks.organizationDelete,
    },
    OrganizationMember: {
        where: mocks.membershipWhere,
        create: mocks.membershipCreate,
    },
    Role: {
        ensureDefaultRoles: mocks.ensureDefaultRoles,
        findByName: mocks.roleFindByName,
    },
    User: {
        find: mocks.userFind,
    },
}));

function model(values: Record<string, unknown>) {
    return {
        get: (key: string) => values[key],
    };
}

function createUser() {
    return {
        get: vi.fn((key: string) => (key === 'id' ? 'user-1' : null)),
        assignRole: vi.fn().mockResolvedValue(undefined),
    };
}

describe('provisionDefaultOrganizationForUser', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.organizationFindBySlug.mockResolvedValue(undefined);
        mocks.organizationCreate.mockResolvedValue(model({ id: 'org-1' }));
        mocks.organizationDelete.mockResolvedValue(true);
        mocks.membershipWhere.mockResolvedValue([]);
        mocks.membershipCreate.mockResolvedValue(model({ id: 'membership-1' }));
        mocks.ensureDefaultRoles.mockResolvedValue([]);
        mocks.roleFindByName.mockResolvedValue(model({ id: 'owner-role', name: 'owner' }));
        mocks.brandKitFirst.mockResolvedValue(model({ id: 'brand-kit-1' }));
        mocks.mappingWhere.mockResolvedValue([model({ id: 'mapping-1' })]);
    });

    it('creates an active owner membership and matching organization-scoped owner grant', async () => {
        const user = createUser();

        await expect(
            provisionDefaultOrganizationForUser({
                user,
                email: 'founder@example.com',
                name: 'Founder',
                assignedBy: 'system',
                appId: 'otta-web',
            }),
        ).resolves.toMatchObject({
            organizationId: 'org-1',
            organizationRole: 'owner',
            assignedRole: 'owner',
        });

        expect(mocks.membershipCreate).toHaveBeenCalledWith({
            userId: 'user-1',
            organizationId: 'org-1',
            role: 'owner',
            status: 'active',
        });
        expect(mocks.membershipWhere).toHaveBeenCalledWith(
            { userId: 'user-1', status: 'active', role: 'owner' },
            { orderBy: 'createdAt', orderDirection: 'asc', limit: 1 },
        );
        expect(user.assignRole).toHaveBeenCalledWith('owner-role', 'system', 'org-1');
        expect(mocks.organizationDelete).not.toHaveBeenCalled();
    });

    it('takes a name of any length, and leaves the brand kit without a name of its own', async () => {
        const name = 'Alexander Maximilian Theodore Ravindranathan Iyer '.repeat(3).trim();
        mocks.brandKitFirst.mockResolvedValue(undefined);
        await provisionDefaultOrganizationForUser({
            user: createUser(),
            name,
            assignedBy: 'system',
            appId: 'otta-web',
        });

        const created = mocks.organizationCreate.mock.calls[0]![0] as { name: string; slug: string };
        // The model's limits (Organization.fields): 100 and 50, with room for a number after the slug
        expect(created.name.length).toBeLessThanOrEqual(100);
        expect(created.slug.length).toBeLessThanOrEqual(42);
        expect(created.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(mocks.brandKitCreate).toHaveBeenCalledWith(expect.objectContaining({ brandName: 'My App' }));
    });

    it('deletes a newly-created organization and rejects when membership creation fails', async () => {
        const user = createUser();
        mocks.membershipCreate.mockRejectedValueOnce(new Error('membership insert failed'));

        await expect(
            provisionDefaultOrganizationForUser({
                user,
                organizationRole: 'owner',
                roleFallbacks: ['owner'],
            }),
        ).rejects.toThrow('membership insert failed');

        expect(mocks.organizationDelete).toHaveBeenCalledWith('org-1');
        expect(mocks.ensureDefaultRoles).not.toHaveBeenCalled();
        expect(user.assignRole).not.toHaveBeenCalled();
    });

    it('fails closed and compensates the tenant when no requested RBAC role can be resolved', async () => {
        const user = createUser();
        mocks.roleFindByName.mockResolvedValueOnce(null);

        await expect(
            provisionDefaultOrganizationForUser({
                user,
                organizationRole: 'owner',
                roleFallbacks: ['owner'],
            }),
        ).rejects.toThrow('None of the requested organization roles exist: owner');

        expect(mocks.organizationDelete).toHaveBeenCalledWith('org-1');
        expect(user.assignRole).not.toHaveBeenCalled();
    });

    it('fails closed and compensates the tenant when the scoped role grant cannot be written', async () => {
        const user = createUser();
        user.assignRole.mockRejectedValueOnce(new Error('role grant failed'));

        await expect(
            provisionDefaultOrganizationForUser({
                user,
                organizationRole: 'owner',
                roleFallbacks: ['owner'],
            }),
        ).rejects.toThrow('role grant failed');

        expect(mocks.organizationDelete).toHaveBeenCalledWith('org-1');
    });

    it('keeps optional brand seeding non-blocking after the required tenant security facts succeed', async () => {
        const user = createUser();
        mocks.brandKitFirst.mockRejectedValue(new Error('brand storage unavailable'));

        const result = await provisionDefaultOrganizationForUser({
            user,
            organizationRole: 'owner',
            roleFallbacks: ['owner'],
        });

        expect(result).toMatchObject({
            organizationId: 'org-1',
            assignedRole: 'owner',
        });
        expect(result).not.toHaveProperty('brandSetupError');

        expect(user.assignRole).toHaveBeenCalledWith('owner-role', undefined, 'org-1');
        expect(mocks.organizationDelete).not.toHaveBeenCalled();
    });
});

describe('ensurePersonalOrganization', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.organizationFindBySlug.mockResolvedValue(undefined);
        mocks.organizationCreate.mockResolvedValue(model({ id: 'org-new' }));
        mocks.membershipCreate.mockResolvedValue(model({ id: 'membership-1' }));
        mocks.ensureDefaultRoles.mockResolvedValue([]);
        mocks.roleFindByName.mockResolvedValue(model({ id: 'owner-role', name: 'owner' }));
        mocks.brandKitFirst.mockResolvedValue(model({ id: 'brand-kit-1' }));
        mocks.mappingWhere.mockResolvedValue([model({ id: 'mapping-1' })]);
    });

    it('leaves a user with any active membership alone (an accepted invite, an earlier sign-up)', async () => {
        mocks.membershipWhere.mockResolvedValue([model({ organizationId: 'org-invited', role: 'member' })]);

        await expect(
            ensurePersonalOrganization({ userId: 'user-1', email: 'a@example.com', appId: 'app' }),
        ).resolves.toBeNull();
        expect(mocks.userFind).not.toHaveBeenCalled();
        expect(mocks.organizationCreate).not.toHaveBeenCalled();
    });

    it('gives a user with no membership an owned workspace', async () => {
        mocks.membershipWhere.mockResolvedValue([]);
        mocks.userFind.mockResolvedValue(createUser());

        await expect(
            ensurePersonalOrganization({ userId: 'user-1', email: 'a@example.com', appId: 'app' }),
        ).resolves.toBe('org-new');
        expect(mocks.membershipCreate).toHaveBeenCalledWith(
            expect.objectContaining({ userId: 'user-1', organizationId: 'org-new', role: 'owner', status: 'active' }),
        );
    });

    it('throws when the user cannot be loaded, so the sign-in is refused', async () => {
        mocks.membershipWhere.mockResolvedValue([]);
        mocks.userFind.mockResolvedValue(null);

        await expect(ensurePersonalOrganization({ userId: 'ghost', email: null, appId: null })).rejects.toThrow(
            'User not found',
        );
    });
});

describe('signupRoleFallbacks', () => {
    it('makes a sign-up owner of its own workspace by default (features.authBehavior.signupRole)', () => {
        expect(signupRoleFallbacks()).toEqual(['owner']);
    });
});
