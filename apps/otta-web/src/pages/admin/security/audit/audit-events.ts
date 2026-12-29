/** What the audit log can be asked for, in the words its rows use. */
import { auditSentence } from '@/lib/auditSentence';

/** A question GET /api/audit/logs can answer: an action, a kind of record, or both. */
export interface AuditEvent {
    action?: string;
    entityType?: string;
}

interface EventGroup {
    title: string;
    events: (AuditEvent & { label: string })[];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** One event as the log says it: "Invited a member". An action or a record alone falls back to its plain name. */
export function eventLabel({ action, entityType }: AuditEvent): string {
    if (action && entityType) {
        return capital(auditSentence({ action, resource_type: entityType, status: 'success' }));
    }
    if (action) return capital(action.replace(/[._-]/g, ' '));
    return `Anything about ${(entityType ?? '').replace(/[._-]/g, ' ')}`;
}

/** One kind of record and what happens to it; `all` names the option that takes every one of them. */
function kind(entityType: string, all: string | null, actions: string[]) {
    const events = actions.map((action) => ({ action, entityType, label: eventLabel({ action, entityType }) }));
    return all ? [{ entityType, label: all }, ...events] : events;
}

/**
 * The requests the Worker records (`AUDITED` in worker/lib/audit-trail.ts), and the rows the auth hooks, the brand
 * kits, the files and row-level security write themselves. A test holds this list to that table.
 */
export const EVENT_GROUPS: EventGroup[] = [
    {
        title: 'Accounts',
        events: [
            ...kind('auth', 'Anything about signing in', [
                'login',
                'logout',
                'signup',
                'password_change',
                'password_reset',
            ]),
            ...kind('session', null, ['revoke']),
            ...kind('two_factor', null, ['reset']),
        ],
    },
    {
        title: 'People and roles',
        events: [
            ...kind('organization_member', 'Any change to members', ['invite', 'update', 'remove']),
            ...kind('organization', 'Any change to organizations', ['create', 'update', 'delete']),
            ...kind('role', 'Any change to roles', ['create', 'update', 'delete']),
            ...kind('platform_owner', null, ['assign_role']),
        ],
    },
    {
        title: 'Keys and connections',
        events: [
            ...kind('api_key', 'Any change to API keys', ['create', 'revoke']),
            ...kind('webhook', 'Any change to webhooks', ['create', 'update', 'delete']),
            ...kind('alert_channel', 'Any change to alert channels', ['create', 'update', 'delete']),
        ],
    },
    {
        title: 'Plans and licenses',
        events: [
            ...kind('plan_override', null, ['create', 'delete']),
            ...kind('credits', null, ['create', 'reset']),
            ...kind('licence', null, ['create', 'delete']),
        ],
    },
    {
        title: 'Running the app',
        events: [
            ...kind('backup', 'Anything about backups', ['create', 'restore', 'delete']),
            ...kind('scheduled_task', 'Any change to scheduled tasks', ['create', 'update', 'run', 'delete']),
            ...kind('failed_job', null, ['delete']),
            ...kind('database', null, ['migrate', 'delete']),
        ],
    },
    {
        title: 'Brand, files and security',
        events: [
            { entityType: 'brand', label: 'Any change to the brand' },
            { entityType: 'media', label: 'A file taken down or put back' },
            { action: 'security_violation', label: 'Refused by row-level security' },
        ],
    },
];

const KNOWN = EVENT_GROUPS.flatMap((group) => group.events);
export const eventKey = ({ action = '', entityType = '' }: AuditEvent) => `${action}|${entityType}`;

export function eventFromKey(key: string): AuditEvent {
    const [action, entityType] = key.split('|');
    return { ...(action && { action }), ...(entityType && { entityType }) };
}

/** The label a filter wears, on its chip and in the closed list. */
export const labelOf = (event: AuditEvent) =>
    KNOWN.find((known) => eventKey(known) === eventKey(event))?.label ?? eventLabel(event);

/** Events that are not in the list above: written by CrudHub, a package or the app itself, and seen in loaded rows. */
export function otherEvents(rows: { action: string; resource_type: string }[], current: AuditEvent): AuditEvent[] {
    const known = new Set(KNOWN.map(eventKey));
    const covered = (event: AuditEvent) =>
        known.has(eventKey(event)) ||
        known.has(eventKey({ action: event.action })) ||
        (known.has(eventKey({ entityType: event.entityType })) && ['brand', 'media'].includes(event.entityType ?? ''));
    const seen = rows
        .map((row): AuditEvent => ({ action: row.action, entityType: row.resource_type }))
        .filter((event) => !covered(event));
    // A filter that came by link stays in the list even when no row on this page has it
    const chosen = (current.action || current.entityType) && !known.has(eventKey(current)) ? [current] : [];
    return [...new Map([...chosen, ...seen].map((event) => [eventKey(event), event])).values()].sort((a, b) =>
        eventLabel(a).localeCompare(eventLabel(b)),
    );
}
