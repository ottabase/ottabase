import { AreaChart } from '@ottabase/charts/react';

const HOURS = [
    ['7:00', 38],
    ['7:30', 96],
    ['8:00', 184],
    ['8:30', 268],
    ['9:00', 421],
    ['9:30', 612],
] as const;

/** What the bakery took this morning; `latest` adds the order of the story. */
export default function SalesChart({ latest }: { latest: boolean }) {
    const data = HOURS.map(([time, taken]) => ({ time: time as string, Taken: taken as number }));
    if (latest) data.push({ time: '9:43', Taken: 654 });
    return (
        <AreaChart data={data} index="time" series={['Taken']} height={190} title="Taken this morning, in dollars" />
    );
}
