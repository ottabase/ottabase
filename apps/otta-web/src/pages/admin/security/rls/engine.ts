/**
 * The app's own row-level security, run in the page: `globalRLS` is the engine the Worker filters with, and `initRLS`
 * registers the same policies it registers. Only the people and the rows are made up.
 */
import { globalRLS, initRLS, getRLSModels, Role, type SecurityContext } from '@ottabase/ottaorm';

initRLS();

const permissionsOf = (role: string) =>
    Role.DEFAULT_ROLE_DEFINITIONS.find((definition) => definition.name === role)?.permissions ?? [];

export interface Asker {
    id: string;
    name: string;
    what: string;
    context: SecurityContext;
}

const inOrganization = (userId: string, organizationId: string, role: string): SecurityContext => ({
    userId,
    organizationId,
    memberOrganizationIds: [organizationId],
    permissions: permissionsOf(role),
    appId: 'otta-web',
});

export const ASKERS: Asker[] = [
    { id: 'kofi', name: 'Kofi', what: 'Author at Fernhill', context: inOrganization('kofi', 'fernhill', 'author') },
    { id: 'mara', name: 'Mara', what: 'Admin at Fernhill', context: inOrganization('mara', 'fernhill', 'admin') },
    {
        id: 'linnea',
        name: 'Linnea',
        what: 'Member at Tidewater',
        context: inOrganization('linnea', 'tidewater', 'member'),
    },
    {
        id: 'you',
        name: 'Platform owner',
        what: 'Acting in Fernhill',
        context: { ...inOrganization('you', 'fernhill', 'platform_owner'), platformAdmin: true },
    },
    { id: 'visitor', name: 'A visitor', what: 'Not signed in', context: { appId: 'otta-web' } },
];

type Row = { id: string; [column: string]: string | null };

export interface SampleTable {
    model: string;
    label: string;
    /** The columns to show after the first, which is the row's name. */
    columns: { key: string; label: string }[];
    rows: Row[];
    /** What someone would try to write into a place that is not theirs. */
    forge: (context: SecurityContext) => { say: string; data: Record<string, unknown> };
}

const elsewhere = (context: SecurityContext) => (context.organizationId === 'tidewater' ? 'fernhill' : 'tidewater');
const other = (context: SecurityContext) => (context.userId === 'mara' ? 'linnea' : 'mara');

export const TABLES: SampleTable[] = [
    {
        model: 'posts',
        label: 'Posts',
        columns: [
            { key: 'organizationId', label: 'organization_id' },
            { key: 'userId', label: 'user_id' },
        ],
        rows: [
            { id: '1', name: 'The spring price list', organizationId: 'fernhill', userId: 'mara', appId: 'otta-web' },
            { id: '2', name: 'How we fold a map', organizationId: 'fernhill', userId: 'kofi', appId: 'otta-web' },
            { id: '3', name: 'Ink that lasts', organizationId: 'fernhill', userId: 'kofi', appId: 'otta-web' },
            {
                id: '4',
                name: 'Tide tables, explained',
                organizationId: 'tidewater',
                userId: 'linnea',
                appId: 'otta-web',
            },
            { id: '5', name: 'Opening hours in May', organizationId: 'tidewater', userId: 'odile', appId: 'otta-web' },
        ],
        forge: (context) => ({
            say: `a post into ${elsewhere(context) === 'tidewater' ? 'Tidewater' : 'Fernhill'}`,
            data: { title: 'Hello', organizationId: elsewhere(context) },
        }),
    },
    {
        model: 'todos',
        label: 'To-dos',
        columns: [{ key: 'userId', label: 'user_id' }],
        rows: [
            { id: '1', name: 'Order more ink', userId: 'kofi' },
            { id: '2', name: 'Sign off the spring list', userId: 'mara' },
            { id: '3', name: 'Ring the harbour office', userId: 'linnea' },
            { id: '4', name: 'Renew the domain', userId: 'you' },
        ],
        forge: (context) => ({
            say: `a to-do for ${other(context) === 'mara' ? 'Mara' : 'Linnea'}`,
            data: { title: 'Hello', userId: other(context) },
        }),
    },
    {
        model: 'organizations',
        label: 'Organizations',
        columns: [{ key: 'id', label: 'id' }],
        rows: [
            { id: 'fernhill', name: 'Fernhill Print Room' },
            { id: 'tidewater', name: 'Tidewater Bakery' },
            { id: 'halden', name: 'Halden & Rook Studio' },
        ],
        forge: (context) => ({
            say: `an organization owned by ${other(context) === 'mara' ? 'Mara' : 'Linnea'}`,
            data: { name: 'Hello', ownerId: other(context) },
        }),
    },
    {
        model: 'roles',
        label: 'Roles',
        columns: [{ key: 'permissions', label: 'permissions' }],
        rows: [
            { id: '1', name: 'member', permissions: '*:read' },
            { id: '2', name: 'moderator', permissions: '*:read, comments:moderate' },
        ],
        forge: () => ({ say: 'a role that allows everything', data: { name: 'me', permissions: '["*:*"]' } }),
    },
];

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type Answer = { filter: Record<string, unknown>; visible: Set<string> } | { refused: string };

