import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'ok_live_abcd1234SECRETPART';
const h = vi.hoisted(() => ({
    api: vi.fn(),
    create: vi.fn(),
    revoke: vi.fn(),
    list: [] as unknown[],
    refetch: vi.fn(async () => undefined),
}));

vi.mock('@/lib/api', async (original) => ({ ...(await original<object>()), api: h.api }));
vi.mock('@/lib/auth', () => ({
    useSession: () => ({ isAuthenticated: true, isInitialized: true, isLoading: false, user: { id: 'u1' } }),
}));
vi.mock('@/ottabase/config', () => ({ APP_NAME: 'test', APP_ID: 'test', APP_META: { appName: 'Test App' } }));
vi.mock('@ottabase/ottaorm/client', () => ({
    useApiQuery: () => ({ data: { data: h.list }, isLoading: false, error: null, refetch: h.refetch }),
    useApiMutation: ({
        method,
        mutationOptions,
    }: {
        method?: string;
        mutationOptions?: { onSuccess: (r: unknown) => void };
    }) => ({
        isPending: false,
        error: null,
        mutate: (input: unknown) => {
            if (method === 'DELETE') return h.revoke(input);
            h.create(input);
            mutationOptions?.onSuccess({ data: { key: KEY, record } });
        },
    }),
}));
vi.mock('../DemoPageHeader', () => ({ DemoPageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('../Stage', () => ({
    Stage: ({ children }: { children: ReactNode }) => <section>{children}</section>,
    Facts: () => null,
}));
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) => (
        <a href={to} {...props}>
            {children}
        </a>
    ),
}));

import { ApiError } from '@/lib/api'; // otta:only mcp
import { ApiKeysDemoPage } from '../apikeys/ApiKeysDemoPage';

const record = {
    id: 'k1',
    name: 'My integration',
    prefix: 'ok_live_abcd1234',
    scopes: ['agent:read'],
    organizationId: null,
    userId: 'u1',
    createdBy: 'u1',
    lastUsedAt: null,
    expiresAt: Date.now() + 86_400_000,
    revokedAt: null,
    createdAt: Date.now(),
};
const click = (name: string) =>
    act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
    });

describe('ApiKeysDemoPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        h.list = [];
    });

    // otta:begin mcp
    it('shows a new key once, and never whole in the request', async () => {
        h.api.mockResolvedValue('data: {"inputSchema":{}} {"inputSchema":{}}');
        render(<ApiKeysDemoPage />);
        await click('Create key');
        expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ scopes: ['agent:read'] }));
        expect(screen.getAllByText(KEY)).toHaveLength(1);

        await click('Send it with the key');
        expect(h.api.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${KEY}`);
        expect(screen.getByText('Let in. It can use 2 tools.')).toBeTruthy();

        await click('Make another');
        expect(screen.queryByText(KEY)).toBeNull();
    });

    it('says why a request was refused', async () => {
        render(<ApiKeysDemoPage />);
        h.api.mockRejectedValueOnce(
            new ApiError({ status: 401, error: 'An API key is required', metadata: { reason: 'MISSING' } } as never),
        );
        await click('Send it without a key');
        expect(screen.getByText('No key came with it.')).toBeTruthy();
        h.api.mockRejectedValueOnce(new ApiError({ status: 403, error: 'No scope' } as never));
        await click('Send it without a key');
        expect(screen.getByText('The key is good, but it lacks agent:read.')).toBeTruthy();
    });

    // otta:end mcp
    it('asks before it revokes', async () => {
        h.list = [record];
        render(<ApiKeysDemoPage />);
        await click('Revoke My integration');
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
        expect(h.revoke).not.toHaveBeenCalled();
        await click('Revoke My integration');
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revoke key' }));
        expect(h.revoke).toHaveBeenCalledWith('k1');
    });
});
