import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Stage } from '../Stage';

vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }));

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Stage', () => {
    it('can be seen in the dark, unless what is on it chooses that itself', () => {
        const { rerender } = render(<Stage code="x">Thing</Stage>);
        expect(screen.getByRole('button', { name: 'Show it in the dark' })).toBeInTheDocument();
        rerender(
            <Stage code="x" darkSwitch={false}>
                Thing
            </Stage>,
        );
        expect(screen.queryByRole('button', { name: 'Show it in the dark' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Code' })).toBeInTheDocument();
    });

    it('goes to its code when the code opens below the window, and stays put when it is in sight', () => {
        const scrollBy = vi.fn();
        vi.stubGlobal('scrollBy', scrollBy);
        vi.stubGlobal('matchMedia', () => ({ matches: false }));
        const place = vi.spyOn(Element.prototype, 'getBoundingClientRect');
        const at = (top: number) => place.mockReturnValue({ top } as DOMRect);
        render(<Stage code="x">Thing</Stage>);
        const button = screen.getByRole('button', { name: 'Code' });

        at(100);
        fireEvent.click(button);
        expect(scrollBy).not.toHaveBeenCalled();

        fireEvent.click(button);
        at(window.innerHeight + 50);
        fireEvent.click(button);
        expect(scrollBy).toHaveBeenCalledWith({ top: 66, behavior: 'smooth' });
    });
});
