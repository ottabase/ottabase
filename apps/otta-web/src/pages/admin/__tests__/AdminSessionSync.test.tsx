import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));

vi.mock('@/lib/auth', () => ({
    isOrgAdmin: () => true,
    isPlatformAdmin: () => true,
    useSession,
}));

// The overview's figures come through the query client; this test is about session sync only.
vi.mock('@ottabase/ottaorm/client', async (original) => ({
    ...(await original<object>()),
    useApiQuery: () => ({ data: undefined, isPending: false, isError: false }),
}));

vi.mock('@/ottabase/config/admin-nav', () => ({
    getEnabledAdminNav: () => [],
}));

vi.mock('@tanstack/react-router', () => ({
    Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
    useLocation: () => ({ pathname: '/admin' }),
}));

// The frame names the browser tab after the brand, which is not what this test is about
vi.mock('@/components/SEOHead', () => ({ useAreaTitle: () => {}, usePageTitle: () => {} }));

import { AdminLayout } from '@/components/admin/AdminLayout';
import { AdminIndexPage } from '../AdminIndexPage';

describe('admin session synchronization', () => {
    beforeEach(() => {
        useSession.mockReset();
        useSession.mockReturnValue({ user: null });
    });

    it('reads the shared session without initiating another sync', () => {
        render(
            <AdminLayout>
                <AdminIndexPage />
            </AdminLayout>,
        );

        expect(screen.getByRole('heading', { level: 1, name: 'Nothing needs you' })).toBeTruthy();
        expect(useSession.mock.calls.length).toBeGreaterThanOrEqual(2);
        // An argument would be a request to sync: the frame and the page only read
        expect(useSession.mock.calls.every((args) => args.length === 0)).toBe(true);
    });
});
