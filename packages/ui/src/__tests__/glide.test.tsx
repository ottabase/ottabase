import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlideMarker, useGlide } from '../../components/ui/glide';

/** jsdom has no layout: each item reports a box from its data-left. */
const boxes = () =>
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const left = Number(this.dataset.left ?? 0);
        return { left, top: 0, width: this.dataset.left ? 40 : 200, height: 32 } as DOMRect;
    });

function Nav({ current }: { current: string }) {
    const glide = useGlide<HTMLElement>();
    return (
        <nav ref={glide}>
            <GlideMarker />
            {[
                ['home', 10],
                ['docs', 60],
            ].map(([name, left]) => (
                <a
                    key={name}
                    href={`/${name}`}
                    data-left={left}
                    data-glide-item=""
                    aria-current={current === name ? 'page' : undefined}
                >
                    {name}
                </a>
            ))}
        </nav>
    );
}

const marker = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-slot="glide-marker"]')!;
const settle = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

describe('the gliding marker', () => {
    beforeEach(() => {
        boxes();
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('starts on the current item and is hidden from assistive technology', () => {
        const { container } = render(<Nav current="docs" />);
        expect(marker(container).style.getPropertyValue('--glide-x')).toBe('60px');
        expect(marker(container).dataset.at).toBe('current');
        expect(marker(container).getAttribute('aria-hidden')).toBe('true');
    });

    it('moves when another item becomes current', async () => {
        const { container, rerender } = render(<Nav current="home" />);
        rerender(<Nav current="docs" />);
        await settle();
        await settle();
        expect(marker(container).style.getPropertyValue('--glide-x')).toBe('60px');
    });

    it('rests on a folded group instead of the current item hidden inside it', () => {
        function Folded() {
            const glide = useGlide<HTMLDivElement>();
            return (
                <div ref={glide}>
                    <GlideMarker />
                    <div inert>
                        <a href="/in" data-left={90} data-glide-item="" aria-current="page">
                            Inside
                        </a>
                    </div>
                    <button type="button" data-left={30} data-glide-item="" data-glide-active="true">
                        Group
                    </button>
                </div>
            );
        }
        const { container } = render(<Folded />);
        expect(marker(container).style.getPropertyValue('--glide-x')).toBe('30px');
    });

    it('goes home when the pointer leaves, and hides when nothing is current', async () => {
        const { container } = render(<Nav current="home" />);
        fireEvent(container.querySelector('nav')!, new Event('pointerleave'));
        await settle();
        expect(marker(container).style.getPropertyValue('--glide-x')).toBe('10px');

        const { container: empty } = render(<Nav current="elsewhere" />);
        expect(marker(empty).dataset.at).toBe('none');
    });
});
