import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: h.api, isApiError: () => false }));
vi.mock('@/lib/auth-api', () => ({ getCsrfToken: async () => 'csrf' }));
vi.mock('@/lib/auth', () => ({ useSession: () => ({ user: { email: 'ada@example.com' } }) }));
vi.mock('@/ottabase/config', () => ({ APP_NAME: 'Test App', APP_META: { appName: 'Test App' } }));
vi.mock('@/components/auth/AuthFrame', () => ({
    AuthFrame: ({ title, children }: { title: ReactNode; children: ReactNode }) => (
        <main>
            <h1>{title}</h1>
            {children}
        </main>
    ),
}));

import { OAuthConsentPage } from '../OAuthConsentPage';

const request = {
    client: { id: 'c1', name: 'Claude', host: 'claude.ai', kind: 'metadata-document' },
    redirectHost: 'claude.ai',
    loopbackRedirect: false,
    scopes: [
        { name: 'read', description: 'See your records', required: true },
        { name: 'write', description: 'Change your records', required: false },
    ],
    organizations: [{ id: 'o1', name: 'Print Works' }],
};

async function show(data: object = request) {
    h.api.mockResolvedValueOnce({ data });
    render(<OAuthConsentPage />);
    await act(async () => undefined);
}
/** Presses it and returns what was sent. The answer never comes, so nothing leaves the page. */
async function press(name: string) {
    h.api.mockReturnValueOnce(new Promise(() => undefined));
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
    });
    return h.api.mock.calls.at(-1)?.[1]?.body;
}

describe('OAuthConsentPage', () => {
    beforeEach(() => h.api.mockReset());
    afterEach(() => vi.restoreAllMocks());

    it('asks for no more than the app requires until the person ticks it', async () => {
        await show();
        expect(screen.getAllByRole('checkbox')).toHaveLength(1);
        expect(await press('Allow')).toMatchObject({
            approve: true,
            grantedScopes: ['read'],
            organizationId: 'o1',
            csrf: 'csrf',
        });
    });

    it('sends what was ticked', async () => {
        await show();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Change your records' }));
        expect((await press('Allow')).grantedScopes).toEqual(['read', 'write']);
    });

    it('denies as clearly as it allows', async () => {
        await show();
        expect(await press('Deny')).toMatchObject({ approve: false });
    });

    it('says when a name is not verified, and when the answer goes to a program here', async () => {
        await show({
            ...request,
            client: { ...request.client, host: null },
            loopbackRedirect: true,
            redirectHost: '127.0.0.1:5000',
        });
        expect(screen.getByText(/Its name is not verified/)).toBeTruthy();
        expect(screen.getByText(/It returns to a program on this computer/)).toBeTruthy();
        expect(screen.getByText('127.0.0.1:5000')).toBeTruthy();
    });

    it('shows a refused request and waits for a click before it leaves', async () => {
        await show({
            refused: { message: 'Bad scope', returnTo: 'https://example.com/cb', returnHost: 'example.com' },
        });
        expect(screen.getByRole('heading', { name: 'This connection cannot go ahead' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Back to example.com' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    });

    it('offers nothing to press inside a frame', async () => {
        vi.spyOn(window, 'top', 'get').mockReturnValue({} as Window);
        await show();
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByRole('heading', { name: 'Open this in its own tab' })).toBeTruthy();
    });
});
