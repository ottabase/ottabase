import { describe, expect, it } from 'vitest';
import { groupByMonth } from '../groupByMonth';

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime();

describe('groupByMonth', () => {
    it('stretches newest first, and names a year once', () => {
        const months = groupByMonth([at(2026, 11, 3), at(2025, 12, 1), at(2026, 12, 9), at(2026, 12, 20)], (d) => d);
        expect(months.map((m) => [m.key, m.year, m.items.length])).toEqual([
            ['2026-11', '2026', 2],
            ['2026-10', '', 1],
            ['2025-11', '2025', 1],
        ]);
        expect(months[0].items[0]).toBe(at(2026, 12, 20));
    });
    it('has no stretches for nothing', () => {
        expect(groupByMonth([], () => 0)).toEqual([]);
    });
});
