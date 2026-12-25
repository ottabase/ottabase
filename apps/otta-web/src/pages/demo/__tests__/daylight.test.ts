import { describe, expect, it } from 'vitest';
import { CITIES, daylight, hoursAndMinutes, yearOfDaylight } from '../daylight';

/** Hours and minutes as an almanac prints them, to within five minutes. */
const close = (hours: number, h: number, m: number) => Math.abs(hours * 60 - (h * 60 + m)) <= 5;
const at = (name: string) => CITIES.find((city) => city.name === name)!.latitude;

describe('daylight', () => {
    it('agrees with the almanac on the longest and the shortest day', () => {
        // June 21 is day 172, December 21 is day 355
        expect(close(daylight(at('Reykjavík'), 172), 21, 8)).toBe(true);
        expect(close(daylight(at('Reykjavík'), 355), 4, 7)).toBe(true);
        expect(close(daylight(at('London'), 172), 16, 38)).toBe(true);
        expect(close(daylight(at('London'), 355), 7, 50)).toBe(true);
    });

    it('gives everyone about twelve hours at the equinox', () => {
        for (const { latitude } of CITIES) expect(Math.abs(daylight(latitude, 79) - 12)).toBeLessThan(0.35);
    });

    it('knows days without a night and nights without a day', () => {
        expect(daylight(80, 172)).toBe(24);
        expect(daylight(80, 355)).toBe(0);
    });

    it('has a row for each day, leap years too, and never sixty minutes', () => {
        expect(yearOfDaylight(2026)).toHaveLength(365);
        expect(yearOfDaylight(2028)).toHaveLength(366);
        expect(hoursAndMinutes(11.9999)).toEqual([12, 0]);
    });
});
