// ============================================================
// The agent tools: a constant handful over the models the caller's grant names
// ============================================================
// Headless, no MCP SDK: the `/api/mcp` route serves these over the protocol, and an app's own
// assistant hands the same object to `@ottabase/ottaai`'s tool loop.
//
// A tool never reads a model itself. It builds a Request for `/api/ottaorm/<model>` and hands
// it to the app's `crud` function, the one policy path the REST route runs, with the caller the
// token resolved to. Every rule of that route (the allowlist, RLS, the publish gate, the grant)
// holds for an agent because it is the same code.
//
// "No such record" is an answer, not `isError`: MCP clients count `isError` against a server's
// health. Only a call that failed (a refusal, a bad argument, a validation error) is one.
// ============================================================

import { fieldsToJsonSchema, getModel, visibleFieldNames } from '@ottabase/ottaorm';
import { redactErrorForLog, ServiceError } from '@ottabase/utils/http-errors';
import type { AgentGrant, ModelGrant } from './grant';

/** The least the tools need from a caller. The app's own caller type extends it. */
export interface AgentCaller {
    grant: AgentGrant;
}

export interface AgentToolAnnotations {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
}

/**
 * A tool as a model sees it. `name`, `description` and `inputSchema` are the shape
 * `@ottabase/ottaai`'s `AiToolDefinition` takes, so a list passes to a model as it is.
 */
export interface AgentToolDefinition {
    name: string;
    title: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations: AgentToolAnnotations;
}

export interface AgentToolResult {
    /** JSON, for the model to read. */
    text: string;
    /** True for a failed call only. */
    isError: boolean;
}

/** One line of the audit trail, per call. Argument values are not in it. */
export interface AgentCallRecord {
    tool: string;
    model?: string;
    recordId?: string;
    action?: string;
    /** The HTTP status the policy path answered; 400 for an argument refused before it. */
    status: number;
    /** Rows returned, for a list. */
    rows?: number;
    ms: number;
    argumentKeys: string[];
}

export interface AgentActionInput {
    model: string;
    id: string;
    action: string;
}

export interface AgentToolsOptions<C extends AgentCaller> {
    /** The app's model API policy: `/api/ottaorm/*` as a function of a Request and a caller. */
    crud: (request: Request, caller: C) => Promise<Response>;
    /** Runs one row action (`run_action`), with the app's own checks. Omit and the tool is not offered. */
    action?: (caller: C, input: AgentActionInput) => Promise<Response>;
    /** Called once per call, after it ran (an audit record). Errors thrown here are swallowed. */
    onCall?: (caller: C, record: AgentCallRecord) => unknown;
    /** Origin of the Requests handed to `crud`. Only the path is read. */
    origin?: string;
}

export interface AgentTools<C extends AgentCaller> {
    /** The tools this caller may use: write tools only when its grant writes somewhere. */
    list(caller: C): AgentToolDefinition[];
    call(caller: C, name: string, args: unknown): Promise<AgentToolResult>;
}

/** The most rows one `query_records` call returns. */
export const MAX_QUERY_LIMIT = 50;
const DEFAULT_QUERY_LIMIT = 20;
/** A value longer than this (text, or JSON as sent) is cut in a list; `get_record` returns it whole (up to MAX_TEXT). */
const LIST_TEXT = 500;
const MAX_TEXT = 20_000;

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const FILTER_HELP =
    'A where object. { "status": "draft" } matches equal values. Operators: $ne, $gt, $gte, $lt, $lte, $in and $nin (arrays), $contains, $startsWith, $endsWith (text), $null (true or false). Combine with { "$and": [...] } or { "$or": [...] }. Only the fields describe_model lists can be used.';

interface ModelStatics {
    entity: string;
    primaryKey?: string;
    displayName?: string;
    admin?: { description?: string; titleField?: string; searchField?: string };
    adminActions?: Record<string, { title: string; destructive?: boolean; confirm?: string }>;
    getSearchableFields?: () => string[];
}

function staticsOf(model: string): ModelStatics | undefined {
    return getModel(model) as unknown as ModelStatics | undefined;
}

