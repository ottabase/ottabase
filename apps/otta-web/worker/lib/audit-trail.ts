// ============================================================
// The audit trail: who changed what, written in one place
// ============================================================
// One table says which requests leave a row. It sits in front of the API router, so a package's
// routes are covered without the package knowing about auditing, and a new route is one line here.
// Sign-ins and sign-ups are recorded by the auth hooks (auth-utils.ts, routes/auth.ts): only they
// know a sign-in succeeded whichever way it was made. The CrudHub, brand kits, files, MCP and the
// OAuth server write their own rows and are not listed.
//
// What a row holds: the person, the organization, the action, the thing, the address and browser it
// came from, and the few fields a rule names. Never a whole body: it can carry a password, a key or a
// signed URL. A row that cannot be written is logged and dropped; it never fails the request.
// ============================================================

import { getSession } from '@ottabase/auth/backend';
import type { WorkerCtx } from './api-context';
import { recordAudit, type AuditEntry } from './audit-record';
import { getAuthOptions } from './auth-utils';

export interface AuditRule {
    /** `METHOD /path/:param`; a trailing `*` takes the rest of the path. */
    on: string;
    action: string;
    resource: string;
    /** The path parameter that names the thing. Without one, the id the answer carries is used. */
    id?: string;
    /**
     * Whose trail the row is on: a path parameter that names the organization acted on, or `platform` for things no
     * organization owns, which every platform admin then sees. Without it, the organization the person is working in.
     */
    of?: string;
    /** Body fields safe to keep, as they were sent. Everything else is kept as a field name only. */
    keep?: string[];
    /** The request has no signed-in person: record it without one. */
    anonymous?: boolean;
    /** Only a refusal is recorded here; the success is recorded elsewhere. */
    refusalsOnly?: boolean;
    /** A body field that turns the request into a question (`dryRun`). A question leaves no row, however it is answered. */
    questionIf?: string;
    /**
     * The answer says what was done, in `changes: { "columns added": ["posts.subtitle"] }`, and what was not, in `failures`.
     * The row keeps the names of what changed, and an answer that names nothing leaves no row: running it again on a database that is up to date changed nothing.
     */
    answersChanges?: boolean;
}

const MEMBERS = '/api/admin/organizations/:organizationId/members';

