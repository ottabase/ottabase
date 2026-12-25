// A video that cannot play shows its poster, a plain message and a link, never the browser's own error text.
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { MediaPreview } from '../MediaPreview';

const VIDEO = {
    id: 'clip',
    url: 'https://example.com/clip.mp4',
    previewUrl: 'https://example.com/clip.mp4',
    thumbnailUrl: 'https://example.com/clip.jpg',
    title: 'Light across a wall',
    originalName: 'clip.mp4',
    mimeType: 'video/mp4',
    mediaKind: 'video' as const,
};

describe('MediaPreview video', () => {
    it('uses the thumbnail as the poster while the video loads', () => {
        const { container } = render(<MediaPreview item={VIDEO} mode="detail" />);
        const video = container.querySelector('video')!;
        expect(video.getAttribute('poster')).toBe(VIDEO.thumbnailUrl);
        expect(video.getAttribute('src')).toBe(VIDEO.previewUrl);
    });

    it('swaps to the poster, a message and a link to the file when the video cannot play', () => {
        const { container } = render(<MediaPreview item={VIDEO} mode="lightbox" />);
        fireEvent.error(container.querySelector('video')!);

        expect(container.querySelector('video')).toBeNull();
        expect(screen.getByText(/This browser can.t play Light across a wall/)).toBeTruthy();
        expect(screen.getByRole('link', { name: /Open the file/ }).getAttribute('href')).toBe(VIDEO.previewUrl);
        expect(container.querySelector('img')?.getAttribute('src')).toBe(VIDEO.thumbnailUrl);
    });

    it('keeps a thumb to its icon, and tries again for a different video', () => {
        const { container, rerender } = render(<MediaPreview item={VIDEO} mode="thumb" />);
        fireEvent.error(container.querySelector('video')!);
        expect(screen.queryByRole('link')).toBeNull();

        rerender(
            <MediaPreview item={{ ...VIDEO, id: 'other', previewUrl: 'https://example.com/other.mp4' }} mode="thumb" />,
        );
        expect(container.querySelector('video')?.getAttribute('src')).toBe('https://example.com/other.mp4');
    });
});

describe('MediaPreview video without a picture of its own', () => {
    // What the files API answers for an upload with no renditions: every address is the film itself
    const BARE = { ...VIDEO, previewUrl: VIDEO.url, thumbnailUrl: VIDEO.url };

    it('asks for its first frame instead of using the film as its own poster', () => {
        const { container } = render(<MediaPreview item={BARE} mode="detail" />);
        const video = container.querySelector('video')!;
        expect(video.getAttribute('poster')).toBeNull();
        expect(video.getAttribute('src')).toBe(`${VIDEO.url}#t=0.1`);
        expect(video.getAttribute('preload')).toBe('metadata');
    });

    it('says how long it runs on a tile', () => {
        const { container } = render(<MediaPreview item={BARE} mode="tile" />);
        const video = container.querySelector('video')!;
        Object.defineProperty(video, 'duration', { value: 74.2 });
        fireEvent.loadedMetadata(video);
        expect(screen.getByText('1:14')).toBeTruthy();
    });
});
