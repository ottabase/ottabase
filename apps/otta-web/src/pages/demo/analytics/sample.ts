import type { AnalyticsRow } from '@/pages/analytics/trend';

export type Group = 'event' | 'country' | 'day';

const EVENTS: [string, number][] = [
    ['page_view', 412],
    ['add_to_basket', 96],
    ['signup_click', 41],
    ['checkout', 28],
    ['share', 9],
];
const COUNTRIES: [string, number][] = [
    ['IN', 0.44],
    ['US', 0.21],
    ['DE', 0.12],
    ['GB', 0.11],
    ['BR', 0.07],
    ['JP', 0.05],
];

/** The same wobble for the same day, so nothing jumps when a control moves. */
const wobble = (n: number) =>
    0.8 + 0.4 * Math.abs(Math.sin(n * 12.9898) * 43758.5453 - Math.floor(Math.sin(n * 12.9898) * 43758.5453));
const onDay = (event: string | null, back: number, today: Date) => {
    const weekend = [0, 6].includes(new Date(today.getTime() - back * 86_400_000).getUTCDay());
    const base = EVENTS.filter(([name]) => !event || name === event).reduce((sum, [, count]) => sum + count, 0);
    return Math.round(base * wobble(back + 1) * (weekend ? 1.35 : 1) * (1 - back * 0.004));
};

/** Rows as the API answers them, made up: a bakery's little shop. */
export function sampleRows(groupBy: Group, days: number, event: string | null, today = new Date()): AnalyticsRow[] {
    const backs = Array.from({ length: days }, (_, i) => days - 1 - i);
    if (groupBy === 'day') {
        return backs.map((back) => ({
            dimension: `${new Date(today.getTime() - back * 86_400_000).toISOString().slice(0, 10)} 00:00:00`,
            value: onDay(event, back, today),
        }));
    }
    const total = (name: string | null) => backs.reduce((sum, back) => sum + onDay(name, back, today), 0);
    if (groupBy === 'country') {
        const all = total(event);
        return COUNTRIES.map(([dimension, share]) => ({ dimension, value: Math.round(all * share) }));
    }
    return EVENTS.filter(([name]) => !event || name === event).map(([name]) => ({
        dimension: name,
        value: total(name),
    }));
}

export const SAMPLE_EVENTS = EVENTS.map(([name]) => name);
