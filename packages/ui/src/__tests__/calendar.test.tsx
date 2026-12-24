import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Calendar } from '../../components/ui/calendar';

function Stay({ initial }: { initial?: { from: Date | undefined; to?: Date } }) {
    const [range, setRange] = useState(initial);
    return (
        <Calendar
            mode="range"
            defaultMonth={new Date(2027, 0)}
            selected={range}
            onSelect={(next) => setRange(next ?? { from: undefined })}
        />
    );
}
const day = (name: RegExp) => screen.getByRole('button', { name });
const cell = (name: RegExp) => day(name).closest('td, [role="gridcell"]')!;

describe('Calendar, a range', () => {
    it('is one band under the days, not a tile for each', () => {
        render(<Stay initial={{ from: new Date(2027, 0, 18), to: new Date(2027, 0, 22) }} />);
        expect(cell(/January 20/)).toHaveClass('bg-accent');
        expect(day(/January 20/)).not.toHaveClass('bg-accent');
        expect(day(/January 18/)).toHaveClass('bg-primary');
        expect(day(/January 22/)).toHaveClass('bg-primary');
    });

    it('shows what the next press would take, and the press still lands on the day under the pointer', () => {
        render(<Stay />);
        fireEvent.click(day(/January 5/));
        const target = day(/January 14/);
        fireEvent.mouseEnter(target);
        expect(cell(/January 9/).className).toContain('bg-accent/55');
        // The same element as before the pointer came: a press is not lost to a redraw
        expect(day(/January 14/)).toBe(target);

        fireEvent.click(target);
        expect(cell(/January 9/)).toHaveClass('bg-accent');
        expect(day(/January 14/)).toHaveAttribute('data-range-end', 'true');
    });
});
