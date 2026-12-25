import { bucketKey, formatNumber, parseDate } from '@ottabase/charts';

export interface AnalyticsRow {
    dimension: string;
    clicks?: number;
    value?: number;
}

export interface TrendDay {
    day: string;
    now: number;
    /** The same day one period earlier; null where nothing is known about it. */
    before: number | null;
}

export interface Trend {
    /** Whole days, oldest first, up to yesterday. A day that is not over would read as a fall. */
    days: TrendDay[];
    /** Whole days the period has, and what they add up to. */
    whole: number;
    now: number;
    /** The same number of days before those; null when there is no full period to compare with. */
    before: number | null;
    /** Today, which is not over. */
    today: number;
}

/** Below this many events a percentage says more than the numbers do. */
const ENOUGH = 20;
/** Analytics Engine keeps about three months, and the day query answers at most 90 rows. */
const LONGEST = 89;

export const rowValue = (row: AnalyticsRow): number => Math.round(row.clicks ?? row.value ?? 0);

/** Days a period draws: one day alone is not a line, so it is shown inside its week. */
export const drawnDays = (period: number): number => Math.max(period, 7);

/**
 * Days to ask for. The oldest day of an answer starts at this hour, not at midnight, so one more is fetched than is
 * used: a comparison made of whole days does not lean towards the newer half.
 */
export const queryDays = (period: number): number => Math.min(LONGEST, drawnDays(period) * 2 + 1);

const dayBefore = (today: Date, back: number) =>
    bucketKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back)), 'day');

/** Day rows (only the days that had events) to a line with every day on it, and the period before beside it. */
export function readTrend(rows: AnalyticsRow[], period: number, today: Date = new Date()): Trend {
    const counts = new Map<string, number>();
    let first: string | null = null;
    for (const row of rows) {
        if (Number.isNaN(parseDate(row.dimension).getTime())) continue;
        const key = bucketKey(row.dimension, 'day');
        counts.set(key, (counts.get(key) ?? 0) + rowValue(row));
        if (first === null || key < first) first = key;
    }
    const at = (back: number) => counts.get(dayBefore(today, back)) ?? 0;
    const sum = (from: number, count: number) =>
        Array.from({ length: count }, (_, i) => at(from + i)).reduce((a, b) => a + b, 0);
    // Something was counted that long ago or earlier, so it was being counted all the way from there.
    const countedSince = (back: number) => back < LONGEST && first !== null && first <= dayBefore(today, back);

    const drawn = Math.min(drawnDays(period), LONGEST - 1);
    const whole = Math.min(period, drawn);
    const line = countedSince(drawn * 2);
    return {
        days: Array.from({ length: drawn }, (_, i): TrendDay => {
            const back = drawn - i;
            return { day: dayBefore(today, back), now: at(back), before: line ? at(back + drawn) : null };
        }),
        whole,
        now: sum(1, whole),
        before: countedSince(whole * 2) ? sum(1 + whole, whole) : null,
        today: at(0),
    };
}

const BEFORE: Record<number, string> = {
    1: 'the day before',
    7: 'the week before',
    14: 'the two weeks before',
    30: 'the 30 days before',
};
/** "the week before", "the 90 days before". */
export const beforeName = (period: number): string => BEFORE[period] ?? `the ${period} days before`;

/** "last day", "last 7 days". */
export const periodName = (period: number): string => (period === 1 ? 'last day' : `last ${period} days`);

/**
 * The answer in one sentence and the figures it stands on, and never more than they carry: a percentage needs a full
 * period before it and enough events to mean something. `subject` is plural: "Events", "Clicks on /summer".
 */
export function verdict(
    { subject, unit: [one, many] }: { subject: string; unit: [one: string, many: string] },
    period: number,
    trend: Trend,
): { text: string; total: string; basis: string } {
    const { now, before, today, whole } = trend;
    const than = beforeName(period);
    const days = whole === 1 ? 'yesterday' : `in the last ${whole} whole days`;
    const count = (n: number) => `${formatNumber(n)} ${n === 1 ? one : many}`;
    const answer = (text: string, basis: string) => ({ text, total: count(now), basis: `${days}${basis}` });

    if (now === 0 && today > 0) return answer(`${count(today)} so far today`, '.');
    const open = `${subject} in the ${periodName(period)}`;
    if (before === null) {
        return answer(
            open,
            period * 2 < LONGEST
                ? `. There is not a full count of ${than} yet, so nothing is compared.`
                : '. Analytics are kept for three months, so there is nothing before this to compare it with.',
        );
    }
    const against = `, ${formatNumber(before)} ${than}.`;
    if (before < ENOUGH) return answer(open, `${against} Too few to call a trend.`);
    const change = Math.round(((now - before) / before) * 100);
    return answer(
        Math.abs(change) < 3
            ? `${subject} are level with ${than}`
            : `${subject} are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on ${than}`,
        against,
    );
}

const REGIONS =
    typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;

/** "DE" to "Germany". Cloudflare says XX when it does not know, and T1 for Tor. */
export function countryName(code: string): string {
    const known = code?.trim().toUpperCase();
    if (!known || known === 'XX' || known === 'UNKNOWN') return 'Unknown';
    if (known === 'T1') return 'Tor network';
    try {
        return (/^[A-Z]{2}$/.test(known) && REGIONS?.of(known)) || code;
    } catch {
        return code;
    }
}

/** Exactly what the API can filter on. It ignores anything else and answers with every event, so it is stopped here. */
export const isFilterable = (value: string): boolean => /^[a-zA-Z0-9_.-]+$/.test(value);