const json = (value: unknown, isError = false): AgentToolResult => ({ text: JSON.stringify(value, null, 1), isError });
const refused = (message: string, extra: Record<string, unknown> = {}): AgentToolResult =>
    json({ error: message, ...extra }, true);

function cut(value: unknown, max: number): unknown {
    // A JSON field (a post's content) is measured as it is sent; past the cap it goes out as cut text.
    const text = value && typeof value === 'object' ? JSON.stringify(value) : value;
    if (typeof text === 'string' && text.length > max) {
        return `${text.slice(0, max)}... [${text.length - max} more characters${max === LIST_TEXT ? '; get_record returns the whole value' : ''}]`;
    }
    return value;
}

function shapeRow(row: unknown, max: number): unknown {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, cut(value, max)]));
}

function asObject(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The granted models that allow `op`, sorted, for an argument's enum. */
function modelsWith(grant: AgentGrant, op: keyof Omit<ModelGrant, 'actions'> | 'actions'): string[] {
    return Object.entries(grant.models)
        .filter(([, access]) => (op === 'actions' ? access.actions.length > 0 : access[op]))
        .map(([model]) => model)
        .sort();
}

function modelArg(models: string[]): Record<string, unknown> {
    return { type: 'string', enum: models, description: 'The model, as list_models names it.' };
}
const ID_ARG = { type: 'string', minLength: 1, maxLength: 200, description: "The record's id." };

/** Read the error body the policy path answers with (`errorResponse`). */
async function failure(response: Response): Promise<Record<string, unknown>> {
    const body = asObject(await response.json().catch(() => null)) ?? {};
    const out: Record<string, unknown> = {
        error: body.error ?? `Request failed (${response.status})`,
        status: response.status,
    };
    for (const key of ['code', 'hint', 'details', 'fieldErrors'] as const) {
        if (body[key] !== undefined && body[key] !== null) out[key] = body[key];
    }
    return out;
}

export function createAgentTools<C extends AgentCaller>(options: AgentToolsOptions<C>): AgentTools<C> {
    const origin = options.origin ?? 'https://agent.invalid';
    const url = (model: string, id?: string, params?: URLSearchParams) =>
        `${origin}/api/ottaorm/${encodeURIComponent(model)}${id ? `/${encodeURIComponent(id)}` : ''}${params && [...params].length ? `?${params}` : ''}`;

    const send = (caller: C, method: string, target: string, body?: unknown) =>
        options.crud(
            new Request(target, {
                method,
                ...(body === undefined
                    ? {}
                    : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
            }),
            caller,
        );

    function list(caller: C): AgentToolDefinition[] {
        const readable = modelsWith(caller.grant, 'read');
        const writable = modelsWith(caller.grant, 'write');
        const deletable = modelsWith(caller.grant, 'delete');
        const withActions = modelsWith(caller.grant, 'actions');
        if (!readable.length && !writable.length) return [];
        const tools: AgentToolDefinition[] = [
            {
                name: 'list_models',
                title: 'List models',
                description:
                    'List the kinds of records this app lets you work with, what each one is, and what you may do with it (read, write, delete, row actions). Call this first, then describe_model for the fields of one.',
                inputSchema: { type: 'object', properties: {}, additionalProperties: false },
                annotations: { title: 'List models', ...READ },
            },
            {
                name: 'describe_model',
                title: 'Describe a model',
                description:
                    'The fields of one model as JSON Schema: their types, descriptions and allowed values, which fields can be searched, the fields a create or update accepts, and the row actions you may run. Call it before query_records, create_record or update_record on a model.',
                inputSchema: {
                    type: 'object',
                    properties: { model: modelArg([...new Set([...readable, ...writable])].sort()) },
                    required: ['model'],
                    additionalProperties: false,
                },
                annotations: { title: 'Describe a model', ...READ },
            },
        ];
        if (readable.length) {
            tools.push(
                {
                    name: 'query_records',
                    title: 'Query records',
                    description: `Find records of one model: filter by field values, search text, sort, and page through results. Returns at most ${MAX_QUERY_LIMIT} records a call with the total count; long text is cut (get_record returns it whole). Only the records you are allowed to see exist for you.`,
                    inputSchema: {
                        type: 'object',
                        properties: {
                            model: modelArg(readable),
                            where: { type: 'object', description: FILTER_HELP },
                            search: {
                                type: 'string',
                                minLength: 1,
                                maxLength: 200,
                                description:
                                    "Text to look for in the model's searchable fields (describe_model lists them).",
                            },
                            orderBy: { type: 'string', description: 'A field to sort by.' },
                            orderDirection: { type: 'string', enum: ['asc', 'desc'] },
                            limit: {
                                type: 'integer',
                                minimum: 1,
                                maximum: MAX_QUERY_LIMIT,
                                description: `Records per page. Default ${DEFAULT_QUERY_LIMIT}.`,
                            },
                            page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
                        },
                        required: ['model'],
                        additionalProperties: false,
                    },
                    annotations: { title: 'Query records', ...READ },
                },
                {
                    name: 'get_record',
                    title: 'Get a record',
                    description: 'Read one record by its id, with every field you may see.',
                    inputSchema: {
                        type: 'object',
                        properties: { model: modelArg(readable), id: ID_ARG },
                        required: ['model', 'id'],
                        additionalProperties: false,
                    },
                    annotations: { title: 'Get a record', ...READ },
                },
            );
        }
        if (writable.length) {
            tools.push(
                {
                    name: 'create_record',
                    title: 'Create a record',
                    description:
                        'Create one record. `data` holds the fields describe_model lists under `create`; the server fills ownership, organization and timestamps. Returns the created record.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            model: modelArg(writable),
                            data: { type: 'object', description: 'Field values for the new record.' },
                        },
                        required: ['model', 'data'],
                        additionalProperties: false,
                    },
                    annotations: { title: 'Create a record', ...WRITE },
                },
                {
                    name: 'update_record',
                    title: 'Update a record',
                    description:
                        'Change fields of one record. `data` holds only the fields to change (describe_model lists them under `update`). Returns the updated record.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            model: modelArg(writable),
                            id: ID_ARG,
                            data: { type: 'object', description: 'The fields to change and their new values.' },
                        },
                        required: ['model', 'id', 'data'],
                        additionalProperties: false,
                    },
                    annotations: { title: 'Update a record', ...WRITE, idempotentHint: true },
                },
            );
        }
        if (deletable.length) {
            tools.push({
                name: 'delete_record',
                title: 'Delete a record',
                description: 'Delete one record by its id. This cannot be undone: confirm with the person first.',
                inputSchema: {
                    type: 'object',
                    properties: { model: modelArg(deletable), id: ID_ARG },
                    required: ['model', 'id'],
                    additionalProperties: false,
                },
                annotations: { title: 'Delete a record', ...WRITE, destructiveHint: true, idempotentHint: true },
            });
        }
        if (withActions.length && options.action) {
            tools.push({
                name: 'run_action',
                title: 'Run a row action',
                description:
                    'Run a named action on one record (for example publish or archive). describe_model lists the actions of a model, which of them are destructive, and the confirmation text to show the person first.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        model: modelArg(withActions),
                        id: ID_ARG,
                        action: { type: 'string', minLength: 1, maxLength: 100, description: 'The action key.' },
                    },
                    required: ['model', 'id', 'action'],
                    additionalProperties: false,
                },
                annotations: { title: 'Run a row action', ...WRITE, destructiveHint: true },
            });
        }
        return tools;
    }

    function describe(model: string, access: ModelGrant) {
        const Model = staticsOf(model);
        if (!Model) return { model, error: 'This model is not available in this app.' };
        const visible = new Set(visibleFieldNames(Model as never));
        const actions = Object.entries(Model.adminActions ?? {})
            .filter(([key]) => access.actions.includes(key))
            .map(([key, action]) => ({
                key,
                title: action.title,
                destructive: action.destructive === true,
                ...(action.confirm ? { confirm: action.confirm } : {}),
            }));
        return {
            model,
            title: Model.displayName ?? model,
            ...(Model.admin?.description ? { description: Model.admin.description } : {}),
            primaryKey: Model.primaryKey || 'id',
            ...(Model.admin?.titleField && visible.has(Model.admin.titleField)
                ? { titleField: Model.admin.titleField }
                : {}),
            searchable: (Model.getSearchableFields?.() ?? []).filter((field) => visible.has(field)),
            operations: { read: access.read, write: access.write, delete: access.delete },
            fields: fieldsToJsonSchema(Model as never, 'read'),
            ...(access.write
                ? {
                      create: fieldsToJsonSchema(Model as never, 'create'),
                      update: fieldsToJsonSchema(Model as never, 'update'),
                  }
                : {}),
            ...(actions.length ? { actions } : {}),
            filter: FILTER_HELP,
        };
    }

    async function run(
        caller: C,
        name: string,
        args: Record<string, unknown>,
        record: AgentCallRecord,
    ): Promise<AgentToolResult> {
        const grant = caller.grant.models;
        const model = typeof args.model === 'string' ? args.model : undefined;
        const access = model && Object.prototype.hasOwnProperty.call(grant, model) ? grant[model] : undefined;
        record.model = model;
        if (name === 'list_models') {
            record.status = 200;
            return json({
                models: Object.entries(grant)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([entity, modelAccess]) => {
                        const Model = staticsOf(entity);
                        return {
                            model: entity,
                            title: Model?.displayName ?? entity,
                            ...(Model?.admin?.description ? { description: Model.admin.description } : {}),
                            operations: {
                                read: modelAccess.read,
                                write: modelAccess.write,
                                delete: modelAccess.delete,
                            },
                            ...(modelAccess.actions.length ? { actions: modelAccess.actions } : {}),
                        };
                    }),
            });
        }
        if (!model || !access) {
            record.status = 400;
            return refused(model ? `Unknown model '${model}'.` : 'model is required.', {
                models: Object.keys(grant).sort(),
            });
        }
        const id = typeof args.id === 'string' && args.id ? args.id : undefined;
        record.recordId = id;
        // '.' and '..' survive encodeURIComponent and the URL parser folds them away, turning
        // "get one record" into the list GET of the model (RLS still applies, but the page would
        // be answered as a record, uncut and misaudited).
        if (id === '.' || id === '..') {
            record.status = 400;
            return refused(`'${id}' is not a record id.`);
        }

        if (name === 'describe_model') {
            record.status = 200;
            return json(describe(model, access));
        }

        let response: Response;
        if (name === 'query_records') {
            const params = new URLSearchParams();
            const where = args.where === undefined ? undefined : asObject(args.where);
            if (args.where !== undefined && !where) {
                record.status = 400;
                return refused('where must be an object.', { filter: FILTER_HELP });
            }
            const limit = args.limit === undefined ? DEFAULT_QUERY_LIMIT : Number(args.limit);
            const page = args.page === undefined ? 1 : Number(args.page);
            if (!Number.isInteger(limit) || limit < 1 || limit > MAX_QUERY_LIMIT) {
                record.status = 400;
                return refused(`limit must be a whole number from 1 to ${MAX_QUERY_LIMIT}.`);
            }
            if (!Number.isInteger(page) || page < 1) {
                record.status = 400;
                return refused('page must be a whole number from 1.');
            }
            params.set('page', String(page));
            params.set('perPage', String(limit));
            if (where && Object.keys(where).length) params.set('where', JSON.stringify(where));
            if (typeof args.search === 'string' && args.search.trim()) params.set('search', args.search.trim());
            if (typeof args.orderBy === 'string' && args.orderBy) params.set('orderBy', args.orderBy);
            if (args.orderDirection === 'asc' || args.orderDirection === 'desc') {
                params.set('orderDirection', args.orderDirection);
            }
            // ponytail: one Request/Response per call, call the parsed form directly if a profile ever shows it
            response = await send(caller, 'GET', url(model, undefined, params));
            record.status = response.status;
            if (!response.ok) return json(await failure(response), true);
            const body = asObject(await response.json()) ?? {};
            const rows = Array.isArray(body.data) ? body.data : [];
            const pagination = asObject(body.pagination) ?? {};
            record.rows = rows.length;
            const totalPages = Number(pagination.totalPages ?? 1);
            return json({
                model,
                records: rows.map((row) => shapeRow(row, LIST_TEXT)),
                page: Number(pagination.page ?? page),
                perPage: limit,
                total: Number(pagination.total ?? rows.length),
                totalPages,
                hasMore: Number(pagination.page ?? page) < totalPages,
            });
        }

        if (name === 'create_record' || name === 'update_record') {
            const data = asObject(args.data);
            if (!data) {
                record.status = 400;
                return refused('data must be an object of field values.');
            }
            if (name === 'update_record' && !id) {
                record.status = 400;
                return refused('id is required.');
            }
            response = await send(
                caller,
                name === 'create_record' ? 'POST' : 'PATCH',
                url(model, name === 'update_record' ? id : undefined),
                data,
            );
            record.status = response.status;
            if (!response.ok) return json(await failure(response), true);
            const created = await response.json();
            const createdId = asObject(created)?.id;
            if (!record.recordId && typeof createdId === 'string') record.recordId = createdId;
            return json({ model, record: shapeRow(created, MAX_TEXT) });
        }

        if (!id) {
            record.status = 400;
            return refused('id is required.');
        }

        if (name === 'get_record') {
            response = await send(caller, 'GET', url(model, id));
            record.status = response.status;
            if (response.status === 404) return json({ model, id, found: false });
            if (!response.ok) return json(await failure(response), true);
            return json({ model, found: true, record: shapeRow(await response.json(), MAX_TEXT) });
        }

        if (name === 'delete_record') {
            response = await send(caller, 'DELETE', url(model, id));
            record.status = response.status;
            if (response.status === 404) return json({ model, id, found: false });
            if (!response.ok) return json(await failure(response), true);
            return json({ model, id, deleted: true });
        }

        if (name === 'run_action' && options.action) {
            const action = typeof args.action === 'string' ? args.action : '';
            record.action = action;
            if (!access.actions.includes(action)) {
                record.status = 400;
                return refused(`Unknown action '${action}' for '${model}'.`, { actions: access.actions });
            }
            response = await options.action(caller, { model, id, action });
            record.status = response.status;
            if (response.status === 404) return json({ model, id, found: false });
            if (!response.ok) return json(await failure(response), true);
            return json({ model, id, action, result: await response.json().catch(() => null) });
        }

        record.status = 400;
        return refused(`Unknown tool '${name}'.`);
    }

    return {
        list,
        async call(caller, name, args) {
            const started = Date.now();
            const input = asObject(args) ?? {};
            const record: AgentCallRecord = { tool: name, status: 0, ms: 0, argumentKeys: Object.keys(input).sort() };
            // A tool the caller is not offered does not exist for it, whatever it sends.
            const offered = list(caller).some((tool) => tool.name === name);
            let result: AgentToolResult;
            let thrown: unknown;
            try {
                result = offered
                    ? await run(caller, name, input, record)
                    : ((record.status = 400), refused(`Unknown tool '${name}'.`));
            } catch (error) {
                // A call that threw is still a call: it gets its audit record, and the caller gets
                // a plain refusal. The error's own text (SQL, a driver message) is not for a model
                // to repeat. A ServiceError is the app's deliberate answer (a 503 when membership
                // cannot be resolved) and goes on up after the record is written.
                thrown = error;
                record.status = error instanceof ServiceError ? error.status : 500;
                result = refused('The call failed on the server. Try again, or try a narrower request.');
            }
            record.ms = Date.now() - started;
            if (options.onCall) {
                try {
                    await options.onCall(caller, record);
                } catch {
                    /* the audit sink failing must not fail the call */
                }
            }
            if (thrown instanceof ServiceError) throw thrown;
            if (thrown !== undefined) {
                console.error(
                    JSON.stringify({ event: 'agent_tool_failed', tool: name, error: redactErrorForLog(thrown) }),
                );
            }
            return result;
        },
    };
}