export const AUDITED: readonly AuditRule[] = [
    // The account
    {
        on: 'POST /api/auth/callback/credentials',
        action: 'login',
        resource: 'auth',
        keep: ['email'],
        anonymous: true,
        refusalsOnly: true,
    },
    {
        on: 'POST /api/auth/two-factor/challenge',
        action: 'login',
        resource: 'auth',
        anonymous: true,
        refusalsOnly: true,
    },
    { on: 'POST /api/auth/callback/passkey', action: 'login', resource: 'auth', anonymous: true, refusalsOnly: true },
    { on: 'POST /api/auth/signout', action: 'logout', resource: 'auth' },
    { on: 'POST /api/auth/password/change', action: 'password_change', resource: 'auth' },
    { on: 'POST /api/users/me/sessions/revoke-others', action: 'revoke', resource: 'session' },
    { on: 'DELETE /api/users/me/sessions/:id', action: 'revoke', resource: 'session', id: 'id' },
    {
        on: 'POST /api/admin/users/:userId/two-factor/reset',
        of: 'platform',
        action: 'reset',
        resource: 'two_factor',
        id: 'userId',
    },

    // Organizations, members, roles
    { on: 'POST /api/ottaorm/organizations', action: 'create', resource: 'organization', keep: ['name', 'slug'] },
    { on: 'PATCH /api/ottaorm/organizations/:id', action: 'update', resource: 'organization', id: 'id', of: 'id' },
    { on: 'PUT /api/ottaorm/organizations/:id', action: 'update', resource: 'organization', id: 'id', of: 'id' },
    { on: 'DELETE /api/ottaorm/organizations/:id', action: 'delete', resource: 'organization', id: 'id', of: 'id' },
    {
        on: `POST ${MEMBERS}/invite`,
        of: 'organizationId',
        action: 'invite',
        resource: 'organization_member',
        keep: ['email', 'role'],
    },
    {
        on: `PATCH ${MEMBERS}/:memberId`,
        of: 'organizationId',
        action: 'update',
        resource: 'organization_member',
        id: 'memberId',
        keep: ['role', 'status'],
    },
    {
        on: `DELETE ${MEMBERS}/:memberId`,
        of: 'organizationId',
        action: 'remove',
        resource: 'organization_member',
        id: 'memberId',
    },
    { on: 'POST /api/admin/roles', of: 'platform', action: 'create', resource: 'role', keep: ['name'] },
    { on: 'PATCH /api/admin/roles/:id', of: 'platform', action: 'update', resource: 'role', id: 'id', keep: ['name'] },
    { on: 'DELETE /api/admin/roles/:id', of: 'platform', action: 'delete', resource: 'role', id: 'id' },
    { on: 'POST /api/admin/platform-owner/promote', of: 'platform', action: 'assign_role', resource: 'platform_owner' },

    // Keys, webhooks, alerts, plans, licences
    { on: 'POST /api/keys', action: 'create', resource: 'api_key', keep: ['name', 'scope'] },
    { on: 'DELETE /api/keys/:id', action: 'revoke', resource: 'api_key', id: 'id' },
    { on: 'POST /api/webhooks', action: 'create', resource: 'webhook' },
    { on: 'PATCH /api/webhooks/:id', action: 'update', resource: 'webhook', id: 'id' },
    { on: 'DELETE /api/webhooks/:id', action: 'delete', resource: 'webhook', id: 'id' },
    {
        on: 'POST /api/alerts/channels',
        of: 'platform',
        action: 'create',
        resource: 'alert_channel',
        keep: ['name', 'kind'],
    },
    { on: 'PATCH /api/alerts/channels/:id', of: 'platform', action: 'update', resource: 'alert_channel', id: 'id' },
    { on: 'DELETE /api/alerts/channels/:id', of: 'platform', action: 'delete', resource: 'alert_channel', id: 'id' },
    { on: 'POST /api/flags/overrides', of: 'platform', action: 'create', resource: 'plan_override' },
    { on: 'DELETE /api/flags/overrides/:id', of: 'platform', action: 'delete', resource: 'plan_override', id: 'id' },
    { on: 'POST /api/meter/grant', of: 'platform', action: 'create', resource: 'credits' },
    { on: 'POST /api/meter/top-up', action: 'create', resource: 'credits' },
    { on: 'POST /api/meter/reset', of: 'platform', action: 'reset', resource: 'credits' },
    { on: 'POST /api/premium/packages/:key/license', of: 'platform', action: 'create', resource: 'licence', id: 'key' },
    {
        on: 'DELETE /api/premium/packages/:key/license',
        of: 'platform',
        action: 'delete',
        resource: 'licence',
        id: 'key',
    },

    // Running the app
    { on: 'POST /api/vault/backups', of: 'platform', action: 'create', resource: 'backup' },
    { on: 'DELETE /api/vault/backups/:id', of: 'platform', action: 'delete', resource: 'backup', id: 'id' },
    { on: 'POST /api/vault/backups/:id/restore', of: 'platform', action: 'restore', resource: 'backup', id: 'id' },
    {
        on: 'POST /api/admin/cron',
        of: 'platform',
        action: 'create',
        resource: 'scheduled_task',
        keep: ['name', 'schedule'],
    },
    { on: 'POST /api/admin/cron/:id/toggle', of: 'platform', action: 'update', resource: 'scheduled_task', id: 'id' },
    { on: 'POST /api/admin/cron/:id/run', of: 'platform', action: 'run', resource: 'scheduled_task', id: 'id' },
    { on: 'DELETE /api/admin/cron/:id', of: 'platform', action: 'delete', resource: 'scheduled_task', id: 'id' },
    { on: 'DELETE /api/admin/queues/dlq', of: 'platform', action: 'delete', resource: 'failed_job' },
    { on: 'DELETE /api/admin/db/tables/*', of: 'platform', action: 'delete', resource: 'database', id: '*' },
    {
        on: 'POST /api/ottaorm/init',
        of: 'platform',
        action: 'migrate',
        resource: 'database',
        anonymous: true,
        questionIf: 'dryRun',
        answersChanges: true,
    },
    {
        on: 'GET /api/ottaorm/init',
        of: 'platform',
        action: 'migrate',
        resource: 'database',
        anonymous: true,
        answersChanges: true,
    },
];

