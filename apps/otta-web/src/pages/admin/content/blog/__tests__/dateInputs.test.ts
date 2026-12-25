import { describe, expect, it } from 'vitest';
import { fromLocalInput, toLocalInput } from '../dateInputs';

describe('schedule dates in the editors', () => {
    it('opens a stored moment on the clock it was typed on', () => {
        const nineInTheMorning = new Date(2027, 0, 5, 9, 0).getTime();
        expect(toLocalInput(nineInTheMorning)).toBe('2027-01-05T09:00');
    });

    it('does not move a schedule that is opened and saved again', () => {
        const stored = new Date(2027, 5, 30, 23, 45).getTime();
        expect(fromLocalInput(toLocalInput(stored))).toBe(stored);
    });

    it('reads nothing, and nonsense, as no date', () => {
        expect(toLocalInput(null)).toBe('');
        expect(toLocalInput('soon')).toBe('');
        expect(fromLocalInput('')).toBeNull();
        expect(fromLocalInput('not a date')).toBeNull();
    });
});
