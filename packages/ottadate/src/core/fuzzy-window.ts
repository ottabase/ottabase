/**
 * @ottabase/ottadate — a fuzzy date's window, in words and as a place on a line.
 *
 * The label says what was remembered ("Summer 1998"); this says what that covers ("Jun 1 to Aug 31, 1998").
 */

import { createFuzzyDateTime, resolutionIndex } from './fuzzy';
import type { FuzzyDateTime } from './types';

const DAY = 86_400;

/**
 * The window in words: a weekday and how far away it is for one day, the two ends for anything wider. Empty when the
 * label already says everything (a time of day).
 */
export function describeFuzzyWindow(value: FuzzyDateTime, locale: string = 'en-US', now: Date = new Date()): string {
    const at = (seconds: number, options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(new Date(seconds * 1000));
    const { earliest, latest } = value;
    const sameDay = Math.floor(earliest / DAY) === Math.floor(latest / DAY);

    if (value.resolution === 'day' && !value.part && !value.approximate) {
        const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 1000;
        const away = Math.round((earliest - today) / DAY);
        const weekday = at(earliest, { weekday: 'long' });
        if (Math.abs(away) > 60) return weekday;
        return `${weekday}, ${new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(away, 'day')}`;
    }
    if (sameDay) {
        if (latest - earliest < 60) return '';
        const time = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
        return `${at(earliest, time)} to ${at(latest, time)}`;
    }
    const year = at(earliest, { year: 'numeric' }) === at(latest, { year: 'numeric' });
    const short = { month: 'short', day: 'numeric' } as const;
    return `${at(earliest, year ? short : { ...short, year: 'numeric' })} to ${at(latest, { ...short, year: 'numeric' })}`;
}

export interface FuzzyPlace {
    /** The year, or the decade, the line stands for. */
    unit: 'year' | 'decade';
    /** Its first year. */
    start: number;
    /** What was remembered, as shares of the line from 0 to 1. */
    from: number;
    to: number;
    /** The same with the soft edges of "roughly"; equal to from/to when the value is not approximate. */
    softFrom: number;
    softTo: number;
}

/** Where a fuzzy date sits on its year, or on its decade while no year is named. */
export function placeFuzzyDate(value: FuzzyDateTime, options: { hemisphere?: 'north' | 'south' } = {}): FuzzyPlace {
    const anchor = new Date(value.timestamp * 1000);
    const y = anchor.getUTCFullYear();
    const unit = resolutionIndex(value.resolution) < resolutionIndex('year') ? 'decade' : 'year';
    const start = unit === 'decade' ? y - (y % 10) : y;
    const open = Date.UTC(start, 0, 1) / 1000;
    const close = Date.UTC(start + (unit === 'decade' ? 10 : 1), 0, 1) / 1000;
    const share = (seconds: number) => Math.max(0, Math.min(1, (seconds - open) / (close - open)));
    const core = value.approximate
        ? createFuzzyDateTime(anchor, value.resolution, { part: value.part ?? null, hemisphere: options.hemisphere })
        : value;
    return {
        unit,
        start,
        from: share(core.earliest),
        to: share(core.latest + 1),
        softFrom: share(value.earliest),
        softTo: share(value.latest + 1),
    };
}
