/** How long the day is, worked out from the sun and not from a table, for the chart at the front of the demos. */

export interface City {
    key: string;
    name: string;
    latitude: number;
    /** From the cool end of the chart colours to the warm one, north to south. */
    color: string;
}

export const CITIES: City[] = [
    { key: 'reykjavik', name: 'Reykjavík', latitude: 64.15, color: 'hsl(var(--chart-2))' },
    { key: 'london', name: 'London', latitude: 51.51, color: 'hsl(var(--chart-6))' },
    { key: 'kochi', name: 'Kochi', latitude: 9.97, color: 'hsl(var(--chart-1))' },
    { key: 'capetown', name: 'Cape Town', latitude: -33.92, color: 'hsl(var(--chart-3))' },
    { key: 'ushuaia', name: 'Ushuaia', latitude: -54.8, color: 'hsl(var(--chart-5))' },
];

const RADIAN = Math.PI / 180;
/** The sun has risen when its upper edge shows, which the air bends into sight a little early. */
const HORIZON = Math.sin(-0.833 * RADIAN);

/** Hours from sunrise to sunset at a latitude, on a day of the year (1 is January 1). */
export function daylight(latitude: number, day: number): number {
    // How far north the sun stands (Spencer, 1971)
    const turn = ((2 * Math.PI) / 365) * (day - 1);
    const sun =
        0.006918 -
        0.399912 * Math.cos(turn) +
        0.070257 * Math.sin(turn) -
        0.006758 * Math.cos(2 * turn) +
        0.000907 * Math.sin(2 * turn) -
        0.002697 * Math.cos(3 * turn) +
        0.00148 * Math.sin(3 * turn);
    const place = latitude * RADIAN;
    const noon = (HORIZON - Math.sin(place) * Math.sin(sun)) / (Math.cos(place) * Math.cos(sun));
    // Past the polar circles there are days with no night, and the other way round
    return (Math.acos(Math.min(1, Math.max(-1, noon))) / Math.PI) * 24;
}

export interface Day extends Record<string, unknown> {
    /** ISO, in UTC. */
    date: string;
}

/** One row for every day of the year, with a column for each city. */
export function yearOfDaylight(year: number): Day[] {
    const rows: Day[] = [];
    for (let day = 1; ; day++) {
        const date = new Date(Date.UTC(year, 0, day));
        if (date.getUTCFullYear() !== year) return rows;
        rows.push({
            date: date.toISOString().slice(0, 10),
            ...Object.fromEntries(CITIES.map(({ key, latitude }) => [key, daylight(latitude, day)])),
        });
    }
}

/** 4.13 as hours and minutes: [4, 8]. */
export function hoursAndMinutes(hours: number): [number, number] {
    const minutes = Math.round(hours * 60);
    return [Math.floor(minutes / 60), minutes % 60];
}
