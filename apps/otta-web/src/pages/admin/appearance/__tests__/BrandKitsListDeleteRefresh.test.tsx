/**
 * The Brand Kits gallery reads with useApiQuery (['brand_kits', 'list']) and deletes with a local
 * useMutation. After a successful delete the kit must leave the gallery. Real page, real
 * OttaQueryProvider + QueryClient, real app API client; only `fetch` is stubbed (a stateful kits
 * store) and useBrand is given a plain config (the page only reads r2PublicUrl from it).
 */
import { api } from '@/lib/api';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider,
} from '@tanstack/react-router';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@ottabase/brand-engine-react', () => ({
    useBrand: () => ({ config: { r2PublicUrl: '' } }),
}));

import { AdminBrandKitsListPage } from '../BrandKitsListPage';

let kits: Array<Record<string, unknown>> = [];
const calls: Array<{ url: string; method: string }> = [];

function stubFetch() {
    calls.length = 0;
    const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    (global as any).fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ url, method });
        const one = url.match(/\/api\/brand\/kits\/([^/?]+)$/);
        if (one && method === 'DELETE') {
            kits = kits.filter((k) => k.id !== one[1]);
            return json(200, { success: true });
        }
        if (/\/api\/brand\/kits(\?|$)/.test(url) && method === 'GET') {
            return json(
                200,
                kits.map((k) => ({ ...k })),
            );
        }
        if (/\/api\/brand\/mappings/.test(url)) return json(200, []);
        return json(200, { success: true, data: [] });
    });
}

function renderPage() {
    const root = createRootRoute({ component: () => <Outlet /> });
    const list = createRoute({
        getParentRoute: () => root,
        path: '/admin/appearance/brand-kits',
        component: AdminBrandKitsListPage,
    });
    const detail = createRoute({
        getParentRoute: () => root,
        path: '/admin/appearance/brand-kits/$kitId',
        component: () => null,
    });
    const router = createRouter({
        routeTree: root.addChildren([list, detail]),
        history: createMemoryHistory({ initialEntries: ['/admin/appearance/brand-kits'] }),
    });
    return render(
        <OttaQueryProvider apiClient={api} visibilityScope={{ appId: 'test', organizationId: null, principalId: 'u1' }}>
            <RouterProvider router={router as any} />
        </OttaQueryProvider>,
    );
}

const kitsGets = () => calls.filter((c) => c.method === 'GET' && /\/api\/brand\/kits(\?|$)/.test(c.url)).length;

describe('Brand Kits gallery after a delete', () => {
    beforeEach(() => {
        kits = [
            { id: 'k_default', name: 'House', isDefault: true, themePresetId: 'default', appId: 'test' },
            { id: 'k_old', name: 'Old Kit', isDefault: false, themePresetId: 'default', appId: 'test' },
        ];
        stubFetch();
    });

    it('drops the deleted kit from the gallery once the server confirms', async () => {
        renderPage();
        const trigger = await screen.findByRole('button', { name: 'Actions for Old Kit' }, { timeout: 8000 });
        const before = kitsGets();

        await act(async () => {
            fireEvent.keyDown(trigger, { key: 'ArrowDown' }); // opens the Radix menu in jsdom
        });
        const item = await screen.findByRole('menuitem', { name: 'Delete' });
        await act(async () => {
            fireEvent.click(item);
        });
        const dialog = await screen.findByRole('alertdialog');
        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
        });

        await waitFor(() => expect(kits.map((k) => k.id)).toEqual(['k_default'])); // server deleted it
        await act(async () => {
            await new Promise((r) => setTimeout(r, 300));
        });

        expect({
            listReloaded: kitsGets() > before,
            stillShown: screen.queryByRole('heading', { name: 'Old Kit' }) !== null,
        }).toEqual({ listReloaded: true, stillShown: false });
    }, 30_000);
});