/** A path parameter as the router hands it to the handler, so the row names the thing that was acted on. */
function decoded(part: string): string {
    try {
        return decodeURIComponent(part);
    } catch {
        return part; // the router refuses it with 400
    }
}

/** The rule for a request, with the path parameters it read. Null for the many requests that change nothing. */
export function auditRuleFor(method: string, path: string): { rule: AuditRule; params: Record<string, string> } | null {
    const parts = path.replace(/\/+$/, '').split('/');
    for (const rule of AUDITED) {
        const [verb, pattern] = rule.on.split(' ');
        if (verb !== method) continue;
        const wanted = pattern.split('/');
        const open = wanted.at(-1) === '*';
        if (open ? parts.length < wanted.length : parts.length !== wanted.length) continue;
        const params: Record<string, string> = {};
        const fits = wanted.every((segment, index) => {
            if (segment === '*') params['*'] = decoded(parts.slice(index).join('/'));
            else if (segment.startsWith(':')) params[segment.slice(1)] = decoded(parts[index]);
            else return segment === parts[index];
            return true;
        });
        if (fits) return { rule, params };
    }
    return null;
}

const MAX_KEPT = 200;

/** The named fields of a JSON body, short and plain, and the names of the rest. */
export function keptFields(
    body: unknown,
    keep: readonly string[] = [],
): { kept: Record<string, string>; fields: string[] } {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { kept: {}, fields: [] };
    const kept: Record<string, string> = {};
    for (const key of keep) {
        const value = (body as Record<string, unknown>)[key];
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            kept[key] = String(value).slice(0, MAX_KEPT);
        }
    }
    // Someone types a password into the email field sooner or later: keep it only when it is an address
    if (kept.email && !/^[^\s@]+@[^\s@]+$/.test(kept.email)) delete kept.email;
    return {
        kept,
        fields: Object.keys(body)
            .slice(0, 40)
            .map((name) => name.slice(0, 60)),
    };
}

/** What an answer means for the trail. Null: nothing happened worth a row (a typo in a form, a signed-out caller). */
export function auditOutcome(status: number, rule: AuditRule, signedIn: boolean): AuditEntry['status'] | null {
    // Signing out without a session changes nothing
    if (status < 400) return rule.refusalsOnly || !(signedIn || rule.anonymous) ? null : 'success';
    if (status >= 500) return 'error';
    if (status === 403) return signedIn || rule.anonymous ? 'failure' : null;
    if (status === 401) return rule.refusalsOnly ? 'failure' : null;
    return null;
}

interface SignedIn {
    id?: string;
    email?: string | null;
    organizationId?: string | null;
}

/** Null when nobody is signed in, or when the session cannot be read: the handler decides what that means. */
async function signedInUser(c: WorkerCtx): Promise<SignedIn | null> {
    try {
        const session = await getSession(c.req, c.env as never, getAuthOptions(c.env));
        return (session?.user as SignedIn | undefined) ?? null;
    } catch {
        return null;
    }
}

/** A body with more than this is not read for its field names: no audited form comes near it. */
const MAX_BODY_BYTES = 64 * 1024;

/** A copy of the body, so the handler still reads its own. */
async function jsonBody(request: Request): Promise<unknown> {
    if (!request.headers.get('content-type')?.includes('json') || !request.body) return null;
    try {
        const reader = request.clone().body!.getReader();
        const decoder = new TextDecoder();
        let text = '';
        for (let size = 0; ; ) {
            const { done, value } = await reader.read();
            if (done) return JSON.parse(text + decoder.decode());
            size += value.byteLength;
            if (size > MAX_BODY_BYTES) {
                void reader.cancel();
                return null;
            }
            text += decoder.decode(value, { stream: true });
        }
    } catch {
        return null;
    }
}

