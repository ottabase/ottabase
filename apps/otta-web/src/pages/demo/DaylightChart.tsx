import { LineChart, type ReferenceLine } from '@ottabase/charts/react';
import { RollingNumber, useMediaQuery } from '@ottabase/ui';
import { useMemo, useState } from 'react';
import { CITIES, hoursAndMinutes, yearOfDaylight, type Day } from './daylight';

// Module constants: a new array each render makes the chart work its layout out again
const SERIES = CITIES.map(({ key, name, color }) => ({ key, label: name, color }));
const NOON: ReferenceLine[] = [{ value: 12 }];
const CLOCK = [0, 6, 12, 18, 24];
const HOURS = (value: number) => {
    const [hours, minutes] = hoursAndMinutes(value);
    return minutes ? `${hours} h ${minutes} m` : `${hours} h`;
};
const month = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const wholeDay = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const MONTH = (date: string) => month.format(new Date(date));
const DAY = (date: string) => wholeDay.format(new Date(date));
/** Rows are days in UTC; "today" is the reader's own. */
const todayIndex = (now: Date) =>
    Math.round(
        (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 1)) / 864e5,
    );

/**
 * The length of every day of the year in five cities from the far north to the far south. The figures over it read the
 * day under the pointer, and today when nobody points.
 */
export function DaylightChart() {
    const [now] = useState(() => new Date());
    const days = useMemo(() => yearOfDaylight(now.getFullYear()), [now]);
    const today = todayIndex(now);
    const [read, setRead] = useState<number | null>(null);
    const row: Day = days[read ?? today];
    const annotations = useMemo(() => [{ index: today, label: 'Today' }], [today]);
    const roomy = useMediaQuery('(min-width: 80rem)');

    return (
        <div className="flex flex-1 flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-1">
                <h2 className="text-2xl font-semibold leading-tight tracking-[-0.04em]">How long is the day?</h2>
                <p className="text-sm text-muted-foreground" aria-live="off">
                    {read === null || read === today ? 'Today, ' : ''}
                    <span className="tabular-nums">{DAY(row.date)}</span>
                </p>
            </div>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-5 sm:gap-x-5">
                {CITIES.map(({ key, name, color }) => {
                    const [hours, minutes] = hoursAndMinutes(row[key] as number);
                    return (
                        <div
                            key={key}
                            className="flex min-w-0 flex-col gap-0.5 border-t-2 pt-2"
                            style={{ borderColor: color }}
                        >
                            <dt className="truncate text-[0.8125rem] text-muted-foreground">{name}</dt>
                            <dd className="whitespace-nowrap font-heading text-xl font-semibold tabular-nums tracking-[-0.03em]">
                                <RollingNumber value={hours} />
                                <span className="ml-0.5 text-sm font-medium text-muted-foreground">h</span>{' '}
                                <RollingNumber value={minutes} />
                                <span className="ml-0.5 text-sm font-medium text-muted-foreground">m</span>
                            </dd>
                        </div>
                    );
                })}
            </dl>
            <LineChart
                title="Hours of daylight through the year"
                data={days}
                index="date"
                series={SERIES}
                height={roomy ? 420 : 300}
                yTicks={CLOCK}
                curve="monotone"
                dots="none"
                showLegend={false}
                valueFormatter={HOURS}
                indexFormatter={DAY}
                indexTickFormatter={MONTH}
                referenceLines={NOON}
                annotations={annotations}
                renderTooltip={() => null}
                onActiveChange={(point) => setRead(point?.index ?? null)}
            />
            <p className="text-sm text-muted-foreground">
                Worked out from the sun, for every day of the year. Twice, everyone gets the same.
            </p>
        </div>
    );
}
