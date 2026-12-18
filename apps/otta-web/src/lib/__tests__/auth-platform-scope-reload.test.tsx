/**
 * A platform admin who picked the Platform scope keeps it across a page reload.
 *
 * Real `useSessionBootstrap` (app glue + @ottabase/auth/react session store); only the network
 * (`fetch` for GET /api/auth/session) is stubbed, and it answers asynchronously as it does in a browser.
 */
import { act, render, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAuthenticatedAtom, organizationIdAtom } from '@/ottabase/state/appState';
import { useSessionBootstrap } from '../auth';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';
const AUTH_STORAGE_KEY = 'ottabase.auth-session';
const OWN_WORKSPACE = 'org_own_workspace';

const platformAdminSession = () => ({
    user: {
        id: 'u_owner',
        email: 'owner@example.test',
        name: 'Owner',
        platformAdmin: true,
        permissions: ['*:*'],
        activeOrganizationId: OWN_WORKSPACE,
        organizationId: OWN_WORKSPACE,
    },
    expires: Date.now() + 60 * 60 * 1000,
});

function Bootstrap() {
    useSessionBootstrap();
    return null;
}

describe('Platform scope choice across a reload', () => {
    let resolveSession: (() => void) | null = null;
    let writes: Array<string | null> = [];
    const originalSetItem = Storage.prototype.setItem;
    const originalRemoveItem = Storage.prototype.removeItem;

    beforeEach(() => {
        localStorage.clear();
        writes = [];
        resolveSession = null;
        // Record what happens to the stored org choice, without changing behaviour
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
            if (key === CURRENT_ORG_KEY) writes.push(value);
            return originalSetItem.call(this, key, value);
        });
        vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key) {
            if (key === CURRENT_ORG_KEY) writes.push(null);
            return originalRemoveItem.call(this, key);
        });
        (global.fetch as any) = vi.fn((input: RequestInfo | URL) => {
            const url = String(input);
            if (!url.endsWith('/api/auth/session')) throw new Error(`unexpected fetch ${url}`);
            return new Promise<Response>((resolve) => {
                resolveSession = () =>
                    resolve(
                        new Response(JSON.stringify(platformAdminSession()), {
                            status: 200,
                            headers: { 'Content-Type': 'application/json' },
                        }),
                    );
            });
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    async function reloadAndLoadSession() {
        const store = createStore();
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
        render(<Bootstrap />, { wrapper });
        await waitFor(() => expect(resolveSession).not.toBeNull());
        await act(async () => {
            resolveSession!();
        });
        await waitFor(() => expect(store.get(organizationIdAtom)).not.toBeNull());
        return store;
    }

    it('keeps "platform" when the session arrives after the first render (no cached session)', async () => {
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('platform'));
        writes = [];

        const store = await reloadAndLoadSession();

        expect({
            writes,
            stored: localStorage.getItem(CURRENT_ORG_KEY),
            active: store.get(organizationIdAtom),
        }).toEqual({
            writes: expect.not.arrayContaining([null]),
            stored: JSON.stringify('platform'),
            active: 'platform',
        });
    });

    it('keeps a remembered org when the session that arrives names none', async () => {
        const noOrg = platformAdminSession();
        noOrg.user = {
            ...noOrg.user,
            platformAdmin: false,
            permissions: [],
            activeOrganizationId: null as never,
            organizationId: null as never,
        };
        (global.fetch as any) = vi.fn(
            () =>
                new Promise<Response>((resolve) => {
                    resolveSession = () =>
                        resolve(
                            new Response(JSON.stringify(noOrg), {
                                status: 200,
                                headers: { 'Content-Type': 'application/json' },
                            }),
                        );
                }),
        );
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('org_remembered'));
        writes = [];

        const store = createStore();
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
        render(<Bootstrap />, { wrapper });
        await waitFor(() => expect(resolveSession).not.toBeNull());
        await act(async () => {
            resolveSession!();
        });
        await waitFor(() => expect(store.get(isAuthenticatedAtom)).toBe(true));

        expect({ stored: localStorage.getItem(CURRENT_ORG_KEY), active: store.get(organizationIdAtom) }).toEqual({
            stored: JSON.stringify('org_remembered'),
            active: 'org_remembered',
        });
    });

    it('keeps "platform" on a real reload, where the last session is cached in localStorage', async () => {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(platformAdminSession()));
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('platform'));
        writes = [];

        const store = await reloadAndLoadSession();

        expect({
            writes,
            stored: localStorage.getItem(CURRENT_ORG_KEY),
            active: store.get(organizationIdAtom),
        }).toEqual({
            writes: expect.not.arrayContaining([null]),
            stored: JSON.stringify('platform'),
            active: 'platform',
        });
    });
});
