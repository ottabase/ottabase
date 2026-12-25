import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackToTop } from '../BackToTop';

const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    fireEvent.scroll(window);
};
afterEach(() => {
    scrollTo(0);
    vi.restoreAllMocks();
});

describe('BackToTop', () => {
    it('stays out of the way until there is something to go back over', async () => {
        render(<BackToTop />);
        const button = screen.getByLabelText('Back to top');
        expect(button).toHaveAttribute('inert');
        scrollTo(window.innerHeight * 2);
        await waitFor(() => expect(button).not.toHaveAttribute('inert'));
        scrollTo(0);
        await waitFor(() => expect(button).toHaveAttribute('inert'));
    });

    it('goes to the top and hands the keyboard to the page', async () => {
        const go = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        render(
            <>
                <main id="content">Words</main>
                <BackToTop />
            </>,
        );
        scrollTo(window.innerHeight * 2);
        const button = screen.getByLabelText('Back to top');
        await waitFor(() => expect(button).not.toHaveAttribute('inert'));
        fireEvent.click(button);
        expect(go).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
        expect(screen.getByRole('main')).toHaveFocus();
    });
});
