import { AppMark } from './AppMark';

/**
 * Shown while a lazy route chunk loads (e.g. /docs, /demo): the app's mark, drawing itself. It waits a beat before it
 * appears, so a chunk that is nearly there never flashes a loader.
 * Used as router's defaultPendingComponent to avoid showing the previous page during navigation.
 */
export function RouteLoadingFallback() {
    return (
        <div
            role="status"
            aria-label="Loading"
            className="flex min-h-[60vh] items-center justify-center motion-safe:animate-in motion-safe:fade-in motion-safe:delay-150 motion-safe:fill-mode-both"
            data-testid="route-loading-fallback"
        >
            <AppMark className="size-14 text-2xl" motion="loop" />
        </div>
    );
}
