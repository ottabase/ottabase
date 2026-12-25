import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    api: vi.fn(),
    updateUser: vi.fn(),
    refreshSession: vi.fn(async () => undefined),
    user: { id: 'u1', email: 'ada@example.com', name: 'Ada', image: '/ada.webp', emailVerified: 1, createdAt: 1 },
}));

vi.mock('@/lib/api', async (original) => ({ ...(await original<object>()), api: h.api }));
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ user: h.user, updateUser: h.updateUser, refreshSession: h.refreshSession }),
}));
vi.mock('@/lib/auth-api', () => ({ requestEmailVerification: vi.fn() }));
vi.mock('@/ottabase/config', () => ({
    APP_NAME: 'test',
    APP_ID: 'test',
    APP_META: { appName: 'Test App' },
    MEDIA_LIBRARY_ENABLED: false,
    PACKAGES_ENABLED: {},
}));
vi.mock('@/components/SettingsPage', () => ({
    SettingsPage: ({ title, children }: { title: string; children: ReactNode }) => (
        <main>
            <h1>{title}</h1>
            {children}
        </main>
    ),
}));
vi.mock('../AvatarEditModal', () => ({ AvatarEditModal: () => null }));
// The picks come from Intl and are long; the page only needs to hear of a choice
vi.mock('../LanguageRegionCard', () => ({
    LanguageRegionCard: (props: {
        locale: string;
        errors?: { locale?: string };
        onChange: (field: 'locale', value: string) => void;
    }) => (
        <section>
            <p>locale is {props.locale}</p>
            {props.errors?.locale && <p role="alert">{props.errors.locale}</p>}
            <button onClick={() => props.onChange('locale', 'xx')}>pick xx</button>
        </section>
    ),
}));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
}));

import { ApiError } from '@/lib/api';
import { UserProfilePage } from '../UserProfilePage';

const profile = {
    ...h.user,
    locale: 'en-GB',
    timezone: 'Europe/Lisbon',
    linkedAccounts: [{ provider: 'google', type: 'oauth' }],
};
const calls = (method: string) => h.api.mock.calls.filter(([, init]) => init?.method === method);

describe('UserProfilePage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        h.api.mockImplementation(async (_path: string, init?: { method?: string; body?: object }) =>
            init?.method === 'PATCH' ? { ...profile, ...init.body } : profile,
        );
    });

    const show = async () => {
        render(<UserProfilePage />);
        await screen.findByText('Google');
    };

    it('saves a new name by itself, and nothing else with it', async () => {
        await show();
        fireEvent.click(screen.getByRole('button', { name: 'Rename Ada' }));
        const field = screen.getByRole('textbox', { name: 'Your name' }) as HTMLInputElement;
        expect(field.maxLength).toBe(120);
        fireEvent.change(field, { target: { value: 'Ada Lovelace' } });
        await act(async () => {
            fireEvent.keyDown(field, { key: 'Enter' });
        });
        expect(calls('PATCH')).toEqual([['/api/users/me', { method: 'PATCH', body: { name: 'Ada Lovelace' } }]]);
        expect(await screen.findByText('Saved')).toBeTruthy();
        expect(h.updateUser).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ada Lovelace' }));
    });

    it('goes back to the stored language when the server refuses, and says why', async () => {
        await show();
        const before = screen.getByText(/^locale is/).textContent;
        h.api.mockRejectedValueOnce(
            new ApiError({ status: 422, error: 'Invalid', fieldErrors: { locale: ['Unknown language.'] } } as never),
        );
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'pick xx' }));
        });
        expect((await screen.findByRole('alert')).textContent).toBe('Unknown language.');
        expect(screen.getByText(/^locale is/).textContent).toBe(before);
    });

    it('removes the picture through its own route, only after asking', async () => {
        await show();
        fireEvent.keyDown(screen.getByRole('button', { name: /^Your picture/ }), { key: 'Enter' });
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove picture' }));
        const ask = await screen.findByRole('alertdialog');
        expect(within(ask).getByRole('button', { name: 'Cancel' })).toBeTruthy();
        expect(calls('DELETE')).toHaveLength(0);

        h.api.mockResolvedValueOnce({ image: null });
        await act(async () => {
            fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));
        });
        await waitFor(() => expect(calls('DELETE')).toEqual([['/api/users/me/avatar', { method: 'DELETE' }]]));
        expect(h.updateUser).toHaveBeenLastCalledWith({ image: null });
        expect(calls('PATCH')).toHaveLength(0);
    });
});
