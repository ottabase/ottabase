import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminIndexPage } from '../AdminIndexPage';

type Answer = { data?: unknown; isLoading: boolean; isError: boolean };
const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, Answer> }));
const total = (value: number): Answer => ({ data: { pagination: { total: value } }, isLoading: false, isError: false });

vi.mock('@tanstack/react-router', () => ({
    Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ user: { id: 'u1' } }),
    isPlatformAdmin: () => true,
    isOrgAdmin: () => true,
}));
vi.mock('@/hooks/useRBAC', () => ({ useAuditLogs: () => ({ data: { data: [] } }) }));
vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: ({ queryKey }: { queryKey: string[] }) => answers[queryKey[2]],
}));
vi.mock('../useReadiness', () => ({
    useReadiness: () => ({ data: { app: { packages: [], environment: 'test' } }, isPending: false, isError: false }),
    readinessProblems: () => ({ missing: [], failing: [] }),
}));

describe('the admin overview', () => {
    beforeEach(() => {
        Object.assign(answers, { users: total(16), organizations: total(19), posts: total(38), comments: total(0) });
    });

    it('says when nothing waits', () => {
        render(<AdminIndexPage />);
        expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nothing needs you');
        expect(screen.getByText('16')).toBeTruthy();
    });

    it('never passes a count that did not load off as zero, nor as all clear', () => {
        answers.users = answers.comments = { isLoading: false, isError: true };
        render(<AdminIndexPage />);
        expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('One thing needs you');
        expect(screen.getByText('The comments could not be counted')).toBeTruthy();
        expect(screen.getByLabelText('Unknown')).toBeTruthy();
    });

    it('holds its headline until everything in it is counted', () => {
        answers.comments = { isLoading: true, isError: false };
        render(<AdminIndexPage />);
        expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    });
});
