import { describe, expect, it } from 'vitest';
import { countryName, isFilterable, queryDays, readTrend, verdict } from '../trend';

const TODAY = new Date('2026-12-25T15:00:00Z');
/** `values[0]` is today, then back a day at a time; quiet days are left out, as the API leaves them out. */
const rows = (values: number[]) =>
    values
        .map((value, back) => ({
            dimension: `${new Date(TODAY.getTime() - back * 86_400_000).toISOString().slice(0, 10)} 00:00:00`,
            value,
        }))
        .filter((row) => row.value > 0);
const EVENTS = { subject: 'Events', unit: ['event', 'events'] as [string, string] };
const week = (value: number) => Array.from({ length: 7 }, () => value);

describe('readTrend', () => {
    it('compares whole days, and leaves today out of the comparison', () => {
        const trend = readTrend(rows([500, ...week(12), ...week(10)]), 7, TODAY);
        expect([trend.now, trend.before]).toEqual([84, 70]);
        expect(verdict(EVENTS, 7, trend).text).toBe('Events are up 20% on the week before');
        expect(verdict(EVENTS, 7, trend).basis).toBe('in the last 7 whole days, 70 the week before.');
    });

    it('draws every whole day, quiet ones as zero, and keeps today to itself', () => {
        const trend = readTrend(rows([3, 0, 0, 5]), 7, TODAY);
        expect(trend.days.map((d) => d.now)).toEqual([0, 0, 0, 0, 5, 0, 0]);
        expect(trend.days.at(-1)?.day).toBe('2026-12-24');
        expect(trend.today).toBe(3);
    });

    it('says so when the only events are from today', () => {
        const { text, total, basis } = verdict(EVENTS, 7, readTrend(rows([1]), 7, TODAY));
        expect([text, total, basis]).toEqual(['1 event so far today', '0 events', 'in the last 7 whole days.']);
    });

    it('claims nothing when counting began inside the period before', () => {
        const trend = readTrend(rows([5, ...week(40), 40, 40]), 7, TODAY);
        expect(trend.before).toBeNull();
        expect(trend.days.every((d) => d.before === null)).toBe(true);
        const { text, basis } = verdict(EVENTS, 7, trend);
        expect(text).toBe('Events in the last 7 days');
        expect(basis).toContain('nothing is compared');
    });

    it('does not make a percentage out of a handful', () => {
        const trend = readTrend(rows([0, ...week(1), ...week(0).slice(1), 2]), 7, TODAY);
        const { text, basis } = verdict({ subject: 'Clicks on /summer', unit: ['click', 'clicks'] }, 7, trend);
        expect(text).toBe('Clicks on /summer in the last 7 days');
        expect(basis).toBe('in the last 7 whole days, 2 the week before. Too few to call a trend.');
    });

    it('calls a small change level', () => {
        expect(verdict(EVENTS, 7, readTrend(rows([0, ...week(101), ...week(100)]), 7, TODAY)).text).toBe(
            'Events are level with the week before',
        );
    });

    it('one day is compared with the day before it, and drawn inside its week', () => {
        const trend = readTrend(rows([1, 30, 40, ...week(5)]), 1, TODAY);
        expect(trend.days).toHaveLength(7);
        expect(verdict(EVENTS, 1, trend).text).toBe('Events are down 25% on the day before');
    });

    it('never asks for more days than the API can answer, and has nothing before 90 days', () => {
        expect([1, 7, 14, 30, 90].map(queryDays)).toEqual([15, 15, 29, 61, 89]);
        const trend = readTrend(rows(Array.from({ length: 90 }, () => 9)), 90, TODAY);
        expect(trend.before).toBeNull();
        expect(verdict(EVENTS, 90, trend).basis).toContain('three months');
    });

    it('survives a row it cannot read', () => {
        expect(readTrend([{ dimension: '', value: 4 }], 7, TODAY).now).toBe(0);
    });
});

it('names countries, and says so when there is none', () => {
    expect([countryName('DE'), countryName('XX'), countryName(''), countryName('T1'), countryName('unknown')]).toEqual([
        'Germany',
        'Unknown',
        'Unknown',
        'Tor network',
        'Unknown',
    ]);
});

it('knows what the API can filter on', () => {
    expect([isFilterable('page_view'), isFilterable('page view'), isFilterable("a'b")]).toEqual([true, false, false]);
});
