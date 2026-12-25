/**
 * Demo seeding writes sample content into the app, so it is a platform-owner
 * setup step. The server gate (POST /api/blog/seed-demo → system-scoped
 * platform:admin) is authoritative; these tests lock the matching client
 * behaviour so an org admin never sees a control they cannot use.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isPlatformAdminMock, useSessionMock, seedMutate, mutationOptionsFor } = vi.hoisted(() => {
    const byEndpoint = new Map<string, any>();
    return {
        isPlatformAdminMock: vi.fn(),
        useSessionMock: vi.fn(),
        seedMutate: vi.fn(),
        mutationOptionsFor: byEndpoint,
    };
});

vi.mock('@/lib/auth', () => ({ isPlatformAdmin: isPlatformAdminMock, useSession: useSessionMock }));

vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: () => ({
        data: { activeThemeId: null, themes: [], plugins: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
    }),
    // Route by endpoint so the seed mutation can be driven independently of the
    // theme/plugin mutations the page also registers.
    useApiMutation: (options: any) => {
        mutationOptionsFor.set(options.endpoint, options);
        if (options.endpoint === '/api/blog/seed-demo') {
            return { mutate: seedMutate, isPending: false };
        }
        return { mutate: vi.fn(), isPending: false };
    },
}));

vi.mock('../BlogAdminNav', () => ({ BlogHeader: () => null }));

import { AdminBlogSettingsPage } from '../AdminBlogSettingsPage';

const seedButton = () => screen.queryByRole('button', { name: /add the sample posts/i });

describe('Content settings demo seeding', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mutationOptionsFor.clear();
        useSessionMock.mockReturnValue({ user: { id: 'u1' } });
    });

    it('hides the demo card from a non-platform admin', () => {
        isPlatformAdminMock.mockReturnValue(false);

        render(<AdminBlogSettingsPage />);

        expect(seedButton()).toBeNull();
        expect(screen.queryByText('Sample posts')).toBeNull();
    });

    it('explains what seeding does before the platform owner runs it', () => {
        isPlatformAdminMock.mockReturnValue(true);

        render(<AdminBlogSettingsPage />);

        expect(screen.getByText('Sample posts')).toBeTruthy();
        expect(screen.getByText(/kitchensink/i)).toBeTruthy();
        expect(screen.getByText(/never overwritten/i)).toBeTruthy();
        expect(seedButton()).toBeTruthy();
    });

    it('targets the consolidated endpoint and refreshes the content list', () => {
        isPlatformAdminMock.mockReturnValue(true);

        render(<AdminBlogSettingsPage />);
        fireEvent.click(seedButton()!);

        expect(seedMutate).toHaveBeenCalledTimes(1);
        const options = mutationOptionsFor.get('/api/blog/seed-demo');
        expect(options.method).toBe('POST');
        expect(options.invalidateEntities).toEqual(['posts']);
    });

    it('reports how many rows a run created', () => {
        isPlatformAdminMock.mockReturnValue(true);

        render(<AdminBlogSettingsPage />);
        act(() =>
            mutationOptionsFor.get('/api/blog/seed-demo').mutationOptions.onSuccess({
                created: [{ id: 'p1', slug: 'welcome', contentType: 'blog' }],
                existing: [],
                total: 4,
            }),
        );

        expect(screen.getByText('Added 1 of 4')).toBeTruthy();
    });

    it('reports an already-seeded run without claiming new rows', () => {
        isPlatformAdminMock.mockReturnValue(true);

        render(<AdminBlogSettingsPage />);
        act(() =>
            mutationOptionsFor.get('/api/blog/seed-demo').mutationOptions.onSuccess({
                created: [],
                existing: ['welcome'],
                total: 4,
            }),
        );

        expect(screen.getByText('They were all here already')).toBeTruthy();
    });
});
