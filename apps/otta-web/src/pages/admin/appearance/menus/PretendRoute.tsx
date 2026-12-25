import {
    RouterProvider,
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
} from '@tanstack/react-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

const Inside = createContext<ReactNode>(null);
const Page = () => <>{useContext(Inside)}</>;

/** A router with one page that answers to every address, and no window: its history is a list in memory. */
function pretendRouter(path: string) {
    const root = createRootRoute({ component: Page, notFoundComponent: () => null });
    const any = createRoute({ getParentRoute: () => root, path: '$', component: () => null });
    return createRouter({
        routeTree: root.addChildren([any]),
        history: createMemoryHistory({ initialEntries: [path] }),
    });
}

/**
 * Shows navigation at an address it is not really at. The real components run inside, `Link` and all: pressing one goes
 * to that address in here, `onGo` says which, and the page around it stays where it is.
 */
export function PretendRoute({
    path,
    onGo,
    children,
}: {
    path: string;
    onGo: (path: string) => void;
    children: ReactNode;
}) {
    const [router] = useState(() => pretendRouter(path));
    const go = useRef(onGo);
    useEffect(() => {
        go.current = onGo;
    });

    useEffect(
        () =>
            router.history.subscribe(({ location }) => {
                go.current(location.pathname);
            }),
        [router],
    );
    useEffect(() => {
        if (router.history.location.pathname !== path) router.history.push(path);
    }, [router, path]);

    return (
        <Inside.Provider value={children}>
            {/* Typed for the app's own routes, which this one does not have */}
            <RouterProvider router={router as never} />
        </Inside.Provider>
    );
}

/** What to call the page at an address nobody named: its last step, in words. */
export function titleOf(path: string): string {
    const last = path.split('/').filter(Boolean).pop() ?? 'home';
    const words = last.replace(/[-_]+/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}
