import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBigChart } from '../BigChart';

function Big() {
    const { title, chart, controls } = useBigChart();
    return (
        <>
            <h2>{title}</h2>
            {chart}
            {controls}
        </>
    );
}

describe('useBigChart', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));

    it('says how long a drawing took once somebody asked for one, not for the page loading', async () => {
        render(<Big />);
        await settle();
        expect(screen.getByRole('heading').textContent).toBe('5,000 rows');
        expect(screen.queryByText(/Drawn in/)).toBeNull();

        fireEvent.click(screen.getByRole('radio', { name: '100,000' }));
        await settle();
        expect(screen.getByRole('heading').textContent).toBe('100,000 rows');
        expect(screen.getByText(/Drawn in/).textContent).toMatch(/^Drawn in \d+ ms$/);
    });
});
