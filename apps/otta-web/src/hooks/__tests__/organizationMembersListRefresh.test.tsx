/**
 * The organization members list (useOrganizationMembers, a useApiQuery under the
 * 'organization_members' entity) must reload after a member mutation succeeds.
 * Real OttaQueryProvider + QueryClient and the real useRBAC hooks; only the API client is a
 * stand-in, backed by a small stateful members store.
 */
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The acting admin is not the affected member, so no session refresh is involved.
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ user: { id: 'u_admin' }, refreshSession: vi.fn() }),
}));

import { useOrganizationMembers, useRemoveMember, useUpdateMemberRole } from '../useRBAC';

let members: Array<{ id: string; userId: string; organizationId: string; role: string; status: string }> = [];
const calls: Array<{ url: string; method: string }> = [];

const api = vi.fn(async (url: string, init?: { method?: string; body?: any }) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    const one = url.match(/\/members\/([^/?]+)$/);
    if (method === 'DELETE' && one) {
        members = members.filter((m) => m.id !== decodeURIComponent(one[1]));
        return { success: true };
    }
    if (method === 'PATCH' && one) {
        const m = members.find((x) => x.userId === decodeURIComponent(one[1]));
        if (m) Object.assign(m, init?.body);
        return { data: m };
    }
    return {
        data: members.map((m) => ({ ...m })),
        pagination: { page: 1, perPage: 25, total: members.length, totalPages: 1 },
    };
});

function Wrapper({ children }: { children: ReactNode }) {
    return (
        <OttaQueryProvider
            apiClient={api as any}
            visibilityScope={{ appId: 'test-app', organizationId: 'org-1', principalId: 'u_admin' }}
        >
            {children}
        </OttaQueryProvider>
    );
}

const listGets = () => calls.filter((c) => c.method === 'GET' && c.url.includes('/members?')).length;

describe('Organization members list after a member mutation', () => {
    beforeEach(() => {
        calls.length = 0;
        members = [
            { id: 'm1', userId: 'u_admin', organizationId: 'org-1', role: 'owner', status: 'active' },
            { id: 'm2', userId: 'u_other', organizationId: 'org-1', role: 'member', status: 'active' },
        ];
    });

    it('reloads the list (and drops the row) after removing a member', async () => {
        const { result } = renderHook(() => ({ list: useOrganizationMembers('org-1'), remove: useRemoveMember() }), {
            wrapper: Wrapper,
        });
        await waitFor(() => expect(result.current.list.data?.data).toHaveLength(2));
        const before = listGets();

        await act(async () => {
            await result.current.remove.mutateAsync({ memberId: 'm2', userId: 'u_other', organizationId: 'org-1' });
        });
        expect(members.map((m) => m.id)).toEqual(['m1']); // the server removed it
        await act(async () => {
            await new Promise((r) => setTimeout(r, 200));
        });

        expect({
            listReloaded: listGets() > before,
            rows: result.current.list.data?.data.map((m) => m.id),
        }).toEqual({ listReloaded: true, rows: ['m1'] });
    });

    it('shows the new role after a role change', async () => {
        const { result } = renderHook(
            () => ({ list: useOrganizationMembers('org-1'), changeRole: useUpdateMemberRole() }),
            { wrapper: Wrapper },
        );
        await waitFor(() => expect(result.current.list.data?.data).toHaveLength(2));

        await act(async () => {
            await result.current.changeRole.mutateAsync({ userId: 'u_other', role: 'admin', organizationId: 'org-1' });
        });
        await act(async () => {
            await new Promise((r) => setTimeout(r, 200));
        });

        expect(result.current.list.data?.data.find((m) => m.userId === 'u_other')?.role).toBe('admin');
    });
});
