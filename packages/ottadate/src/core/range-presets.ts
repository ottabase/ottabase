/**
 * @ottabase/ottadate — Default range presets
 *
 * Built-in quick-select presets for the DateRangePicker sidebar.
 * All ranges compute relative to "now" each time they are called.
 */

import { endOfDay, startOfDay, subDays, subMonths, subYears } from 'date-fns';
import type { DateRangePreset } from './types';

/**
 * Returns a default set of range presets matching common analytics/reporting UIs.
 *
 * Presets: Today, Last 3 days, Last 7 days, Last 30 days,
 *          Last 3 months, Last 6 months, Last 12 months
 */
export function getDefaultRangePresets(): DateRangePreset[] {
    return [
        {
            label: 'Today',
            range: () => {
                const now = new Date();
                return { start: startOfDay(now), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 3 days',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subDays(now, 2)), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 7 days',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subDays(now, 6)), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 30 days',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subDays(now, 29)), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 3 months',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subMonths(now, 3)), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 6 months',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subMonths(now, 6)), end: endOfDay(now) };
            },
        },
        {
            label: 'Last 12 months',
            range: () => {
                const now = new Date();
                return { start: startOfDay(subYears(now, 1)), end: endOfDay(now) };
            },
        },
    ];
}
