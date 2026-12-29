import { CLIENT_PACKAGES } from '@/ottabase/config/packages';
import type { AuditLogRecord } from '@/types/rbac';
import { packageAuditWords, type AuditWords } from '@ottabase/kernel/client';

/** Actions that are a whole sentence once a person's name is in front of them. */
const WHOLE: Record<string, AuditWords> = {
    // What each installed package says about its own actions
    ...packageAuditWords(CLIENT_PACKAGES),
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
    two_factor: "a person's two-factor sign-in",
    role: 'a role',
    vault: 'the vault',
    files: 'files',
    brand_kit: 'a brand kit',
    brand_kit_logo: "a brand kit's logo",
};

const spaced = (name: string) => name.replace(/[._-]/g, ' ');
const thingOf = (type: string) => THINGS[type] ?? spaced(type);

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
    // A table is stored as `table:posts`
    if (whole) return whole[worked ? 0 : 1].replace('{thing}', () => thingOf(resource_type.replace(/^table:/, '')));
    // An assistant or a script, through the agent tools, with this person's grant
    if (action.startsWith('agent:')) {
        return `${worked ? 'used' : 'was refused'} the agent tool ${spaced(action.slice('agent:'.length))}`;
    }

    // "brand.kit.update" names its own thing; a bare verb needs the resource to make sense
    const parts = action.split('.');
    const verb = parts.at(-1) ?? action;
    const thing = parts.length > 1 ? parts.slice(0, -1).join('_') : resource_type;
    const [done, plain] = VERBS[verb] ?? [spaced(verb), spaced(verb)];
    return `${worked ? done : `could not ${plain}`} ${thingOf(thing)}`;
}

/**
 * Who did it, as far as the entry itself knows: an address, or the account it was, gone since. An entry without either
 * is somebody at the door (a refused sign-in, a visitor row-level security sent away), or the app acting on its own.
 */
export function auditWho({
    action,
    user_id,
    user_email,
}: Pick<AuditLogRecord, 'action' | 'user_id' | 'user_email'>): string {
    if (user_email) return user_email;
    if (user_id) return `Account ${user_id.slice(0, 8)}`;
    if (action === 'security_violation') return 'A visitor';
    return ['login', 'signup', 'password_reset'].includes(action) ? 'Someone' : 'The app';
}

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
