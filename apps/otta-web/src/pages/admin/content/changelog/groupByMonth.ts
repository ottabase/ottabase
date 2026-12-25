export interface Month<T> {
    key: string;
    /** "December" */
    label: string;
    /** "2026", on the first month of each year only: repeated, it is noise. */
    year: string;
    items: T[];
}

/** Dated things in stretches of a month, newest first, on the reader's own calendar. */
export function groupByMonth<T>(items: T[], dateOf: (item: T) => string | number): Month<T>[] {
    const dated = items
        .map((item) => ({ item, date: new Date(dateOf(item)) }))
        .sort((a, b) => b.date.getTime() - a.date.getTime());
    const months: Month<T>[] = [];
    let lastYear = -1;
    for (const { item, date } of dated) {
        const key = `${date.getFullYear()}-${date.getMonth()}`;
        const open = months.at(-1);
        if (open?.key === key) {
            open.items.push(item);
            continue;
        }
        months.push({
            key,
            label: date.toLocaleDateString(undefined, { month: 'long' }),
            year: date.getFullYear() === lastYear ? '' : String(date.getFullYear()),
            items: [item],
        });
        lastYear = date.getFullYear();
    }
    return months;
}
