// The real router, not a mocked Link: TanStack marks a link current by path prefix on its own, so "/" would be current
// on every page and the marker would never leave it.
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    RouterProvider,
} from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { isCurrentPath, NavLinks } from '../NavLinks';

async function currentLinksAt(path: string) {
    const rootRoute = createRootRoute({ component: () => <NavLinks className="" /> });
    const index = createRoute({ getParentRoute: () => rootRoute, path: '/' });
    const anywhere = createRoute({ getParentRoute: () => rootRoute, path: '$' });
    const router = createRouter({
        routeTree: rootRoute.addChildren([index, anywhere]),
        history: createMemoryHistory({ initialEntries: [path] }),
    });
    const { container } = render(<RouterProvider router={router as never} />);
    await screen.findAllByRole('link');
    return [...container.querySelectorAll('[aria-current="page"]')].map((link) => link.getAttribute('href'));
}

describe('NavLinks', () => {
    it('marks the home link current on the home page only', async () => {
        expect(await currentLinksAt('/')).toEqual(['/']);
    });

    it('marks nothing current on a page the navigation does not list', async () => {
        expect(await currentLinksAt('/somewhere-else')).toEqual([]);
    });

    it('keeps a section current on the pages under it', () => {
        expect(isCurrentPath('/docs', '/docs/start')).toBe(true);
        expect(isCurrentPath('/docs', '/docs-archive')).toBe(false);
        expect(isCurrentPath('/', '/docs')).toBe(false);
    });
});
