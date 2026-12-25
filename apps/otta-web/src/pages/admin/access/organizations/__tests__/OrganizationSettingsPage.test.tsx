import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate, server } = vi.hoisted(() => ({
    navigate: vi.fn(async () => undefined),
    server: { org: {} as Record<string, unknown>, answers: [] as ('ok' | 'refuse')[], deleted: [] as string[] },
}));

vi.mock('@/lib/auth', () => ({
    useSession: () => ({ user: { id: 'u1' }, refreshSession: vi.fn() }),
    isPlatformAdmin: () => true,
}));
vi.mock('@/lib/api', () => ({
    api: vi.fn(),
    getErrorMessage: (error: Error) => error.message,
    isApiError: () => false,
}));
vi.mock('@/components/ErrorBoundary', () => ({ ApiErrorDisplay: () => null }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
    useBlocker: ({ shouldBlockFn }: { shouldBlockFn: () => Promise<boolean> }) => {
        blocks = shouldBlockFn;
        return { status: 'idle' };
    },
    useLocation: () => ({ pathname: '/admin/access/organizations/o1/settings' }),
    useParams: () => ({ organizationId: 'o1' }),
    useNavigate: () => navigate,
}));

import { Toaster } from '@ottabase/ui';
import { OrganizationSettingsPage, rebase } from '../OrganizationSettingsPage';

let blocks: () => Promise<boolean>;

/** The three requests the page makes, over one stored record. A write answers as the test says it should. */
const apiClient = vi.fn(async (_path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    if (!init?.method || init.method === 'GET') return { ...server.org };
    if (server.answers.shift() === 'refuse') throw new Error('The database is busy');
    if (init.method === 'DELETE') return void server.deleted.push('o1');
    Object.assign(server.org, init.body, { updatedAt: Date.now() });
    return { ...server.org };
});

async function open() {
    render(
        <OttaQueryProvider
            apiClient={apiClient as never}
            visibilityScope={{ appId: 'a', organizationId: 'o1', principalId: 'u1', authorizationVersion: 0 }}
        >
            <Toaster />
            <OrganizationSettingsPage />
        </OttaQueryProvider>,
    );
    return (await screen.findByLabelText('Name')) as HTMLInputElement;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('OrganizationSettingsPage', () => {
    beforeEach(() => {
        navigate.mockClear();
        server.org = { id: 'o1', name: 'Fernhill', slug: 'fernhill', plan: 'pro', status: 'active', ownerId: 'u1' };
        server.answers = [];
        server.deleted = [];
    });

    it('keeps what was typed when the save fails, says why, and saves on the second press', async () => {
        server.answers = ['refuse', 'ok'];
        const name = await open();
        fireEvent.change(name, { target: { value: 'Fernhill Print Room' } });
        expect(await blocks()).toBe(true);

        press('Save changes');
        await screen.findByText('The database is busy');
        expect(name.value).toBe('Fernhill Print Room');
        expect(screen.getByText('Not saved yet:', { exact: false }).textContent).toContain('name');

        press('Save changes');
        await screen.findByText('Settings saved');
        expect(server.org.name).toBe('Fernhill Print Room');
        expect(name.value).toBe('Fernhill Print Room');
        await waitFor(async () => expect(await blocks()).toBe(false));
    });

    it('deletes only once the name is typed, and leaves without asking about unsaved changes', async () => {
        const name = await open();
        fireEvent.change(name, { target: { value: 'Something else' } });
        press('Delete organization');
        const confirm = await screen.findByRole('alertdialog');
        const button = Array.from(confirm.querySelectorAll('button')).find(
            (b) => b.textContent === 'Delete organization',
        )!;
        expect(button.disabled).toBe(true);
        fireEvent.change(screen.getByLabelText(/^Type/), { target: { value: 'Fernhill' } });
        fireEvent.click(button);
        await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/admin/access/organizations' }));
        expect(server.deleted).toEqual(['o1']);
        expect(await blocks()).toBe(false);
    });

    it('lets a change made elsewhere in, but never over what is being typed', () => {
        const stored = {
            name: 'Fernhill',
            slug: 'fernhill',
            plan: 'pro',
            status: 'active',
            maxMembers: null,
            features: '',
        } as const;
        expect(rebase({ ...stored, name: 'Mine' }, stored, { ...stored, name: 'Theirs', slug: 'theirs' })).toEqual({
            ...stored,
            name: 'Mine',
            slug: 'theirs',
        });
    });
});
