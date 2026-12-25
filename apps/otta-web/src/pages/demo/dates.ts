import { getUserLocale } from '@ottabase/utils/timezone';

/** The moment a schedule runs, the same on every demo: "Fri, Dec 25, 9:00 AM", in the reader's own way of writing dates. */
export const runTime = (date: Date): string =>
    new Intl.DateTimeFormat(getUserLocale(), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'UTC',
    }).format(date);
