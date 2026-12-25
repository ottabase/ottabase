/**
 * Mounts a real /studio route the way the app does: the real session bootstrap and session store
 * (AuthSessionBootstrap, @/lib/auth, @ottabase/auth/react), the real app API client and query
 * provider, and the route's own component (ProtectedRoute + StudioShell + page) taken from the app
 * router. Only the network is stubbed: `fetch` answers /api/auth/session with the given session and
 * every other API call with an empty list. Helper module for tests; not itself a test file.
 */
import { AuthSessionBootstrap } from '@/components/AuthSessionBootstrap';
import { api } from '@/lib/api';
import { appIdAtom, globalStore, organizationIdAtom, userAtom } from '@/ottabase/state/appState';
import { router as appRouter } from '@/router';
import { BrandProvider } from '@ottabase/brand-engine-react';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider,
    type RouteComponent,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { Provider, useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

export type TestSessionUser = Record<string, unknown> & { id: string; email: string };

export interface FetchCall {
    url: string;
    method: string;
    body: unknown;
}

export const fetchCalls: FetchCall[] = [];

/** Network stub: the session endpoint, optional per-URL answers, an empty list for the rest. */
export function stubNetwork(
    user: TestSessionUser,
    answer?: (call: FetchCall) => { status: number; body: unknown } | undefined,
) {
    fetchCalls.length = 0;
    const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    (global as any).fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        let body: unknown = undefined;
        if (typeof init?.body === 'string') {
            try {
                body = JSON.parse(init.body);
            } catch {
                body = init.body;
            }
        }
        // No brand here: the provider falls back to its own theme. Not one of the calls a test counts
        if (url.includes('/api/brand')) return json(404, { error: 'No brand in this test', code: 'NOT_FOUND' });
        const call = { url, method, body };
        fetchCalls.push(call);
        if (url.includes('/api/auth/session')) {
            return json(200, { user, expires: Date.now() + 60 * 60 * 1000 });
        }
        const custom = answer?.(call);
        if (custom) return json(custom.status, custom.body);
        if (url.includes('/api/blog/studio/state')) {
            return json(200, {
                activeThemeId: null,
                themes: [],
                plugins: [],
                languageConfig: {
                    defaultLanguage: 'en',
                    supportedLanguages: [{ code: 'en', name: 'English', nativeName: 'English' }],
                    fallbackToDefault: true,
                },
            });
        }
        return json(200, {
            success: true,
            data: [],
            pagination: { page: 1, perPage: 20, total: 0, totalPages: 1 },
        });
    });
}

function QueryLayer({ children }: { children: ReactNode }) {
    const appId = useAtomValue(appIdAtom);
    const organizationId = useAtomValue(organizationIdAtom) ?? null;
    const user = useAtomValue(userAtom) as { id?: string } | null;
    return (
        <OttaQueryProvider
            apiClient={api}
            visibilityScope={{ appId: appId ?? 'test', organizationId, principalId: user?.id ?? null }}
        >
            {children}
        </OttaQueryProvider>
    );
}

/** The component the app router mounts for `path` (ProtectedRoute + StudioShell + page). */
export function appRouteComponent(path: string): RouteComponent {
    const route = (appRouter.routesByPath as Record<string, { options: { component?: RouteComponent } }>)[path];
    if (!route?.options.component) throw new Error(`no app route for ${path}`);
    return route.options.component;
}

/** Render the real app routes for `paths` at `initialUrl`, inside the real session + query layer. */
export function renderStudio(paths: string[], initialUrl: string, components: Record<string, RouteComponent> = {}) {
    const root = createRootRoute({ component: () => <Outlet /> });
    const children = paths.map((path) =>
        createRoute({
            getParentRoute: () => root,
            path,
            component: components[path] ?? appRouteComponent(path),
            validateSearch: (search: Record<string, unknown>) => search,
        }),
    );
    const router = createRouter({
        routeTree: root.addChildren(children),
        history: createMemoryHistory({ initialEntries: [initialUrl] }),
    });
    return render(
        <Provider store={globalStore}>
            <AuthSessionBootstrap />
            <BrandProvider appId="test">
                <QueryLayer>
                    <RouterProvider router={router as any} />
                </QueryLayer>
            </BrandProvider>
        </Provider>,
    );
}
