/** A small shop's invoices: the same 64 on every visit, so the demo tells the same story each time. */
export interface Invoice extends Record<string, unknown> {
    id: string;
    customer: string;
    email: string;
    status: 'paid' | 'due' | 'late' | 'draft';
    amount: number;
    plan: string;
    country: string;
    issuedAt: string;
    dueAt: string;
    seats: number;
}

const PEOPLE = [
    ['Meridian Press', 'johannes@meridian.example', 'Ireland'],
    ['Kelp & Co', 'carl@kelp.example', 'Sweden'],
    ['Northlight Studio', 'fernando@northlight.example', 'Portugal'],
    ['Tamarind Foods', 'srinivasa@tamarind.example', 'India'],
    ['Halyard Rigging', 'ernest@halyard.example', 'New Zealand'],
    ['Paper Kite School', 'confucius@paperkite.example', 'Singapore'],
    ['Bright Fathom', 'ibn.battuta@fathom.example', 'United Arab Emirates'],
    ['Old Mill Bakery', 'wolfgang@oldmill.example', 'Austria'],
    ['Copperline Audio', 'alexander@copperline.example', 'Canada'],
    ['Lowtide Surf', 'nellie@lowtide.example', 'Australia'],
    ['Ember & Ash', 'ada@emberash.example', 'United Kingdom'],
    ['Fieldnote Farms', 'sor.juana@fieldnote.example', 'Mexico'],
    ['Quiet Harbour', 'hokusai@quietharbour.example', 'Japan'],
] as const;
const PLANS = [
    ['Solo', 12],
    ['Team', 48],
    ['Studio', 120],
] as const;
const DAY = 86_400_000;

export const INVOICES: Invoice[] = Array.from({ length: 64 }, (_, i) => {
    const [customer, email, country] = PEOPLE[(i * 5) % PEOPLE.length];
    const [plan, price] = PLANS[(i * 7) % 3];
    const seats = 1 + ((i * 11) % 9);
    const issued = Date.UTC(2026, 11, 22) - i * 3 * DAY;
    return {
        id: `INV-${1064 - i}`,
        customer,
        email,
        country,
        plan,
        seats,
        amount: price * seats,
        status: i < 2 ? 'draft' : i % 9 === 4 ? 'late' : i < 12 && i % 3 ? 'due' : 'paid',
        issuedAt: new Date(issued).toISOString(),
        dueAt: new Date(issued + 14 * DAY).toISOString(),
    };
});

/** What a list endpoint does with the same question: search, order, one page. */
export function askServer(query: {
    search: string;
    orderBy?: string;
    direction?: 'asc' | 'desc';
    page: number;
    perPage: number;
}): Promise<{ rows: Invoice[]; total: number }> {
    const q = query.search.trim().toLowerCase();
    const found = INVOICES.filter((row) => !q || `${row.customer} ${row.id} ${row.country}`.toLowerCase().includes(q));
    if (query.orderBy) {
        const key = query.orderBy;
        const sign = query.direction === 'desc' ? -1 : 1;
        found.sort((a, b) => {
            const [x, y] = [a[key], b[key]];
            return sign * (typeof x === 'number' ? x - (y as number) : String(x).localeCompare(String(y)));
        });
    }
    const from = (query.page - 1) * query.perPage;
    return new Promise((resolve) =>
        setTimeout(() => resolve({ rows: found.slice(from, from + query.perPage), total: found.length }), 700),
    );
}
