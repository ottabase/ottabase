import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const HOUR = 3_600_000;
const h = vi.hoisted(() => ({ sessions: [] as unknown[], mutate: { rename: vi.fn(), one: vi.fn(), others: vi.fn() } }));

vi.mock('../../../../ottabase/endpoints/sessions', () => ({
    listSessions: 'list',
    renameSession: 'rename',
    revokeSession: 'one',
    revokeOtherSessions: 'others',
}));
vi.mock('@ottabase/ottaorm/client', () => ({
    useEndpointQuery: () => ({ data: h.sessions, isPending: false, isError: false }),
    useEndpointMutation: (endpoint: keyof typeof h.mutate) => ({ mutate: h.mutate[endpoint], isPending: false }),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/lib/auth', () => ({ useSession: () => ({ logout: vi.fn() }) }));
vi.mock('@/components/SettingsPage', () => ({
    SettingsPage: ({ title, description, children }: { title: string; description: string; children: ReactNode }) => (
        <main>
            <h1>{title}</h1>
            <p>{description}</p>
            {children}
        </main>
    ),
}));

import { SessionsPage, expiresIn } from '../SessionsPage';

const session = (id: string, over: object = {}) => ({
    id,
    name: null,
    device: 'Safari on iPhone',
    geo: 'Lisbon, PT',
    ip: '84.90.1.x',
    createdAt: Date.now() - HOUR,
    expiresAt: Date.now() + 30 * HOUR,
    current: false,
    ...over,
});

describe('SessionsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        h.sessions = [
            session('phone'),
            session('here', { device: 'Chrome on Windows', current: true }),
            session('old', { name: 'Kitchen laptop', device: 'Firefox on Linux' }),
        ];
    });

    it('puts this device first and says how many others there are', () => {
        render(<SessionsPage />);
        const rows = screen.getAllByRole('listitem').map((row) => row.textContent ?? '');
        expect(rows[0]).toContain('Chrome on Windows');
        expect(rows[0]).toContain('This device');
        expect(rows[2]).toContain('Kitchen laptop');
        expect(rows[2]).toContain('Firefox on Linux');
        expect(screen.getByText(/here and in 2 other places/)).toBeTruthy();
    });

    it('ends the others in one press, after asking, and Cancel ends nothing', () => {
        render(<SessionsPage />);
        fireEvent.click(screen.getByRole('button', { name: 'Sign out all 2' }));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
        expect(h.mutate.others).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Sign out all 2' }));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out 2 devices' }));
        expect(h.mutate.others).toHaveBeenCalledWith({});
        expect(h.mutate.one).not.toHaveBeenCalled();
    });

    it('asks before it ends one, and ends that one', () => {
        render(<SessionsPage />);
        const row = screen.getByText('Kitchen laptop').closest('li') as HTMLElement;
        fireEvent.click(within(row).getByRole('button', { name: 'Sign out' }));
        expect(h.mutate.one).not.toHaveBeenCalled();
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }));
        expect(h.mutate.one).toHaveBeenCalledWith({ params: { id: 'old' } });
    });

    it('has nothing to end when this is the only one', () => {
        h.sessions = [session('here', { current: true })];
        render(<SessionsPage />);
        expect(screen.getByText('You are signed in here, and nowhere else.')).toBeTruthy();
        expect(screen.queryByText('Everywhere else')).toBeNull();
    });
});

describe('expiresIn', () => {
    it('counts in the unit that fits', () => {
        expect(expiresIn(30 * 60_000, 0)).toBe('Expires in 30 min');
        expect(expiresIn(HOUR, 0)).toBe('Expires in 1 hour');
        expect(expiresIn(72 * HOUR, 0)).toBe('Expires in 3 days');
        expect(expiresIn(-1, 0)).toBe('Expires soon');
    });
});
