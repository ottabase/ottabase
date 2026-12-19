/**
 * The organization a request names (X-Org-Id) while the first session read has not settled yet.
 * The session sync leaves the active-org atom empty until then (#251), so the client falls back to
 * what is stored: the remembered choice first (the Platform scope included), then the cached
 * session's organization. The server still checks whatever is named.
 */
import { AUTH_STORAGE_KEY } from '@ottabase/auth/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { globalStore, isAuthenticatedAtom, organizationIdAtom } from '@/ottabase/state/appState';
import { api } from '../api';

const CURRENT_ORG_KEY = 'ottabase.current-org-id';

/** Send one request and answer with the X-Org-Id it carried. */
async function orgHeader(): Promise<string | null> {
    let sent: string | null = null;
    (global as any).fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
        sent = headers.get('X-Org-Id');
        return new Response(JSON.stringify({ success: true, data: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    });
    await api('/api/anything');
    return sent;
}

describe('X-Org-Id before the first session read settles', () => {
    beforeEach(() => {
        localStorage.clear();
        // Signed in from the cached session, the active org not resolved yet.
        globalStore.set(isAuthenticatedAtom, true);
        globalStore.set(organizationIdAtom, null);
        localStorage.setItem(
            AUTH_STORAGE_KEY,
            JSON.stringify({ user: { id: 'u_owner', organizationId: 'org_workspace' }, expires: Date.now() + 60_000 }),
        );
    });

    afterEach(() => {
        globalStore.set(isAuthenticatedAtom, false);
        localStorage.clear();
        vi.restoreAllMocks();
    });

    it('names the remembered Platform scope, not the cached session workspace', async () => {
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('platform'));
        expect(await orgHeader()).toBe('platform');
    });

    it('names a remembered organization the same way', async () => {
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('org_remembered'));
        expect(await orgHeader()).toBe('org_remembered');
    });

    it('falls back to the cached session organization when nothing is remembered', async () => {
        expect(await orgHeader()).toBe('org_workspace');
    });

    it('prefers the resolved active organization once there is one', async () => {
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('platform'));
        globalStore.set(organizationIdAtom, 'org_active');
        expect(await orgHeader()).toBe('org_active');
    });

    it('names none when signed out, whatever is stored', async () => {
        localStorage.setItem(CURRENT_ORG_KEY, JSON.stringify('platform'));
        globalStore.set(isAuthenticatedAtom, false);
        expect(await orgHeader()).toBeNull();
    });
});
