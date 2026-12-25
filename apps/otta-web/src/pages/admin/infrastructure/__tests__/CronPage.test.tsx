import { describe, expect, it } from 'vitest';
import { cronVerdict } from '../CronPage';
import {
    byNextRun,
    clampCronPage,
    describeCron,
    formatCronPayload,
    hoursOf,
    isOverdue,
    runsAllDay,
    runsInDay,
    utcTime,
} from '../cron-page-utils';

const NOW = Date.UTC(2026, 11, 25, 9, 30, 20);
const MINUTE = 60_000;
const task = (name: string, inMinutes: number | null, over = {}) => ({
    name,
    isActive: true,
    schedule: '* * * * *',
    lastStatus: 'success',
    nextRunAt: inMinutes === null ? null : new Date(NOW + inMinutes * MINUTE).toISOString(),
    ...over,
});

describe('AdminCronPage helpers', () => {
    it('moves an empty deleted last page back into the refreshed page range', () => {
        expect(clampCronPage(3, 2)).toBe(2);
        expect(clampCronPage(2, 1)).toBe(1);
        expect(clampCronPage(1, 0)).toBe(1);
    });

    it('renders a corrupt legacy payload without crashing the page', () => {
        expect(formatCronPayload('{"ok":true}')).toBe('{\n  "ok": true\n}');
        expect(formatCronPayload('{broken')).toBe('{broken');
    });

    it('says a schedule in words, and leaves an unusual one as written', () => {
        expect(describeCron('* * * * *')).toBe('Every minute');
        expect(describeCron('*/15 * * * *')).toBe('Every 15 minutes');
        expect(describeCron('0 * * * *')).toBe('Every hour');
        expect(describeCron('0 */4 * * *')).toBe('Every 4 hours');
        expect(describeCron('30 */4 * * *')).toBe('Every 4 hours at :30');
        expect(describeCron('17 4 * * *')).toBe('Every day at 04:17');
        expect(describeCron('0 9 * * 1-5')).toBe('Weekdays at 09:00');
        expect(describeCron('0 0 * * 0')).toBe('Sundays at 00:00');
        expect(describeCron('0 0 1 * *')).toBe('Day 1 of the month at 00:00');
        expect(describeCron('0 0 1 1 *')).toBeNull();
        expect(describeCron('5,10 * * * *')).toBeNull();
        expect(describeCron('nonsense')).toBeNull();
    });

    it('finds the runs of the next 24 hours, on the minute and in UTC', () => {
        const times = (schedule: string) => runsInDay(schedule, NOW)!.map(utcTime);
        expect(times('23 2 * * *')).toEqual(['02:23']);
        expect(times('30 */8 * * *')).toEqual(['16:30', '00:30', '08:30']);
        // A Friday: nothing for a task that runs on Sundays, and the 26th is the day after
        expect(times('0 0 * * 0')).toEqual([]);
        expect(times('0 6 26 * *')).toEqual(['06:00']);
        expect(runsInDay('* * * * *', NOW)).toHaveLength(1440);
        expect(runsAllDay(runsInDay('*/5 * * * *', NOW)!)).toBe(true);
        expect(runsAllDay(runsInDay('0 * * * *', NOW)!)).toBe(false);
        expect(runsInDay('not a schedule', NOW)).toBeNull();
    });

    it('puts what is overdue first, then what runs next, and paused tasks last', () => {
        const tasks = [
            task('paused', -500, { isActive: false }),
            task('tomorrow', 900),
            task('b', 1),
            task('a', 1),
            task('late', -45),
            task('later still', -400),
        ];
        expect(byNextRun(tasks, NOW).map(({ name }) => name)).toEqual([
            'later still',
            'late',
            'a',
            'b',
            'tomorrow',
            'paused',
        ]);
        // The Worker looks once a minute: a few minutes past is not late
        expect(isOverdue(task('x', -4), NOW)).toBe(false);
    });

    it('answers whether anything is wrong', () => {
        const title = (...tasks: ReturnType<typeof task>[]) => cronVerdict(tasks, NOW).title;
        const failed = { lastStatus: 'failed' };
        expect(title(task('a', 1), task('b', 5))).toBe('Nothing failed on its last run');
        expect(title(task('vault:backup', 5, failed), task('b', 5))).toBe('vault:backup failed on its last run');
        expect(title(task('a', 5, failed), task('b', 5, failed))).toBe('Two tasks failed on their last run');
        // Paused after it failed: nobody waits for it
        expect(title(task('a', 5, { ...failed, isActive: false }), task('b', 5))).toBe(
            'Nothing failed on its last run',
        );
        expect(title(task('a', -60), task('b', 5))).toBe('One task is overdue');
        expect(title(task('a', -60, failed), task('b', -600))).toBe('The clock is not running');
        expect(title(task('a', 5, { isActive: false }))).toBe('Everything is paused');
    });

    it('writes every third hour under the line, none of them on top of "Now"', () => {
        const hours = hoursOf(NOW);
        expect(hours.map(({ label }) => label)).toEqual([
            'Now',
            '12:00',
            '15:00',
            '18:00',
            '21:00',
            '00:00',
            '03:00',
            '06:00',
            '09:00',
        ]);
        expect(hours.filter(({ minor }) => !minor).map(({ label }) => label)).toEqual([
            'Now',
            '18:00',
            '00:00',
            '06:00',
        ]);
    });
});
