import { useRouterState } from '@tanstack/react-router';

/** One line along the top edge while a route loads. Decorative: the loading page announces itself. */
export function RouteProgress() {
    const pending = useRouterState({ select: (state) => state.status === 'pending' });
    return <div aria-hidden="true" className="route-progress" data-pending={pending || undefined} />;
}
