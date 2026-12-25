import { getNextRun, matchesCron, parseCron } from '@ottabase/cron';

export function clampCronPage(page: number, totalPages: number): number {
    return Math.min(Math.max(1, page), Math.max(1, totalPages));
}

export function formatCronPayload(payload: string): string {
    try {
        return JSON.stringify(JSON.parse(payload), null, 2);
    } catch {
        return payload;
    }
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const whole = (field: string) => /^\d+$/.test(field);
const at = (hour: string, minute: string) => `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;

/** A cron expression in words when it is one of the shapes people write; otherwise null, and the expression speaks for itself. */
export function describeCron(expression: string): string | null {
    const [minute, hour, day, month, weekday, extra] = expression.trim().split(/\s+/);
    if (weekday === undefined || extra !== undefined || month !== '*') return null;
    const every = minute.match(/^\*(?:\/(\d+))?$/);
    if (every && hour === '*' && day === '*' && weekday === '*') {
        return every[1] && every[1] !== '1' ? `Every ${every[1]} minutes` : 'Every minute';
    }
    if (!whole(minute)) return null;
    if (hour === '*' && day === '*' && weekday === '*') {
        return minute === '0' ? 'Every hour' : `Every hour at :${minute.padStart(2, '0')}`;
    }
    const everyHours = hour.match(/^\*\/(\d+)$/);
    if (everyHours && day === '*' && weekday === '*') {
        return `Every ${everyHours[1]} hours${minute === '0' ? '' : ` at :${minute.padStart(2, '0')}`}`;
    }
    if (!whole(hour)) return null;
    if (day === '*' && weekday === '*') return `Every day at ${at(hour, minute)}`;
    if (day === '*' && weekday === '1-5') return `Weekdays at ${at(hour, minute)}`;
    if (day === '*' && whole(weekday)) return `${DAYS[Number(weekday) % 7]}s at ${at(hour, minute)}`;
    if (whole(day) && weekday === '*') return `Day ${day} of the month at ${at(hour, minute)}`;
    return null;
}

const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

/**
 * When a schedule runs in the 24 hours after `from`, in UTC as the Worker reads it (`matchesCron` decides, for both).
 * Null for an expression that is not one.
 */
export function runsInDay(expression: string, from: number): number[] | null {
    try {
        const { minutes, hours } = parseCron(expression);
        const start = Math.floor(from / MINUTE) * MINUTE + MINUTE;
        const runs: number[] = [];
        for (let at = start; at <= from + DAY; at += MINUTE) {
            const date = new Date(at);
            if (!hours.includes(date.getUTCHours()) || !minutes.includes(date.getUTCMinutes())) continue;
            if (matchesCron(expression, date)) runs.push(at);
        }
        return runs;
    } catch {
        return null;
    }
}

/** More often than every half hour, and a task is part of the line instead of a stroke on it. */
export const runsAllDay = (runs: number[]) => runs.length > 48;

export interface Timed {
    isActive: boolean;
    schedule: string;
    nextRunAt: string | number | null;
}

/** The next time a task runs. One whose time has passed waits for the next minute; a paused one has none. */
export function nextRunOf(task: Timed, now: number): number | null {
    if (!task.isActive) return null;
    const stored = task.nextRunAt === null ? NaN : new Date(task.nextRunAt).getTime();
    if (!Number.isNaN(stored)) return Math.max(stored, now);
    try {
        return getNextRun(task.schedule, new Date(now)).getTime();
    } catch {
        return null;
    }
}

/** How long a task may wait past its time before it counts: the Worker looks every minute, and a run can take a few. */
const GRACE = 10 * MINUTE;

/** Active, and well past the time it should have run. */
export function isOverdue(task: Timed, now: number): boolean {
    if (!task.isActive || task.nextRunAt === null) return false;
    return new Date(task.nextRunAt).getTime() < now - GRACE;
}

/** What runs next first, and before it what should have run already; paused tasks last. Then by name. */
export function byNextRun<T extends Timed & { name: string }>(tasks: T[], now: number): T[] {
    const minute = (task: T) => {
        const at = isOverdue(task, now) ? new Date(task.nextRunAt!).getTime() : nextRunOf(task, now);
        return at === null ? Infinity : Math.floor(at / MINUTE);
    };
    return [...tasks].sort((a, b) => {
        const [x, y] = [minute(a), minute(b)];
        return x === y ? a.name.localeCompare(b.name) : x - y;
    });
}

/** "14:05", in UTC: schedules are written in it. */
export const utcTime = (at: number) => new Date(at).toISOString().slice(11, 16);

/**
 * The full hours to write under a day that starts at `from`: every third, and of those only every sixth where it is
 * narrow (`minor`). None so near the start that it would lie on "Now".
 */
export function hoursOf(from: number): { at: number; label: string; minor?: boolean }[] {
    const hour = 60 * MINUTE;
    const hours = [{ at: from, label: 'Now' }] as { at: number; label: string; minor?: boolean }[];
    for (let at = Math.ceil((from + 1.5 * hour) / (3 * hour)) * 3 * hour; at <= from + DAY - hour / 2; at += 3 * hour) {
        const minor = (at / hour) % 6 !== 0 || at < from + 3.5 * hour;
        hours.push({ at, label: utcTime(at), ...(minor && { minor }) });
    }
    return hours;
}