/** The rows this person gets back, or why they get none: the engine's filter, applied to the sample rows. */
export function ask(table: SampleTable, context: SecurityContext): Answer {
    let filter: Record<string, unknown>;
    try {
        filter = globalRLS.getReadFilter(table.model, context);
    } catch (error) {
        return { refused: messageOf(error) };
    }
    const matches = (row: Row) =>
        Object.entries(filter).every(([column, wanted]) =>
            Array.isArray(wanted) ? wanted.includes(row[column]) : (row[column] ?? null) === (wanted ?? null),
        );
    return { filter, visible: new Set(table.rows.filter(matches).map((row) => row.id)) };
}

/** What the engine says to a write that reaches into someone else's place: its refusal, or null when it lets it pass. */
export function tryWrite(table: SampleTable, context: SecurityContext): string | null {
    try {
        globalRLS.validateWrite(table.model, context, { ...table.forge(context).data }, 'create');
        return null;
    } catch (error) {
        return messageOf(error);
    }
}

const column = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** `organization_id = 'fernhill' and user_id = 'kofi'`: a filter as the SQL it becomes. */
export function whereClause(filter: Record<string, unknown>): string {
    return Object.entries(filter)
        .map(([name, value]) =>
            Array.isArray(value)
                ? `${column(name)} in (${value.map((entry) => `'${entry}'`).join(', ')})`
                : value === null || value === undefined
                  ? `${column(name)} is null`
                  : `${column(name)} = '${value}'`,
        )
        .join(' and ');
}

export interface PolicySummary {
    model: string;
    /** Who gets rows, in words. */
    who: string;
    /** The columns a read is filtered by, for an ordinary signed-in member. */
    columns: string[];
    needs: string[];
    readOnly: boolean;
}

/** Every registered policy, described by asking the engine what it does for a plain member of one organization. */
export function policySummaries(): PolicySummary[] {
    const probe: SecurityContext = {
        userId: 'someone',
        organizationId: 'somewhere',
        memberOrganizationIds: ['somewhere'],
        appId: 'app',
    };
    return getRLSModels()
        .map((model): PolicySummary => {
            const policy = globalRLS.getPolicy(model)!.policy;
            const needs = policy.requiredPermissions ?? [];
            let columns: string[] = [];
            let denied = false;
            try {
                const filter = globalRLS.getReadFilter(model, { ...probe, permissions: needs, platformAdmin: false });
                columns = Object.keys(filter).map(column);
            } catch {
                denied = true;
            }
            const who = policy.requirePlatformAdmin
                ? 'Platform admins only'
                : denied
                  ? 'Nobody, through the API'
                  : columns.includes('user_id') || model === 'users' || columns.includes('created_by')
                    ? 'The person it belongs to'
                    : columns.includes('organization_id') || model === 'organizations'
                      ? 'Members of its organization'
                      : columns.includes('app_id')
                        ? 'Everyone in this app'
                        : 'Everyone';
            return { model, who, columns, needs, readOnly: Boolean(policy.readOnly) };
        })
        .sort((a, b) => a.model.localeCompare(b.model));
}
