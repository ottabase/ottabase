import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SheetError } from '../SheetError';

it('brings the reason into view, in browsers where scrolling answers with a promise too', () => {
    const scrolled = vi.fn(() => Promise.resolve());
    HTMLElement.prototype.scrollIntoView = scrolled as never;
    const { rerender, unmount } = render(<SheetError title="Not created" reason="The name is taken" />);
    rerender(<SheetError title="Not created" reason="The database did not answer" />);
    expect(screen.getByRole('alert')).toHaveTextContent('The database did not answer');
    expect(scrolled).toHaveBeenCalledTimes(2);
    expect(unmount).not.toThrow();
});
