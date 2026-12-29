// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    user: {} as Record<string, unknown>,
    api: vi.fn(),
}));

vi.mock('@/hooks/useRBAC', () => ({
    useRoles: () => ({ data: [] }),
    useInviteMember: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
    useRemoveMember: () => ({ mutate: vi.fn(), isPending: false }),
    useUpdateMemberRole: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/hooks/usePageName', () => ({ usePageName: () => undefined }));
vi.mock('@/lib/api', () => ({
    api: mocks.api,
    getErrorMessage: (error: unknown) => (error instanceof Error ? error.message : 'error'),
}));
vi.mock('@/lib/auth-api', () => ({ getCsrfToken: async () => 'csrf-token' }));
vi.mock('@/components/ErrorBoundary', () => ({ ApiErrorDisplay: () => null }));
vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: ({ entity }: { entity: string }) =>
        entity === 'users'
            ? { data: mocks.user, isLoading: false, error: null, refetch: vi.fn() }
            : { data: [], isLoading: false },
}));
vi.mock('@ottabase/ottaselect', () => ({ OttaSelect: () => null }));
vi.mock('@ottabase/ui-code-highlight', () => ({ CodeBlock: ({ code }: { code: string }) => <pre>{code}</pre> }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
    useParams: () => ({ userId: 'u1' }),
}));

import { Toaster } from '@ottabase/ui';
import { UserRBACPage } from '../UserRBACPage';

const ANA = { id: 'u1', name: 'Ana', email: 'ana@example.com', image: null, memberships: [] };

function open() {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <UserRBACPage />
            <Toaster />
        </QueryClientProvider>,
    );
    return screen.getByText('Two-factor sign-in').parentElement!;
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("a person's two-factor sign-in on their admin page", () => {
    it('says it is off, and offers nothing to clear', () => {
        mocks.user = { ...ANA, twoFactor: { app: false, passkeys: 0 } };
        const row = open();
        expect(row).toHaveTextContent('Off');
        expect(within(row).queryByRole('button')).toBeNull();
    });

    it('says so when it could not be read, and does not call that off', () => {
        mocks.user = { ...ANA, twoFactor: null };
        const row = open();
        expect(row).toHaveTextContent('Could not be read');
        expect(row).not.toHaveTextContent('Off');
        expect(within(row).queryByRole('button')).toBeNull();
    });

    it('says what is on, and clears it after a confirmation', async () => {
        mocks.user = { ...ANA, twoFactor: { app: true, passkeys: 2 } };
        mocks.api.mockResolvedValue({ data: { removed: true } });
        const row = open();
        expect(row).toHaveTextContent('On, with an authenticator app and 2 passkeys');

        fireEvent.click(within(row).getByRole('button', { name: 'Clear two-factor' }));
        const dialog = await screen.findByRole('alertdialog');
        expect(dialog).toHaveTextContent('Clear two-factor sign-in for Ana?');
        // Nothing is sent before the person confirms
        expect(mocks.api).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByRole('button', { name: 'Clear two-factor' }));
        await waitFor(() =>
            expect(mocks.api).toHaveBeenCalledWith('/api/admin/users/u1/two-factor/reset', {
                method: 'POST',
                body: { csrfToken: 'csrf-token' },
            }),
        );
        expect(await screen.findByText('Two-factor sign-in cleared')).toBeTruthy();
    });

    it('says why when the server refuses, and closes the dialog', async () => {
        mocks.user = { ...ANA, twoFactor: { app: false, passkeys: 1 } };
        mocks.api.mockRejectedValue(new Error('Sign in again to change this'));
        const row = open();
        expect(row).toHaveTextContent('On, with 1 passkey');

        fireEvent.click(within(row).getByRole('button', { name: 'Clear two-factor' }));
        fireEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Clear two-factor' }),
        );
        expect(await screen.findByText('Two-factor sign-in was not cleared')).toBeTruthy();
        expect(screen.getByText('Sign in again to change this')).toBeTruthy();
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });
});
