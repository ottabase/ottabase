import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import AdvancedImage from '../components/AdvancedImage/AdvancedImage';
import BeforeAfter from '../components/BeforeAfter/BeforeAfter';
import ImageHotspots from '../components/ImageHotspots/ImageHotspots';
import { starFills } from '../components/Review';
import Spoiler from '../components/Spoiler';
import { numericColumns } from '../components/Table';

const lightbox = vi.hoisted(() => ({ open: vi.fn(), isEnabled: false }));
vi.mock('@ottabase/medialibrary/react', () => ({
    MediaPreview: () => null,
    useMediaLightboxRegistration: () => lightbox,
}));

describe('before and after', () => {
    const data = {
        before: 'https://cdn.test/a.jpg',
        after: 'https://cdn.test/b.jpg',
        beforeLabel: 'Old',
        afterLabel: 'New',
    };
    const stage = (container: HTMLElement) => container.querySelector<HTMLElement>('.otta-compare__stage')!;
    const at = (container: HTMLElement) => stage(container).style.getPropertyValue('--otta-at');
    const press = (el: HTMLElement, clientX: number, type: 'pointerDown' | 'pointerMove' = 'pointerDown') =>
        fireEvent[type](el, { button: 0, pointerId: 1, clientX, clientY: 10 });

    it('is a slider the keyboard can move, and says where it is in words', () => {
        const { container } = render(<BeforeAfter data={{ ...data, sliderPosition: 40 }} />);
        const slider = screen.getByRole('slider', { name: 'Compare before and after' });
        expect(slider.getAttribute('aria-valuetext')).toBe('40% Old');
        fireEvent.keyDown(slider, { key: 'ArrowRight' });
        expect(at(container)).toBe('42');
        fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true });
        expect(at(container)).toBe('32');
        fireEvent.keyDown(slider, { key: 'End' });
        expect(slider.getAttribute('aria-valuenow')).toBe('100');
        fireEvent.keyDown(slider, { key: 'Home' });
        expect(slider.getAttribute('aria-valuenow')).toBe('0');
    });

    it('comes to the pointer, and a second and third press step it to the ends', () => {
        vi.useFakeTimers();
        const { container } = render(<BeforeAfter data={data} />);
        const el = stage(container);
        el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
        press(el, 60);
        expect(at(container)).toBe('30');
        vi.advanceTimersByTime(400);
        press(el, 100);
        press(el, 100); // double: from 30 on to the far end
        expect(at(container)).toBe('100');
        press(el, 100); // triple: all of "after"
        expect(at(container)).toBe('0');
        vi.useRealTimers();
    });

    it('draws nothing without a picture that is safe to load', () => {
        const { container } = render(<BeforeAfter data={{ before: 'javascript:alert(1)' }} />);
        expect(container.innerHTML).toBe('');
    });
});

describe('points on a picture', () => {
    const data = {
        image: 'https://cdn.test/map.jpg',
        hotspots: [
            { id: 'a', x: 10, y: 10, title: 'The door', content: 'It sticks.' },
            { id: 'b', x: 90, y: 90, title: 'The window', content: 'It does not.' },
        ],
    };

    it('opens one note at a time, from the point or from its name', () => {
        render(<ImageHotspots data={data} />);
        const door = screen.getByRole('button', { name: '1. The door' });
        expect(screen.queryByText('It sticks.')).toBeNull();
        fireEvent.click(door);
        expect(door.getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByText('It sticks.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '2The window' }));
        expect(screen.queryByText('It sticks.')).toBeNull();
        // Low in the picture, so its note is above it
        expect(screen.getByRole('status').getAttribute('data-side')).toBe('above');
    });

    it('puts the note away on Escape, a press elsewhere, or the same point again', () => {
        render(
            <>
                <ImageHotspots data={data} />
                <p>Elsewhere</p>
            </>,
        );
        const door = screen.getByRole('button', { name: '1. The door' });
        fireEvent.click(door);
        fireEvent.keyDown(door, { key: 'Escape' });
        expect(screen.queryByRole('status')).toBeNull();
        expect(document.activeElement).toBe(door);
        fireEvent.click(door);
        fireEvent.mouseDown(screen.getByText('Elsewhere'));
        fireEvent.pointerDown(screen.getByText('Elsewhere'));
        expect(screen.queryByRole('status')).toBeNull();
        fireEvent.click(door);
        fireEvent.click(door);
        expect(screen.queryByRole('status')).toBeNull();
    });
});

describe('spoiler', () => {
    it('keeps the words in the page, covered, until the reader asks, and covers them again', () => {
        const { container } = render(<Spoiler data={{ text: 'It was the butler.' }} />);
        const root = container.firstElementChild as HTMLElement;
        const words = container.querySelector('.otta-hidden__text')!;
        expect(words.textContent).toBe('It was the butler.');
        expect(root.dataset.state).toBe('hidden');
        expect(words.getAttribute('aria-hidden')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: 'Show the spoiler' }));
        expect(root.dataset.state).toBe('revealed');
        expect(words.getAttribute('aria-hidden')).toBe('false');
        fireEvent.click(screen.getByRole('button', { name: 'Hide it again' }));
        expect(root.dataset.state).toBe('hidden');
    });
});

describe('picture', () => {
    it('is a button when there is a viewer to open it, and only a picture when there is not', () => {
        const image = { image: 'https://cdn.test/a.jpg', caption: 'A boat' };
        const { unmount } = render(<AdvancedImage data={image} />);
        expect(screen.queryByRole('button')).toBeNull();
        unmount();
        lightbox.isEnabled = true;
        render(<AdvancedImage data={image} />);
        fireEvent.click(screen.getByRole('button', { name: /^Open picture/ }));
        expect(lightbox.open).toHaveBeenCalledTimes(1);
        lightbox.isEnabled = false;
    });
});

describe('numbers', () => {
    it('stars: full up to the rating, one half between, empty after', () => {
        expect(starFills(3.5, 5)).toEqual(['full', 'full', 'full', 'half', 'empty']);
        expect(starFills(5, 5)).toEqual(Array(5).fill('full'));
        expect(starFills(0, 2)).toEqual(['empty', 'empty']);
    });

    it('table: a column is numbers only when all of its cells are', () => {
        expect(
            numericColumns(
                [
                    ['Cream', '120 gsm', '14', '$4.50', 'about 3', ''],
                    ['Plum', '1,200 gsm', '', '-$1.20', '7', ''],
                    ['Coral', '160 gsm', '9', '$2', '7', '3'],
                ],
                6,
            ),
        ).toEqual([false, true, true, true, false, false]);
    });
});
