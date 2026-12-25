import { describe, expect, it } from 'vitest';
import { runsBetween, until } from '../CronDemoPage';

const from = new Date('2026-12-01T00:00:00Z');
const later = (hours: number) => new Date(from.getTime() + hours * 3_600_000);

describe('the cron demo', () => {
    it('finds every run in the window, in order, and stops at the count it is given', () => {
        expect(runsBetween('0 */6 * * *', from, later(24), 100).map((run) => run.toISOString().slice(11, 16))).toEqual([
            '06:00',
            '12:00',
            '18:00',
            '00:00',
        ]);
        expect(runsBetween('* * * * *', from, later(24), 10)).toHaveLength(10);
        expect(runsBetween('0 0 1 1 *', from, later(24), 10)).toEqual([]);
    });

    it('says how long until a run', () => {
        expect([until(30_000), until(200 * 60_000), until(180 * 60_000), until(12 * 86_400_000)]).toEqual([
            'in 1 min',
            'in 3 h 20 min',
            'in 3 h',
            'in 12 days',
        ]);
    });
});
