// @vitest-environment jsdom
// ============================================================
// The operator's list. What is pinned: a license is never removed by one press, a key the
// environment owns is never offered for editing, and a failure is never shown as "none".
// ============================================================

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PremiumPackageStatus } from '../../types';
import { PremiumProvider } from '../context';
import { PremiumPackagesManager } from '../PremiumPackagesManager';

function status(overrides: Partial<PremiumPackageStatus> = {}): PremiumPackageStatus {
    return {
        key: 'field-notes',
        name: 'Field notes',
        version: '1.0.0',
        state: 'active',
        reason: 'OK',
        enabled: true,
        requiresLicense: true,
        licenseSource: 'store',
        plan: 'team',
        licensee: 'Acme',
        expiresAt: null,
        features: ['notes.export'],
        limits: { notes: -1, authors: 5 },
        installedVersion: '1.0.0',
        installedAt: null,
        nav: [],
        ...overrides,
    };
}

function show(answer: PremiumPackageStatus[] | Error, activated?: PremiumPackageStatus) {
    const request = vi.fn(async (path: string, init?: { method?: string }) => {
        if (answer instanceof Error) throw answer;
        return init?.method === 'POST' && path.endsWith('/license') ? activated : answer;
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={client}>
            <PremiumProvider request={request as never}>
                <PremiumPackagesManager />
            </PremiumProvider>
        </QueryClientProvider>,
    );
    return { request, methods: () => request.mock.calls.map(([, init]) => init?.method ?? 'GET') };
}

afterEach(cleanup);

describe('PremiumPackagesManager', () => {
    it('says what a license opens and who holds it', async () => {
        show([status()]);
        expect(await screen.findByText(/On the team plan for Acme, with no end date/)).toBeTruthy();
        const open = screen.getByRole('list', { name: 'What is open' });
        expect(open.textContent).toContain('notes.export');
        expect(open.textContent).toContain('notes, no limit');
        expect(open.textContent).toContain('authors, up to 5');
    });

    it('asks before it removes a license', async () => {
        const { methods } = show([status()]);
        fireEvent.click(await screen.findByRole('button', { name: 'Remove it' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
        expect(methods()).not.toContain('DELETE');

        fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Remove license' }));
        await waitFor(() => expect(methods()).toContain('DELETE'));
    });

    it('names the variable, and offers no field, when the environment holds the key', async () => {
        show([status({ licenseSource: 'env' })]);
        expect(await screen.findByText('PREMIUM_LICENSE_FIELD_NOTES')).toBeTruthy();
        expect(screen.queryByRole('textbox')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Remove it' })).toBeNull();
    });

    it('keeps a key that opened nothing in the field, and says why', async () => {
        const closed = status({ state: 'unlicensed', reason: 'LICENSE_MISSING', enabled: false, licenseSource: null });
        show([closed], closed);
        const field = (await screen.findByLabelText('License key for Field notes')) as HTMLInputElement;
        fireEvent.change(field, { target: { value: 'otta_premium_v1.other' } });
        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
        expect(await screen.findByText(/does not open this package/)).toBeTruthy();
        expect(field.value).toBe('otta_premium_v1.other');
    });

    it('tells nothing installed from nothing loaded', async () => {
        show([]);
        expect(await screen.findByText('None installed')).toBeTruthy();
        cleanup();
        show(new Error('The database did not answer.'));
        expect(await screen.findByText('The database did not answer.')).toBeTruthy();
        expect(screen.queryByText('None installed')).toBeNull();
    });
});
