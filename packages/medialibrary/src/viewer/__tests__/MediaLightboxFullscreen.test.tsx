import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaViewerItem } from '../../types';
import { MediaLightboxProvider, useMediaLightboxRegistration } from '../MediaLightboxProvider';

// Issue #238: closing a viewer must end a fullscreen it started, and only that one.

const photo: MediaViewerItem = {
    id: 'photo-1',
    url: 'https://example.com/one.jpg',
    originalName: 'one.jpg',
    mediaKind: 'image',
};

// jsdom has no Fullscreen API. These stand-ins act like the browser: the element is set after a
// request, cleared after an exit, an exit with nothing fullscreen rejects, and removing the
// fullscreen element from the document ends fullscreen.
let fullscreenTarget: Element | null = null;

function notifyFullscreenChange() {
    queueMicrotask(() => document.dispatchEvent(new Event('fullscreenchange')));
}

const requestFullscreen = vi.fn(function (this: Element): Promise<void> {
    fullscreenTarget = this;
    notifyFullscreenChange();
    return Promise.resolve();
});

const exitFullscreen = vi.fn((): Promise<void> => {
    if (!fullscreenTarget?.isConnected) {
        fullscreenTarget = null;
        return Promise.reject(new TypeError('Document not active or not in fullscreen'));
    }
    fullscreenTarget = null;
    notifyFullscreenChange();
    return Promise.resolve();
});

beforeEach(() => {
    fullscreenTarget = null;
    requestFullscreen.mockClear();
    exitFullscreen.mockClear();
    Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => (fullscreenTarget?.isConnected ? fullscreenTarget : null),
    });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, writable: true, value: exitFullscreen });
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true,
        writable: true,
        value: requestFullscreen,
    });
});

afterEach(() => {
    Reflect.deleteProperty(document, 'fullscreenElement');
    Reflect.deleteProperty(document, 'exitFullscreen');
    Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
    window.history.replaceState(null, '', '/');
});

function Opener({ item }: { item: MediaViewerItem }) {
    const { open } = useMediaLightboxRegistration(item.id, item);
    return (
        <button type="button" onClick={open}>
            Open {item.id}
        </button>
    );
}

function openViewer({
    syncWithUrl = false,
    variant = 'default',
}: { syncWithUrl?: boolean; variant?: 'default' | 'immersive' } = {}) {
    const result = render(
        <MediaLightboxProvider syncWithUrl={syncWithUrl} variant={variant}>
            <Opener item={photo} />
        </MediaLightboxProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open photo-1' }));
    expect(document.querySelector('[data-medialightbox]')).not.toBeNull();
    return result;
}

/** Press the viewer's own fullscreen button and wait until the viewer shows it is fullscreen. */
async function enterFullscreenFromViewer() {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Enter fullscreen' }));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeTruthy());
    expect(document.fullscreenElement).not.toBeNull();
}

function toolbarClose(): HTMLElement {
    const close = screen
        .getAllByRole('button', { name: 'Close media viewer' })
        .find((button) => button.querySelector('svg'));
    if (!close) throw new Error('no Close button');
    return close;
}

/** The backdrop is a mouse-only click target, hidden from screen readers (#236). */
function backdrop(): HTMLElement {
    const button = document.querySelector<HTMLElement>('[data-medialightbox] > button[aria-hidden="true"]');
    if (!button) throw new Error('no backdrop');
    return button;
}

describe('MediaLightbox fullscreen on close (#238)', () => {
    it('should end its fullscreen when closed with the Close button', async () => {
        openViewer();
        await enterFullscreenFromViewer();

        fireEvent.click(toolbarClose());

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should end its fullscreen when closed from the backdrop', async () => {
        openViewer();
        await enterFullscreenFromViewer();

        fireEvent.click(backdrop());

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    // A real browser spends the first Escape on leaving fullscreen; this covers the viewer's own Escape path.
    it('should end its fullscreen when closed with Escape', async () => {
        openViewer();
        await enterFullscreenFromViewer();

        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should end its fullscreen when Back closes a URL-synced viewer', async () => {
        openViewer({ syncWithUrl: true });
        await enterFullscreenFromViewer();

        await act(async () => {
            window.history.replaceState(null, '', '/');
            window.dispatchEvent(new PopStateEvent('popstate'));
        });

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should end its fullscreen when the parent unmounts it', async () => {
        const { unmount } = openViewer();
        await enterFullscreenFromViewer();

        unmount();

        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    // Green on purpose: a fullscreen the page started is not the viewer's to end.
    it('should end a fullscreen the browser grants only after the viewer has closed', async () => {
        // A real browser answers the request a moment later. Here it answers after Close.
        let grant = () => {};
        requestFullscreen.mockImplementationOnce(function (this: Element): Promise<void> {
            return new Promise<void>((resolve) => {
                grant = () => {
                    fullscreenTarget = this;
                    notifyFullscreenChange();
                    resolve();
                };
            });
        });
        openViewer();
        fireEvent.click(screen.getByRole('button', { name: 'Enter fullscreen' }));
        fireEvent.click(toolbarClose());
        expect(document.querySelector('[data-medialightbox]')).toBeNull();

        await act(async () => {
            grant();
        });

        await waitFor(() => expect(document.fullscreenElement).toBeNull());
        expect(exitFullscreen).toHaveBeenCalledTimes(1);
    });

    it('should leave a fullscreen it did not start when closed', async () => {
        fullscreenTarget = document.documentElement;
        openViewer();

        fireEvent.click(toolbarClose());
        await act(async () => {});

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        expect(document.fullscreenElement).toBe(document.documentElement);
        expect(exitFullscreen).not.toHaveBeenCalled();
    });

    // Green on purpose: same, when the parent unmounts the viewer.
    it('should leave a fullscreen it did not start when unmounted', async () => {
        fullscreenTarget = document.documentElement;
        const { unmount } = openViewer();

        unmount();
        await act(async () => {});

        expect(document.fullscreenElement).toBe(document.documentElement);
        expect(exitFullscreen).not.toHaveBeenCalled();
    });
});

describe('MediaImmersiveLightbox fullscreen on close (#238)', () => {
    function galleryClose(): HTMLElement {
        const close = screen
            .getAllByRole('button', { name: 'Close gallery' })
            .find((button) => button.querySelector('svg'));
        if (!close) throw new Error('no Close button');
        return close;
    }

    it('should end its fullscreen when closed with the Close button', async () => {
        openViewer({ variant: 'immersive' });
        await enterFullscreenFromViewer();

        fireEvent.click(galleryClose());

        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should end its fullscreen when closed with Escape', async () => {
        openViewer({ variant: 'immersive' });
        await enterFullscreenFromViewer();

        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should end its fullscreen when the parent unmounts it', async () => {
        const { unmount } = openViewer({ variant: 'immersive' });
        await enterFullscreenFromViewer();

        unmount();

        await waitFor(() => expect(document.fullscreenElement).toBeNull());
    });

    it('should leave a fullscreen it did not start when closed', async () => {
        fullscreenTarget = document.documentElement;
        openViewer({ variant: 'immersive' });

        fireEvent.click(galleryClose());
        await act(async () => {});

        expect(document.fullscreenElement).toBe(document.documentElement);
        expect(exitFullscreen).not.toHaveBeenCalled();
    });
});
