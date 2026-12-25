import { useEffect, useSyncExternalStore } from 'react';

/**
 * The blog's set-up: its themes, its plugins and what the studio saved about them. It brings the renderer, its styles and
 * one request with it, so it starts with the first page that draws a post, not with the app.
 */
let ready = false;
let started: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Starts it, once. A route calls this beside the import of its page, so the two arrive together. */
export function startBlogStudio(): void {
    started ??= import('./init')
        .then((blog) => blog.initBlogSystem())
        // Without the studio's state a post is drawn in the default theme
        .catch((error: unknown) => console.warn('The blog set-up did not load', error))
        .then(() => {
            ready = true;
            listeners.forEach((tell) => tell());
        });
}

const subscribe = (tell: () => void) => {
    listeners.add(tell);
    return () => void listeners.delete(tell);
};

/** Call it on every page that draws posts. `isReady` says that the chosen theme and plugins are in place. */
export function useBlogStudio() {
    useEffect(startBlogStudio, []);
    return {
        isReady: useSyncExternalStore(
            subscribe,
            () => ready,
            () => false,
        ),
    };
}
