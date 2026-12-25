import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    members: [] as unknown[],
    useParams: vi.fn(() => ({ organizationId: 'org-123' })),
    useOrganizationMembers: vi.fn(),
    changeRole: vi.fn(),
    changeStatus: vi.fn(),
    remove: vi.fn(),
    navigate: vi.fn(async () => window.history.replaceState(null, '', '/admin/access/organizations')),
}));

vi.mock('@/hooks/useRBAC', () => ({
    useOrganization: () => ({
        data: { id: 'org-123', name: 'Fernhill', slug: 'fernhill', plan: 'pro', status: 'active' },
        isLoading: false,
    }),
    useOrganizationMembers: mocks.useOrganizationMembers,
    useInviteMember: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useUpdateMemberRole: () => ({ mutate: mocks.changeRole, isPending: false }),
    useUpdateMemberStatus: () => ({ mutate: mocks.changeStatus, isPending: false }),
    useRemoveMember: () => ({ mutate: mocks.remove, isPending: false }),
}));

vi.mock('@/lib/api', () => ({ api: vi.fn(), getErrorMessage: () => 'error', isApiError: () => false }));
vi.mock('@/ottabase/state/appState', async () => {
    const { atom } = await import('jotai');
    return { organizationIdAtom: atom<string | null>(null) };
});
vi.mock('@/components/ErrorBoundary', () => ({ ApiErrorDisplay: () => null }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({
        to,
        children,
        activeOptions: _options,
        ...props
    }: {
        to: string;
        children: ReactNode;
        activeOptions?: unknown;
    }) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
    useLocation: () => ({ pathname: '/admin/access/organizations/org-123/members' }),
    useParams: mocks.useParams,
    useNavigate: () => mocks.navigate,
}));

import { organizationIdAtom } from '@/ottabase/state/appState';
import { Toaster } from '@ottabase/ui';
import { getDefaultStore } from 'jotai';
import { OrganizationMembersPage } from '../OrganizationMembersPage';

const store = getDefaultStore();

const ANA = {
    id: 'm1',
    userId: 'u1',
    organizationId: 'org-123',
    role: 'member',
    status: 'active',
    user: { id: 'u1', name: 'Ana', email: 'ana@example.com', image: null },
};
const INVITED = {
    id: 'm2',
    userId: null,
    invitedEmail: 'new@example.com',
    organizationId: 'org-123',
    role: 'admin',
    status: 'invited',
};

describe('OrganizationMembersPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        store.set(organizationIdAtom, null);
        window.history.replaceState(null, '', '/admin/access/organizations/org-123/members');
        mocks.members = [];
        mocks.useOrganizationMembers.mockImplementation(() => ({
            data: {
                data: mocks.members,
                pagination: { page: 1, perPage: 25, total: mocks.members.length, totalPages: 1 },
            },
            isLoading: false,
            isRefetching: false,
            error: null,
            refetch: vi.fn(),
        }));
    });

    it('uses route params for organization context', () => {
        render(<OrganizationMembersPage />);

        expect(mocks.useParams).toHaveBeenCalledWith({ strict: false });
        expect(mocks.useOrganizationMembers).toHaveBeenCalledWith('org-123', 1);
        expect(store.get(organizationIdAtom)).toBe('org-123');
    });

    it('says that everything now happens in this organization, and takes that back', async () => {
        store.set(organizationIdAtom, 'org-home');
        render(
            <>
                <Toaster />
                <OrganizationMembersPage />
            </>,
        );
        await screen.findByText('You are now working in Fernhill');
        expect(store.get(organizationIdAtom)).toBe('org-123');

        fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
        await waitFor(() => expect(store.get(organizationIdAtom)).toBe('org-home'));
        expect(mocks.navigate).toHaveBeenCalledWith({ to: '/admin/access/organizations' });
    });

    it('is titled with the organization and leads to its settings by an absolute route', () => {
        render(<OrganizationMembersPage />);

        expect(screen.getByRole('heading', { level: 1, name: 'Fernhill' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
            'href',
            '/admin/access/organizations/org-123/settings',
        );
        expect(screen.getByRole('link', { name: 'Members' })).toHaveAttribute('aria-current', 'page');
    });

    it('changes the place and the access of a member, and neither of an invitation', () => {
        mocks.members = [ANA, INVITED];
        render(<OrganizationMembersPage />);

        fireEvent.change(screen.getByLabelText('Place of Ana'), { target: { value: 'admin' } });
        expect(mocks.changeRole.mock.calls[0][0]).toEqual({ userId: 'u1', role: 'admin', organizationId: 'org-123' });
        fireEvent.click(screen.getByRole('switch', { name: 'Access of Ana' }));
        expect(mocks.changeStatus.mock.calls[0][0]).toEqual({
            userId: 'u1',
            status: 'suspended',
            organizationId: 'org-123',
        });

        const invitation = screen.getByText('new@example.com').closest('tr')!;
        expect(within(invitation).queryByRole('combobox')).toBeNull();
        expect(within(invitation).queryByRole('switch')).toBeNull();
    });

    it('asks before it withdraws an invitation, and Cancel leaves it alone', () => {
        mocks.members = [INVITED];
        render(<OrganizationMembersPage />);

        const withdraw = () =>
            fireEvent.click(screen.getByRole('button', { name: 'Withdraw the invitation to new@example.com' }));
        withdraw();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(mocks.remove).not.toHaveBeenCalled();

        withdraw();
        fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
        expect(mocks.remove.mock.calls[0][0]).toEqual({
            memberId: 'm2',
            userId: undefined,
            organizationId: 'org-123',
        });
    });
});
