import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The phone menu says it is a modal dialog (role="dialog", aria-modal="true"), so it must act like one:
// focus moves into it on open, Escape closes it, and closing returns focus to the menu button.
// jsdom cannot show where Tab goes; that was measured in a real browser. The UI kit is not mocked.

vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, className, onClick, activeOptions: _match, ...props }: any) => (
        <a href={to} className={className} onClick={onClick} {...props}>
            {children}
        </a>
    ),
    useLocation: () => ({ pathname: '/' }),
}));
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ isAuthenticated: false, user: null }),
}));
vi.mock('@ottabase/brand-engine-react', () => ({
    useBrand: () => ({ config: null, isLoading: false, error: null, refresh: vi.fn() }),
}));
vi.mock('@/ottabase/config', () => ({
    APP_META: { appName: 'Test App', tagline: 'Test Tagline' },
    PACKAGES_ENABLED: { ottablog: true },
}));
vi.mock('../AccountMenu', () => ({
    AccountLinks: () => null,
}));
vi.mock('../ControlsSection', () => ({ MenuControls: () => <button type="button">Dark theme</button> }));
vi.mock('@/components/CommandPalette', () => ({ CommandPaletteTrigger: () => <button type="button">Search</button> }));

import { DrawerNav } from '../DrawerNav';

function renderOnPage() {
    render(
        <div>
            <header>
                <DrawerNav forHeaderNav />
                <a href="/login">Login</a>
            </header>
            <main>
                <a href="/start">Start building</a>
                <button type="button">Page action</button>
            </main>
        </div>,
    );
    const trigger = screen.getByRole('button', { name: 'Open menu' });
    trigger.focus();
    return trigger;
}

function openMenu(trigger: HTMLElement) {
    fireEvent.click(trigger);
    return screen.getByRole('dialog');
}

describe('DrawerNav phone menu as a modal dialog', () => {
    it('moves focus to the menu itself when it opens, not to a control in it', async () => {
        const trigger = renderOnPage();
        const dialog = openMenu(trigger);

        await waitFor(() => expect(document.activeElement).toBe(dialog));
        // So the first press of Tab lands on the first thing in it
        expect(within(dialog).getAllByRole('button')[0]).toHaveTextContent('Search');
    });

    it('closes on Escape and returns focus to the menu button', async () => {
        const trigger = renderOnPage();
        openMenu(trigger);

        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' });

        expect(screen.queryByRole('dialog')).toBeNull();
        // Radix gives focus back after a tick, hence the wait.
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });

    it('returns focus to the menu button after Close', async () => {
        const trigger = renderOnPage();
        const dialog = openMenu(trigger);

        // A mouse click focuses the button it lands on; fireEvent.click alone would not.
        const close = within(dialog).getAllByRole('button', { name: /close/i })[0];
        close.focus();
        fireEvent.click(close);

        expect(screen.queryByRole('dialog')).toBeNull();
        // Radix gives focus back after a tick, hence the wait.
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });
});
