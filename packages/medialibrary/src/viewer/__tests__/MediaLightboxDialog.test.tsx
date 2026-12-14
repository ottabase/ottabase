import * as Dialog from '@radix-ui/react-dialog';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MediaLightboxVariant, MediaViewerItem } from '../../types';
import { MediaLightboxProvider, useMediaLightboxRegistration } from '../MediaLightboxProvider';

// Issue #236: both viewers behave as a modal dialog for keyboard and screen reader users.

const photos: MediaViewerItem[] = [
    { id: 'photo-1', url: 'https://example.com/one.jpg', originalName: 'one.jpg', mediaKind: 'image' },
    { id: 'photo-2', url: 'https://example.com/two.jpg', originalName: 'two.jpg', mediaKind: 'image' },
];

const TABBABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A real opener: the item registers with the provider and the button opens it. */
function Opener({ item }: { item: MediaViewerItem }) {
    const { open } = useMediaLightboxRegistration(item.id, item);
    return (
        <button type="button" onClick={open}>
            Open {item.id}
        </button>
    );
}

function renderPage(variant: MediaLightboxVariant) {
    render(
        <MediaLightboxProvider variant={variant}>
            <button type="button">Before the gallery</button>
            {photos.map((item) => (
                <Opener key={item.id} item={item} />
            ))}
        </MediaLightboxProvider>,
    );
    return screen.getByRole('button', { name: 'Open photo-1' });
}

/** Focus the opener and activate it, the way Enter on a focused button does. */
function openFrom(opener: HTMLElement) {
    opener.focus();
    fireEvent.click(opener);
}

function viewerRoot(): HTMLElement {
    const root = document.querySelector<HTMLElement>('[data-medialightbox]');
    if (!root) throw new Error('viewer is not open');
    return root;
}

function tabbables(root: ParentNode): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
        (el) => el.tabIndex >= 0 && !el.closest('[inert]'),
    );
}

const CLOSE_NAME: Record<MediaLightboxVariant, string> = {
    default: 'Close media viewer',
    immersive: 'Close gallery',
};

/** The toolbar's Close button: the only control by that name screen readers can reach. */
function toolbarClose(variant: MediaLightboxVariant): HTMLElement {
    return screen.getByRole('button', { name: CLOSE_NAME[variant] });
}

/** jsdom has no tab order, so this plays the browser: keydown, then the default focus move if not cancelled. */
function pressTab({ shift = false } = {}) {
    const from = document.activeElement as HTMLElement;
    const notCancelled = fireEvent.keyDown(from, { key: 'Tab', shiftKey: shift });
    if (!notCancelled) return;
    const order = tabbables(document.body);
    const index = order.indexOf(from);
    const next = shift ? order[(index - 1 + order.length) % order.length] : order[(index + 1) % order.length];
    next?.focus();
}

describe.each<MediaLightboxVariant>(['default', 'immersive'])('the %s viewer as a modal dialog (#236)', (variant) => {
    it('should expose a modal dialog named after the item', () => {
        openFrom(renderPage(variant));

        const dialog = screen.getByRole('dialog', { name: 'one.jpg' });
        expect(dialog.getAttribute('aria-modal')).toBe('true');
    });

    it('should lock page scrolling while open and restore it on close', () => {
        document.body.style.overflow = 'auto';
        openFrom(renderPage(variant));
        expect(document.body.style.overflow).toBe('hidden');

        fireEvent.click(toolbarClose(variant));

        expect(document.body.style.overflow).toBe('auto');
        document.body.style.overflow = '';
    });

    it('should move focus to its Close button when it opens', async () => {
        openFrom(renderPage(variant));

        await waitFor(() => expect(document.activeElement).toBe(toolbarClose(variant)));
    });

    it('should keep Tab inside the viewer at its last control', () => {
        openFrom(renderPage(variant));
        const controls = tabbables(viewerRoot());
        controls[controls.length - 1].focus();

        pressTab();

        expect(viewerRoot().contains(document.activeElement)).toBe(true);
    });

    it('should keep Shift+Tab inside the viewer at its first control', () => {
        openFrom(renderPage(variant));
        tabbables(viewerRoot())[0].focus();

        pressTab({ shift: true });

        expect(viewerRoot().contains(document.activeElement)).toBe(true);
    });

    it('should return focus to the opener when closed with the Close button', async () => {
        const opener = renderPage(variant);
        openFrom(opener);
        const close = toolbarClose(variant);
        close.focus();

        fireEvent.click(close);

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });

    it('should return focus to the opener when closed with Escape', async () => {
        const opener = renderPage(variant);
        openFrom(opener);
        toolbarClose(variant).focus();

        fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });
});

// The blog editor's version preview opens the default viewer from inside the UI kit's Dialog, which is this primitive.
describe('the viewer opened from inside another dialog (#236)', () => {
    function renderInsideDialog() {
        render(
            <Dialog.Root open>
                <Dialog.Content aria-describedby={undefined}>
                    <Dialog.Title>Preview</Dialog.Title>
                    <MediaLightboxProvider>
                        {photos.map((item) => (
                            <Opener key={item.id} item={item} />
                        ))}
                    </MediaLightboxProvider>
                </Dialog.Content>
            </Dialog.Root>,
        );
        return screen.getByRole('button', { name: 'Open photo-1' });
    }

    it('should keep focus in the viewer, not hand it back to the outer dialog', async () => {
        openFrom(renderInsideDialog());

        await waitFor(() => expect(document.activeElement).toBe(toolbarClose('default')));
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(document.activeElement).toBe(toolbarClose('default'));
    });

    it('should close only the viewer on Escape and return focus inside the outer dialog', async () => {
        const opener = renderInsideDialog();
        openFrom(opener);
        await waitFor(() => expect(document.activeElement).toBe(toolbarClose('default')));

        fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });

        expect(document.querySelector('[data-medialightbox]')).toBeNull();
        expect(screen.getByRole('dialog', { name: 'Preview' })).toBeTruthy();
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });
});
