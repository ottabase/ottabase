/** Reading audit rows: their JSON columns, what a row says at a glance, and the day it belongs to. */
import type { AuditLogRecord } from '@/types/rbac';
import { auditRuns, auditSentence, type AuditRun } from '@/lib/auditSentence';
import { formatDateForUser, formatInUserTimezone, parseInTimezone } from '@ottabase/utils/timezone';

/** A JSON column as an object, or null for anything else. */
export function parseObject(raw: string | null | undefined): Record<string, unknown> | null {
    if (!raw) return null;
    try {
        const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

/**
 * `{ field: { from?, to? } }`, the shape `logUpdate` and the role helpers write, as before/after records for a
 * DiffView. Null for any other shape (`{ created: {...} }`, `{ request: {...} }`), which shows as JSON instead.
 */
export function changesAsBeforeAfter(
    changes: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } | null {
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const entries = Object.entries(changes);
    if (entries.length === 0) return null;
    for (const [key, value] of entries) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        const parts = Object.keys(value);
        if (parts.length === 0 || parts.some((part) => part !== 'from' && part !== 'to')) return null;
        const change = value as { from?: unknown; to?: unknown };
        if ('from' in change) before[key] = change.from;
        if ('to' in change) after[key] = change.to;
    }
    return { before, after };
}

const isShort = (value: unknown, most = 24) =>
    value === undefined ||
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    (typeof value === 'string' && value.length <= most);
const shown = (value: unknown) => (value === undefined || value === null || value === '' ? 'nothing' : String(value));

/** What happened beyond the sentence: the error, else the fields that changed, else what the row says about itself. */
export function entryDetail(
    entry: Pick<AuditLogRecord, 'error_message' | 'changes' | 'metadata'> &
        Partial<Pick<AuditLogRecord, 'status' | 'user_email'>>,
): string {
    if (entry.error_message) return entry.error_message;
    const metadata = parseObject(entry.metadata) ?? {};
    // A refused request keeps the status it was answered with
    if (entry.status && entry.status !== 'success' && typeof metadata.status === 'number') {
        if (metadata.status === 403) return 'Not allowed to';
        if (metadata.status >= 500) return `The server failed with ${metadata.status}`;
    }
    const recorded = parseObject(entry.changes);
    // A refused sign-in keeps the address it was tried with, and the row starts with that address
    const changes =
        recorded &&
        Object.fromEntries(
            Object.entries(recorded).filter(
                ([, change]) => !entry.user_email || (change as { to?: unknown } | null)?.to !== entry.user_email,
            ),
        );
    const diff = changes && changesAsBeforeAfter(changes);
    if (diff) {
        const fields = [...new Set([...Object.keys(diff.before), ...Object.keys(diff.after)])];
        const [only] = fields;
        // Fields kept as they were sent, with no "before": their values say more than their names
        const sent = fields.map((field) => diff.after[field]);
        if (Object.keys(diff.before).length === 0 && fields.length > 1 && sent.every((value) => isShort(value, 48))) {
            return sent.map(shown).join(', ');
        }
        if (fields.length === 1 && isShort(diff.before[only]) && isShort(diff.after[only])) {
            return only in diff.before
                ? `${only}: ${shown(diff.before[only])} to ${shown(diff.after[only])}`
                : `${only}: ${shown(diff.after[only])}`;
        }
        return fields.join(', ');
    }
    for (const key of ['reason', 'error', 'violationType', 'logoType', 'purpose', 'model']) {
        const value = metadata[key];
        if (typeof value === 'string' && value) return value;
    }
    // Names only: what the values were is left out of the row on purpose. A refused request changed none of them
    if (entry.status && entry.status !== 'success') return '';
    if (Array.isArray(metadata.fields)) {
        // The token every sign-out form carries is not something anyone sent
        return metadata.fields.filter((field) => typeof field === 'string' && field !== 'csrfToken').join(', ');
    }
    return '';
}

/** "Today", "Yesterday", else the date, in the person's own timezone. */
export function dayLabel(at: number, now = Date.now()): string {
    const day = formatDateForUser(at, 'date');
    if (day === formatDateForUser(now, 'date')) return 'Today';
    if (day === formatDateForUser(now - 86_400_000, 'date')) return 'Yesterday';
    return day;
}

export interface AuditDay {
    day: string;
    /** Midnight to midnight, in the person's own timezone: 23 or 25 hours apart when the clocks change. */
    from: number;
    to: number;
    /** The day's quarters, to write under a line of it. */
    hours: { at: number; label: string }[];
    entries: AuditLogRecord[];
    /** The same entries, neighbours that read the same folded into one. */
    runs: AuditRun<AuditLogRecord>[];
}

/** The day a moment falls on, as a stretch of time. */
function dayAround(at: number): Pick<AuditDay, 'from' | 'to' | 'hours'> {
    const dateOf = (moment: number) => formatInUserTimezone(moment, 'yyyy-MM-dd');
    const clock = (date: string | null, time: string) => parseInTimezone(`${date}T${time}`)?.getTime() ?? at;
    const date = dateOf(at);
    const from = clock(date, '00:00:00');
    // A day and a half after midnight is tomorrow, however long today is
    const to = clock(dateOf(from + 36 * 3_600_000), '00:00:00');
    const hours = ['06', '12', '18'].map((hour) => clock(date, `${hour}:00:00`));
    return {
        from,
        to,
        hours: [from, ...hours, to].map((moment) => ({ at: moment, label: formatDateForUser(moment, 'time') })),
    };
}

/** Rows in their order, gathered under the day they happened on. */
export function byDay(entries: AuditLogRecord[], now = Date.now()): AuditDay[] {
    const days: Omit<AuditDay, 'runs'>[] = [];
    for (const entry of entries) {
        const day = dayLabel(entry.created_at, now);
        if (days.at(-1)?.day === day) days.at(-1)!.entries.push(entry);
        else days.push({ day, ...dayAround(entry.created_at), entries: [entry] });
    }
    return days.map((day) => ({
        ...day,
        runs: auditRuns(day.entries, (entry) => `${auditSentence(entry)} ${entryDetail(entry)}`),
    }));
}
