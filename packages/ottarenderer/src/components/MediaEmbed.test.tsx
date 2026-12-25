import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MediaEmbed from './MediaEmbed';

// The viewer is @ottabase/medialibrary's own business; here a block only registers with it
const lightbox = vi.hoisted(() => ({ open: vi.fn(), isEnabled: false, items: [] as unknown[] }));
vi.mock('@ottabase/medialibrary/react', () => ({
    useMediaLightboxRegistration: (_id: string, item: unknown) => {
        lightbox.items.push(item);
        return { open: lightbox.open, isEnabled: lightbox.isEnabled };
    },
}));

describe('MediaEmbed Renderer', () => {
    describe('Empty / missing data', () => {
        it('should render nothing when data has no media', () => {
            const { container } = render(<MediaEmbed data={{} as any} />);
            expect(container.innerHTML).toBe('');
        });

        it('should render nothing when data is null', () => {
            const { container } = render(<MediaEmbed data={null as any} />);
            expect(container.innerHTML).toBe('');
        });
    });

    describe('Basic rendering', () => {
        const film = {
            media: 'https://cdn.example.com/clip.mp4',
            title: 'Demo Video',
            mediaKind: 'video',
            mimeType: 'video/mp4',
        };

        it('shows a film as its own first frame with one named way to play it', () => {
            const { container } = render(<MediaEmbed data={film} />);
            const video = container.querySelector('video')!;
            expect(container.querySelector('figure')!.dataset.kind).toBe('video');
            // The file is never its own poster: a player given one draws an empty strip
            expect(video.getAttribute('poster')).toBeNull();
            expect(video.getAttribute('src')).toBe('https://cdn.example.com/clip.mp4#t=0.1');
            expect(video.controls).toBe(false);
            expect(screen.getByRole('button', { name: 'Play Demo Video' })).toBeTruthy();
            expect(screen.getByText('Demo Video')).toBeTruthy();
        });

        it('hands over to the player once it is started', () => {
            const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
            const { container } = render(<MediaEmbed data={film} />);
            fireEvent.click(screen.getByRole('button', { name: 'Play Demo Video' }));
            expect(play).toHaveBeenCalledTimes(1);
            expect(container.querySelector('video')!.controls).toBe(true);
            expect(screen.queryByRole('button', { name: 'Play Demo Video' })).toBeNull();
            play.mockRestore();
        });

        it('offers the larger view of a film only where a viewer is there to open it', () => {
            lightbox.isEnabled = true;
            render(<MediaEmbed data={film} />);
            fireEvent.click(screen.getByRole('button', { name: 'Open larger' }));
            expect(lightbox.open).toHaveBeenCalledTimes(1);
            lightbox.isEnabled = false;
        });

        it('gives sound its name and a player', () => {
            const { container } = render(
                <MediaEmbed
                    data={{
                        media: 'https://cdn.example.com/song.mp3',
                        title: 'My Song',
                        mediaKind: 'audio',
                        mimeType: 'audio/mpeg',
                    }}
                />,
            );
            expect(screen.getByText('My Song')).toBeTruthy();
            expect(container.querySelector('audio')!.getAttribute('src')).toBe('https://cdn.example.com/song.mp3');
        });

        it('names a file, says what it is, and downloads it', () => {
            render(<MediaEmbed data={{ media: 'https://cdn.example.com/guide.pdf', mediaKind: 'pdf' }} />);
            expect(screen.getByText('guide.pdf')).toBeTruthy();
            expect(screen.getByText('PDF document')).toBeTruthy();
            const link = screen.getByRole('link', { name: 'Download' });
            expect(link.getAttribute('href')).toBe('https://cdn.example.com/guide.pdf');
            expect(link.hasAttribute('download')).toBe(true);
        });

        it('treats a kind nobody named as a file', () => {
            render(<MediaEmbed data={{ media: 'https://cdn.example.com/file.bin' }} />);
            expect(screen.getByText('File')).toBeTruthy();
            expect(screen.getByRole('link', { name: 'Download' })).toBeTruthy();
        });

        it('draws nothing for an address that is not safe to load', () => {
            const { container } = render(<MediaEmbed data={{ media: 'javascript:alert(1)', mediaKind: 'video' }} />);
            expect(container.innerHTML).toBe('');
        });
    });

    describe('Caption', () => {
        it('should render a figcaption when caption is provided', () => {
            const { container } = render(
                <MediaEmbed
                    data={{
                        media: 'https://cdn.example.com/clip.mp4',
                        caption: 'A short clip',
                        mediaKind: 'video',
                    }}
                />,
            );

            const figcaption = container.querySelector('figcaption');
            expect(figcaption).toBeTruthy();
            expect(figcaption?.textContent).toBe('A short clip');
        });

        it('should not render a figcaption when caption is absent', () => {
            const { container } = render(
                <MediaEmbed data={{ media: 'https://cdn.example.com/clip.mp4', mediaKind: 'video' }} />,
            );

            expect(container.querySelector('figcaption')).toBeNull();
        });
    });

    describe('CSS classes', () => {
        it('should pass through className prop', () => {
            const { container } = render(
                <MediaEmbed
                    data={{ media: 'https://cdn.example.com/clip.mp4', mediaKind: 'video' }}
                    className="custom-class"
                />,
            );

            const figure = container.querySelector('figure');
            expect(figure?.className).toContain('custom-class');
        });
    });
});
