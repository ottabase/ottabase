import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let location = { pathname: '/blog', href: '/blog', state: { __TSR_key: 'list' } };
vi.mock('@tanstack/react-router', () => ({ useLocation: () => location }));

/** The page is this tall, in a window of 800. */
const height = (value: number) =>
    Object.defineProperty(document.documentElement, 'scrollHeight', { value, configurable: true });
const scrollTo = vi.fn();
let grew: () => void = () => {};

beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    scrollTo.mockClear();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal(
        'ResizeObserver',
        class {
            constructor(callback: () => void) {
                grew = callback;
            }
            observe() {}
            disconnect() {}
        },
    );
    location = { pathname: '/blog', href: '/blog', state: { __TSR_key: 'list' } };
    window.history.replaceState(null, '', '/blog');
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('usePagePlace', () => {
    const goTo = (pathname: string, key: string) => {
        location = { pathname, href: pathname, state: { __TSR_key: key } };
        window.history.replaceState(null, '', pathname);
    };

    it('leaves the first page alone, opens the next at its top, and goes back once the page is tall enough', async () => {
        const { usePagePlace } = await import('../usePagePlace');
        const { rerender } = renderHook(() => usePagePlace());
        expect(scrollTo).not.toHaveBeenCalled();

        vi.stubGlobal('scrollY', 1500);
        act(() => void window.dispatchEvent(new Event('scroll')));
        goTo('/blog/a-post', 'post');
        rerender();
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });

        scrollTo.mockClear();
        height(900);
        goTo('/blog', 'list');
        rerender();
        expect(scrollTo).not.toHaveBeenCalled();
        height(4000);
        grew();
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 1500, behavior: 'instant' });

        // The same page by a new link is a new visit
        goTo('/blog/a-post', 'post-2');
        rerender();
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    });

    it('stops waiting as soon as the reader moves the page', async () => {
        const { usePagePlace } = await import('../usePagePlace');
        const { rerender } = renderHook(() => usePagePlace());
        vi.stubGlobal('scrollY', 1500);
        act(() => void window.dispatchEvent(new Event('scroll')));
        goTo('/blog/a-post', 'post');
        rerender();
        height(900);
        goTo('/blog', 'list');
        rerender();
        scrollTo.mockClear();
        window.dispatchEvent(new Event('wheel'));
        height(4000);
        grew();
        expect(scrollTo).not.toHaveBeenCalled();
    });
});
