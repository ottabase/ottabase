import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorDisplay, ErrorBoundary } from '../ErrorBoundary';

afterEach(() => vi.restoreAllMocks());

describe('ErrorBoundary', () => {
    it('says what broke and lets the person try again', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        let broken = true;
        const Page = () => {
            if (broken) throw new Error('No such column: total');
            return <p>Orders</p>;
        };
        render(
            <ErrorBoundary>
                <Page />
            </ErrorBoundary>,
        );
        expect(screen.getByRole('heading', { level: 1, name: 'This page broke' })).toBeTruthy();
        expect(screen.getByText('No such column: total')).toBeTruthy();

        broken = false;
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(screen.getByText('Orders')).toBeTruthy();
    });
});

describe('ApiErrorDisplay', () => {
    it('shows the message, and the retry only when there is one', () => {
        const retry = vi.fn();
        const { rerender } = render(<ApiErrorDisplay error={new Error('The list did not load')} onRetry={retry} />);
        expect(screen.getByRole('alert').textContent).toContain('The list did not load');
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(retry).toHaveBeenCalledOnce();

        rerender(<ApiErrorDisplay error={new Error('The list did not load')} />);
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });
});
