import { bucketKey, type ChartRow } from '@ottabase/charts';
import type { TrackerItem } from '@ottabase/charts/react';
import { getUserLocale } from '@ottabase/utils/timezone';

// A bakery that does not exist, and what it would have counted. Seeded, so the page looks the same on every load.

const DAY = 86_400_000;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// In the reader's own way of writing dates, as the axes are
const DAY_NAME = new Intl.DateTimeFormat(getUserLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
});
/** "Tuesday, December 15", for a day key. */
export const longDay = (day: string) => DAY_NAME.format(new Date(`${day}T00:00:00Z`));

/** Mulberry32: a tiny seeded PRNG. */
function seeded(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const days = (n: number) => Array.from({ length: n }, (_, i) => bucketKey(Date.now() - (n - 1 - i) * DAY, 'day'));
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

export function makeSample() {
    const rand = seeded(42);

    // Busy at the weekend, slowly growing; the online shop catches up after the new oven.
    const orders = days(60).map((day, i) => {
        const wd = weekdayOf(day);
        const weekend = wd === 0 || wd === 6 ? 46 : wd === 5 ? 22 : 0;
        return {
            day,
            shop: Math.round(118 + weekend + i * 0.5 + rand() * 22),
            online: Math.round(34 + weekend * 0.45 + (i > 38 ? (i - 38) * 2.1 : i * 0.2) + rand() * 14),
        };
    });
    const oven = orders[38]?.day ?? '';
    const saturday = orders.findIndex((row, i) => i > 8 && weekdayOf(row.day) === 6);

    const products = [
        { product: 'Country sourdough', sold: 412 },
        { product: 'Cinnamon knot', sold: 355 },
        { product: 'Seeded rye', sold: 238 },
        { product: 'Olive focaccia', sold: 187 },
        { product: 'Almond croissant', sold: 164 },
        { product: 'Milk bread', sold: 121 },
    ];
    const pages = [
        { name: '/menu', value: 9120 },
        { name: '/order', value: 3480 },
        { name: '/stories/the-new-oven', value: 2210 },
        { name: '/visit', value: 1640 },
        { name: '/wholesale', value: 720 },
    ];
    const paid = [
        { name: 'Card', value: 1840 },
        { name: 'Cash', value: 420 },
        { name: 'Account', value: 310 },
        { name: 'Gift card', value: 96 },
    ];
    const shelf = [
        ['Bread', 'Country sourdough', 412],
        ['Bread', 'Seeded rye', 238],
        ['Bread', 'Milk bread', 121],
        ['Bread', 'Baguette', 204],
        ['Bread', 'Spelt tin', 74],
        ['Pastry', 'Cinnamon knot', 355],
        ['Pastry', 'Almond croissant', 164],
        ['Pastry', 'Morning bun', 142],
        ['Pastry', 'Pear danish', 61],
        ['Savoury', 'Olive focaccia', 187],
        ['Savoury', 'Leek tart', 92],
        ['Savoury', 'Cheese straw', 58],
        ['Drinks', 'Filter coffee', 268],
        ['Drinks', 'Oat flat white', 131],
        ['Drinks', 'Lemonade', 44],
    ].map(([shelf, name, sold]) => ({ shelf, name, sold }));

    const ovens = ['Deck oven', 'Rack oven', 'Stone oven', 'Little oven'].flatMap((oven, oi) =>
        Array.from({ length: 34 }, () => {
            const kg = 0.3 + rand() * 1.9;
            return {
                oven,
                kg: Math.round(kg * 100) / 100,
                minutes: Math.round(16 + oi * 5 + kg * (13 + oi * 3) + rand() * 9),
            };
        }),
    );
    const cafes = [
        'Tidewater',
        'Fernhill',
        'Harbour',
        'Oslo Street',
        'The Annex',
        'Platform 2',
        'Mill Lane',
        'Juniper',
        'Northside',
    ].map((name, i) => {
        const visits = Math.round(4 + rand() * 24);
        return {
            name,
            visits,
            spend: Math.round(visits * (38 + rand() * 60)),
            loaves: Math.round(20 + rand() * 260 + i * 8),
        };
    });
    const breads = ['Crust', 'Crumb', 'Keeps for', 'Sourness', 'Rise', 'Easy to bake'].map((trait, i) => ({
        trait,
        sourdough: [92, 78, 88, 84, 70, 34][i],
        rye: [58, 64, 96, 72, 38, 52][i],
        focaccia: [44, 90, 30, 18, 66, 92][i],
    }));

    const till = [
        { step: 'In the till', value: 4820, total: true },
        { step: 'Counter', value: 2640 },
        { step: 'Orders', value: 1150 },
        { step: 'Flour', value: -980 },
        { step: 'Wages', value: -1420 },
        { step: 'Repairs', value: -260 },
    ];
    const funnel = [
        { name: 'Opened the menu', breakdown: { search: 5200, social: 3100, newsletter: 1700 } },
        { name: 'Filled a basket', breakdown: { search: 1900, social: 820, newsletter: 980 } },
        { name: 'Chose a time', breakdown: { search: 1240, social: 430, newsletter: 810 } },
        { name: 'Paid', breakdown: { search: 960, social: 260, newsletter: 720 } },
    ];
    const paths = {
        nodes: [
            { name: 'Search' },
            { name: 'Social' },
            { name: 'Newsletter' },
            { name: 'Menu' },
            { name: 'Stories' },
            { name: 'Ordered' },
            { name: 'Left' },
        ],
        links: [
            { source: 'Search', target: 'Menu', value: 3200 },
            { source: 'Search', target: 'Stories', value: 1400 },
            { source: 'Social', target: 'Stories', value: 2600 },
            { source: 'Social', target: 'Menu', value: 500 },
            { source: 'Newsletter', target: 'Menu', value: 1100 },
            { source: 'Menu', target: 'Ordered', value: 1900 },
            { source: 'Menu', target: 'Left', value: 2900 },
            { source: 'Stories', target: 'Ordered', value: 600 },
            { source: 'Stories', target: 'Left', value: 3400 },
        ],
    };

    const hours: ChartRow[] = [];
    WEEKDAYS.forEach((day, di) => {
        for (let h = 7; h <= 18; h++) {
            // Closed on Mondays after noon: no reading, not a zero.
            if (di === 0 && h > 12) continue;
            const morning = Math.exp(-((h - 9) ** 2) / 5) * 34;
            const lunch = Math.exp(-((h - 13) ** 2) / 3) * 22;
            hours.push({
                hour: String(h),
                day,
                orders: Math.round((morning + lunch) * (di > 4 ? 1.5 : 1) + rand() * 6),
            });
        }
    });
    const baked = days(365).map((date) => {
        const wd = weekdayOf(date);
        return { date, value: wd === 1 && rand() < 0.7 ? 0 : Math.round((wd === 6 ? 9 : 4) * (0.4 + rand())) };
    });
    const oven90: TrackerItem[] = days(90).map((day, i) => {
        const color = i === 51 ? 'danger' : i === 52 || i === 17 || i === 74 ? 'warning' : 'success';
        return {
            color,
            tooltip: longDay(day),
            detail: color === 'danger' ? 'Cold for 42 minutes' : color === 'warning' ? 'Slow to heat' : 'Hot all day',
        };
    });
    const weeks = Array.from({ length: 12 }, (_, i) => Math.round(800 + i * 32 + rand() * 260));

    return {
        orders,
        oven,
        saturday,
        products,
        pages,
        paid,
        shelf,
        ovens,
        cafes,
        breads,
        till,
        funnel,
        paths,
        hours,
        baked,
        oven90,
        weeks,
    };
}

export type Sample = ReturnType<typeof makeSample>;

/** The awkward shapes real data arrives in. */
export const SHAPES = {
    everyday: 'An ordinary fortnight',
    none: 'Nothing yet',
    one: 'One reading',
    zeros: 'All zeros',
    negative: 'Below zero',
    gaps: 'Missing days',
    names: 'Very long names',
    many: '200 days',
} as const;
export type Shape = keyof typeof SHAPES;

export function shaped(shape: Shape): ChartRow[] {
    const rand = seeded(9);
    const wave = (i: number) => 60 + Math.sin(i / 2.2) * 22 + i * 1.4 + rand() * 12;
    const rows = (n: number, value: (i: number) => number | null) =>
        days(n).map((day, i) => {
            const orders = value(i);
            return { day, orders, returns: orders === null ? null : Math.round(orders * 0.28 + rand() * 6) };
        });
    switch (shape) {
        case 'none':
            return [];
        case 'one':
            return rows(1, () => 64);
        case 'zeros':
            return days(14).map((day) => ({ day, orders: 0, returns: 0 }));
        case 'negative':
            return rows(14, (i) => Math.round(Math.sin(i / 1.9) * 48 + 6 + rand() * 10));
        case 'gaps':
            return rows(14, (i) => ([3, 4, 8, 10].includes(i) ? null : Math.round(wave(i))));
        case 'names':
            return [
                'Country sourdough with toasted sunflower and pumpkin seeds',
                'Almond croissant',
                'Olive, rosemary and confit garlic focaccia by the slice',
                'Cinnamon and cardamom morning knot',
                'Rye',
            ].map((day, i) => ({ day, orders: 96 - i * 15, returns: 20 - i * 3 }));
        case 'many':
            return rows(200, (i) => Math.round(wave(i / 3) + rand() * 20));
        default:
            return rows(14, (i) => Math.round(wave(i)));
    }
}

const MINUTE = 60_000;

/** `n` rows of minute metrics, with a rare incident in them: one minute in a few thousand spikes. */
export function minutes(n: number): ChartRow[] {
    const rand = seeded(7);
    const start = Date.UTC(2026, 8, 1);
    const rows: ChartRow[] = new Array(n);
    let level = 120;
    for (let i = 0; i < n; i++) {
        level = Math.min(400, Math.max(40, level + (rand() - 0.5) * 6));
        const spike = rand() < 0.0003 ? level * (3 + rand() * 4) : 0;
        rows[i] = {
            t: new Date(start + i * MINUTE).toISOString().slice(0, 16),
            p50: Math.round(level),
            p95: Math.round(level * 1.9 + rand() * 30 + spike),
        };
    }
    return rows;
}

export const REGIONS = ['Europe', 'Americas', 'Asia'];
export function requests(n: number): ChartRow[] {
    const rand = seeded(8);
    return Array.from({ length: n }, () => {
        const ri = Math.floor(rand() * REGIONS.length);
        const kb = Math.round(1 + rand() ** 3 * 2000);
        return { region: REGIONS[ri], kb, ms: Math.round(30 + ri * 30 + kb * (0.1 + ri * 0.04) + rand() ** 2 * 400) };
    });
}

const TENANTS = ['northwind', 'contoso', 'fabrikam', 'tailspin', 'litware', 'adatum'];
export function files(n: number): ChartRow[] {
    const rand = seeded(6);
    return Array.from({ length: n }, (_, i) => ({
        name: `file-${i.toString(36)}`,
        // Heavy-tailed, like real storage: a few huge files hold most of the bytes.
        mb: Math.min(80_000, Math.round(0.5 / (rand() || 1e-9) ** 1.4)),
        tenant: TENANTS[Math.floor(rand() ** 1.5 * TENANTS.length)],
    }));
}

/** Entries that net out over a season: the running total swings rather than climbs. */
export function ledger(n: number): ChartRow[] {
    const rand = seeded(5);
    return Array.from({ length: n }, (_, i) => ({
        entry: `#${i + 1}`,
        amount: Math.round((rand() - 0.5) * 200 + 6 * Math.sin((i / n) * Math.PI * 6)),
    }));
}

const MINUTE_LABEL = new Intl.DateTimeFormat(getUserLocale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
});
export const minuteLabel = (v: string) => MINUTE_LABEL.format(new Date(`${v}Z`));

export function checks(n: number): TrackerItem[] {
    const rand = seeded(4);
    const start = Date.UTC(2026, 8, 1);
    return Array.from({ length: n }, (_, i) => {
        const r = rand();
        const color = r > 0.99995 ? 'danger' : r > 0.9997 ? 'warning' : 'success';
        return {
            color,
            tooltip: minuteLabel(new Date(start + i * MINUTE).toISOString().slice(0, 16)),
            detail: color === 'danger' ? 'Down' : color === 'warning' ? 'Slow' : 'Up',
        };
    });
}
