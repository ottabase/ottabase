// @vitest-environment jsdom
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/ottabase/config/admin-nav', () => ({
    ADMIN_NAV_GROUPS: [
        { items: [{ href: '/admin/growth/ai-providers', title: 'AI providers', label: 'AI providers' }] },
    ],
}));
vi.mock('@/ottabase/components/layout/layout.constants', () => ({
    getNavLinks: () => [{ to: '/changelog', label: "What's new" }],
}));
vi.mock('@/pages/demo/demoItems', () => ({ DEMO_ITEMS: [] })); // otta:only demo

import { Breadcrumbs } from '../Breadcrumbs';

async function show(path: string, props = {}) {
    const router = createRouter({
        routeTree: createRootRoute({ component: () => <Breadcrumbs {...props} />, notFoundComponent: () => null }),
        history: createMemoryHistory({ initialEntries: [path] }),
    });
    render(<RouterProvider router={router as never} />);
    await screen.findByRole('navigation');
}
const words = () => screen.getAllByRole('listitem').map((item) => item.textContent);

afterEach(cleanup);

describe('Breadcrumbs', () => {
    it('calls a page what the navigation calls it, and reads the rest from the address', async () => {
        await show('/admin/growth/ai-providers');
        expect(words()).toEqual(['Home', 'Admin', 'Growth', 'AI providers']);
        cleanup();
        await show('/shop/two-day_sourdough/api');
        expect(words()).toEqual(['Home', 'Shop', 'Two day sourdough', 'API']);
    });

    it('marks only the last step as the current page', async () => {
        await show('/shop/bread/rye');
        const current = document.querySelectorAll('[aria-current="page"]');
        expect([...current].map((step) => step.textContent)).toEqual(['Rye']);
    });

    it('folds the middle of a long trail into a menu', async () => {
        await show('/docs/guides/hosting/regions/europe', { maxItems: 3 });
        expect(words()).toEqual(['Home', expect.anything(), 'Regions', 'Europe']);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Show 3 more' }), { key: 'Enter' });
        const hidden = await screen.findAllByRole('menuitem');
        expect(hidden.map((item) => item.textContent)).toEqual(['Docs', 'Guides', 'Hosting']);
        expect(hidden[1].getAttribute('href')).toBe('/docs/guides');
    });
});
