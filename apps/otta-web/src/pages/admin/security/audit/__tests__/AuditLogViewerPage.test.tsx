import type { AuditLogRecord } from '@/types/rbac';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Noon, so that a few minutes ago is never yesterday
const NOW = Date.UTC(2026, 11, 25, 12);
const row = (id: string, minutesAgo: number, rest: Partial<AuditLogRecord> = {}) =>
    ({
        id,
        user_id: 'u-mara',
        user_email: 'mara@example.com',
        organization_id: null,
        app_id: 'otta-web',
        action: 'migrate',
        resource_type: 'database',
        resource_id: null,
        changes: null,
        metadata: null,
        ip_address: null,
        user_agent: null,
        status: 'success',
        error_message: null,
        created_at: NOW - minutesAgo * 60_000,
        ...rest,
    }) as AuditLogRecord;

const { state } = vi.hoisted(() => ({
    state: { rows: [] as unknown[], people: undefined as unknown[] | undefined, asked: [] as string[] },
}));

vi.mock('@ottabase/ottaorm/client', async (original) => ({
    ...(await original<object>()),
    useApiQuery: ({ endpoint, queryOptions }: { endpoint: string; queryOptions?: { enabled?: boolean } }) => {
        if (queryOptions?.enabled !== false) state.asked.push(endpoint);
        return endpoint.startsWith('/api/admin/users')
            ? { data: queryOptions?.enabled ? state.people : undefined }
            : {
                  data: { data: state.rows, pagination: { page: 1, totalPages: 1, total: state.rows.length } },
                  isLoading: false,
                  isFetching: false,
                  error: null,
              };
    },
}));
const session = vi.hoisted(() => ({ platform: true }));
vi.mock('@/lib/auth', () => ({
    isPlatformAdmin: () => session.platform,
    useSession: () => ({ user: { id: 'u-me', name: 'Me', email: 'me@example.com' } }),
}));
vi.mock('@/hooks/useRBAC', () => ({ useOrganizations: () => ({ data: [] }) }));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

import { AuditLogViewerPage } from '../AuditLogViewerPage';

describe('the audit log', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'], now: NOW });
        state.people = [{ id: 'u-mara', name: 'Mara Quillon', email: 'mara@example.com' }];
        state.asked = [];
        session.platform = true;
    });
    afterEach(() => void vi.useRealTimers());

    it('folds what repeats, and every one of them can still be opened', async () => {
        state.rows = [row('c', 1), row('b', 2), row('a', 3, { ip_address: '203.0.113.7' })];
        render(<AuditLogViewerPage />);
        const line = screen.getByRole('button', { name: /Mara Quillon migrated the database, 3 times/ });
        expect(line).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(line);
        const each = within(screen.getByRole('list', { name: 'Each of them' })).getAllByRole('button');
        expect(each).toHaveLength(3);
        fireEvent.click(each[2]);
        expect(await screen.findByRole('dialog')).toHaveTextContent('203.0.113.7');
    });

    it('names a person once for what they did in a row, and says it to a screen reader every time', () => {
        state.rows = [row('b', 1, { action: 'logout', resource_type: 'auth' }), row('a', 2)];
        render(<AuditLogViewerPage />);
        expect(screen.getByRole('button', { name: /Mara Quillon signed out/ })).toBeInTheDocument();
        const second = screen.getByRole('button', { name: /Mara Quillon migrated the database/ });
        expect(within(second).getByText('Mara Quillon')).toHaveClass('sr-only');
    });

    it('counts what was refused and what broke as one thing: neither went through', () => {
        state.rows = [
            row('c', 1),
            row('b', 2, { status: 'error', metadata: '{"status":500}' }),
            row('a', 3, { status: 'failure', action: 'login', resource_type: 'auth' }),
        ];
        render(<AuditLogViewerPage />);
        expect(screen.getByText('2 did not go through')).toBeInTheDocument();
        expect(screen.queryByText(/refused/)).toBeNull();
    });

    it('goes by the address for someone who may not read the list of people, and does not ask for it', () => {
        session.platform = false;
        state.rows = [
            row('b', 1),
            row('a', 2, {
                user_id: undefined,
                user_email: null,
                action: 'security_violation',
                resource_id: 'posts',
                status: 'failure',
            }),
        ];
        render(<AuditLogViewerPage />);
        expect(screen.getByText('mara@example.com')).toBeInTheDocument();
        // Refused without an account: a visitor, not the app itself
        expect(screen.getByRole('button', { name: /A visitor was refused posts/ })).toBeInTheDocument();
        expect(state.asked.some((endpoint) => endpoint.startsWith('/api/admin/users'))).toBe(false);
    });
});
