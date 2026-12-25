import type { AuditLogRecord } from '@/types/rbac';

/** Actions that are a whole sentence once a person's name is in front of them. */
const WHOLE: Record<string, [done: string, refused: string]> = {
    login: ['signed in', 'could not sign in'],
    logout: ['signed out', 'could not sign out'],
    signup: ['signed up', 'could not sign up'],
    password_change: ['changed their password', 'could not change their password'],
    password_reset: ['reset their password', 'could not reset their password'],
};

const VERBS: Record<string, [done: string, plain: string]> = {
    create: ['created', 'create'],
    update: ['changed', 'change'],
    delete: ['deleted', 'delete'],
    remove: ['removed', 'remove'],
    invite: ['invited', 'invite'],
    revoke: ['revoked', 'revoke'],
    restore: ['restored', 'restore'],
    backup: ['backed up', 'back up'],
    publish: ['published', 'publish'],
    run: ['ran', 'run'],
    reset: ['reset', 'reset'],
    migrate: ['migrated', 'migrate'],
    quarantine: ['quarantined', 'quarantine'],
    upload: ['uploaded', 'upload'],
    assign_role: ['gave a role in', 'give a role in'],
    revoke_role: ['took away a role in', 'take away a role in'],
};

/** Things whose stored name is not how a person says it. */
const THINGS: Record<string, string> = {
    organization_member: 'a member',
    organization: 'an organization',
    platform_owner: 'the platform',
    api_key: 'an API key',
    webhook: 'a webhook',
    alert_channel: 'an alert channel',
    plan_override: 'a plan override',
    credits: 'credits',
    // Stored under the older spelling
    licence: 'a license',
    backup: 'a backup',
    scheduled_task: 'a scheduled task',
    failed_job: 'failed jobs',
    database: 'the database',
    session: 'a session',
    role: 'a role',
    vault: 'the vault',
    files: 'files',
    brand_kit: 'a brand kit',
    brand_kit_logo: "a brand kit's logo",
};

const spaced = (name: string) => name.replace(/[._-]/g, ' ');

/** The database page deletes a table or one row of it, never the database. Which one is in the id: `posts`, `posts/42`. */
function dropped(id: string | null | undefined, plain = false): string {
    if (!id) return plain ? 'delete from the database' : 'dropped a table or deleted a row';
    const slash = id.indexOf('/');
    if (slash === -1) return `${plain ? 'drop' : 'dropped'} the table ${id}`;
    return `${plain ? 'delete' : 'deleted'} a row from ${id.slice(0, slash)}`;
}

/** What an audit entry records, as the rest of a sentence that starts with a person: "invited a member". */
export function auditSentence({
    action,
    resource_type,
    resource_id,
    status,
}: Pick<AuditLogRecord, 'action' | 'resource_type' | 'status'> & Partial<Pick<AuditLogRecord, 'resource_id'>>): string {
    // Row-level security said no: what was asked for is the record's id, not its type
    if (action === 'security_violation') return `was refused ${resource_id ? spaced(resource_id) : 'a record'}`;
    const worked = status === 'success';
    if (action === 'delete' && resource_type === 'database') {
        return worked ? dropped(resource_id) : `could not ${dropped(resource_id, true)}`;
    }
    const whole = WHOLE[action];
    if (whole) return worked ? whole[0] : whole[1];

    // "brand.kit.update" names its own thing; a bare verb needs the resource to make sense
    const parts = action.split('.');
    const verb = parts.at(-1) ?? action;
    const thing = parts.length > 1 ? parts.slice(0, -1).join('_') : resource_type;
    const [done, plain] = VERBS[verb] ?? [spaced(verb), spaced(verb)];
    return `${worked ? done : `could not ${plain}`} ${THINGS[thing] ?? spaced(thing)}`;
}

/** Who an entry is about when it carries no person: row-level security refuses visitors, the rest the app did itself. */
export const auditNobody = ({ action }: Pick<AuditLogRecord, 'action'>) =>
    action === 'security_violation' ? 'A visitor' : 'The app';

type RunField = 'action' | 'resource_type' | 'resource_id' | 'status' | 'user_email';

export interface AuditRun<T> {
    /** The newest of them. */
    entry: T;
    times: number;
    /** All of them, newest first. */
    entries: T[];
}

/**
 * Entries that follow each other and say the same thing, as one with a count: a backup every minute is one line. `say`
 * is what is shown of an entry: two that read the same are the same to the reader.
 */
export function auditRuns<T extends Pick<AuditLogRecord, RunField>>(
    entries: T[],
    say: (entry: T) => string = auditSentence,
): AuditRun<T>[] {
    const runs: AuditRun<T>[] = [];
    const same = (a: T, b: T) => a.user_email === b.user_email && a.status === b.status && say(a) === say(b);
    for (const entry of entries) {
        const last = runs.at(-1);
        if (last && same(last.entry, entry)) {
            last.times += 1;
            last.entries.push(entry);
        } else runs.push({ entry, times: 1, entries: [entry] });
    }
    return runs;
}