const toChanges = (kept: Record<string, string>) =>
    Object.fromEntries(Object.entries(kept).map(([field, to]) => [field, { to }]));

function trailOf(rule: AuditRule, params: Record<string, string>, user: SignedIn | null): string | undefined {
    if (rule.of === 'platform') return undefined;
    return (rule.of ? params[rule.of] : user?.organizationId) ?? undefined;
}

/** Router middleware: records the audited requests once they are answered, after the response has gone out. */
export async function auditTrail(c: WorkerCtx, next: () => Promise<Response | null>): Promise<Response | null> {
    const hit = auditRuleFor(c.method, c.path);
    if (!hit) return next();
    const { rule, params } = hit;

    // Before the handler: signing out, or giving up a role, changes who the session says this is
    const [user, body] = await Promise.all([signedInUser(c), jsonBody(c.req)]);

    const response = await next();
    if (!response) return response;
    if (rule.questionIf && (body as Record<string, unknown> | null)?.[rule.questionIf] === true) return response;
    let status = auditOutcome(response.status, rule, Boolean(user?.id));
    if (!status) return response;

    const done = rule.answersChanges && status === 'success' ? await answeredChanges(response) : null;
    if (done) {
        if (Object.keys(done.changes).length === 0) return response;
        if (!done.whole) status = 'error';
    }
    const answer = rule.id || done || status !== 'success' ? null : await answeredId(response);
    const { kept, fields } = keptFields(body, rule.keep);
    const changes = done ? done.changes : kept;
    c.ctx.waitUntil(
        recordAudit(c.env, c.req, {
            userId: user?.id,
            userEmail: user?.email ?? (rule.anonymous ? kept.email : undefined),
            organizationId: trailOf(rule, params, user),
            action: rule.action,
            resourceType: rule.resource,
            resourceId: (rule.id ? params[rule.id] : answer)?.slice(0, MAX_KEPT) ?? undefined,
            changes: Object.keys(changes).length > 0 ? toChanges(changes) : undefined,
            metadata: {
                method: c.method,
                path: c.path.slice(0, MAX_KEPT),
                status: response.status,
                ...(fields.length > 0 && { fields }),
            },
            status,
        }),
    );
    return response;
}

/** What an answer says it changed, each kind as one short line, and whether all of it worked. */
async function answeredChanges(response: Response): Promise<{ changes: Record<string, string>; whole: boolean }> {
    const answer = (await response
        .clone()
        .json()
        .catch(() => null)) as { changes?: Record<string, unknown>; failures?: unknown[] } | null;
    const changes = Object.entries(answer?.changes ?? {}).flatMap(([kind, names]) =>
        Array.isArray(names) && names.length > 0 ? [[kind, shortList(names.map(String))]] : [],
    );
    return { changes: Object.fromEntries(changes), whole: !answer?.failures?.length };
}

/** The names that fit in a row, and how many more there were. */
function shortList(names: string[]): string {
    const line = names.join(', ');
    if (line.length <= MAX_KEPT) return line;
    const fit: string[] = [];
    for (const name of names) {
        if ([...fit, name].join(', ').length > MAX_KEPT - 20) break;
        fit.push(name);
    }
    return `${fit.join(', ')} and ${names.length - fit.length} more`;
}

/** The new thing's id, from the usual shapes: `{ data: { id } }`, `{ data: { record: { id } } }` or `{ id }`. */
async function answeredId(response: Response): Promise<string | undefined> {
    if (!response.headers.get('content-type')?.includes('json')) return undefined;
    const answer = (await response
        .clone()
        .json()
        .catch(() => null)) as { id?: unknown; data?: { id?: unknown; record?: { id?: unknown } } } | null;
    const id = answer?.data?.id ?? answer?.data?.record?.id ?? answer?.id;
    return typeof id === 'string' || typeof id === 'number' ? String(id) : undefined;
}
