import { AreaChart } from '@ottabase/charts/react';

/*
 * What Michelangelo was really paid, in ducats: the Pietà by its contract, the rest as he told it to Condivi, who
 * printed it in 1553. (Holroyd, "Michael Angelo Buonarroti", has both.)
 */
const PAID: Record<number, number> = {
    1499: 450, // The Pietà
    1504: 400 + 100, // David, and a Madonna for two merchants from Flanders
    1508: 1000, // The Pope in bronze, for Bologna
};
const CEILING = { year: 1512, paid: 3000 };
const FIRST = 1499;

/** What the studio had been paid by each year, all of it added up; `latest` adds the invoice of the story. */
export default function EarningsChart({ latest }: { latest: boolean }) {
    let earned = 0;
    const data = Array.from({ length: CEILING.year - FIRST + (latest ? 1 : 0) }, (_, index) => {
        const year = FIRST + index;
        earned += year === CEILING.year ? CEILING.paid : (PAID[year] ?? 0);
        return { year: String(year), Earned: earned };
    });
    return (
        <AreaChart data={data} index="year" series={['Earned']} height={170} title="Earned since 1499, in dollars" />
    );
}
