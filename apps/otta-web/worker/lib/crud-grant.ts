// ============================================================
// What a token may touch through the model API
// ============================================================
// A person signed in through the app is limited by their permissions and RLS. A token (an
// agent's API key, an OAuth grant, the in-app assistant) is limited by those AND by a grant:
// the models the app chose to expose, narrowed by the token's scopes. The grant is checked
// inside `runOttaormCrud`, the one policy path, so it holds for every way a token reaches it
// (the MCP tools, the REST route, the assistant), and both checks must pass.
//
// It also closes the oracles a generic query opens: a filter, a sort, a lookup or a text search
// that touches a field the caller cannot see would answer "does a row with this value exist".
// ============================================================

import { getModel, visibleFieldNames, type CrudRequest } from '@ottabase/ottaorm';
import { errorResponse } from '@ottabase/utils/http-errors';
import { getKillSwitchStatus } from './killswitch';

/** One model's operations a token may use. */
export interface ModelGrant {
    read: boolean;
    write: boolean;
    delete: boolean;
    /** Row action keys (`adminActions`) a token may run. */
    actions: string[];
}

/** The grant a token-holding caller carries. A session caller has none. */
export interface CrudGrant {
    models: Record<string, ModelGrant>;
}

const WRITES = new Set(['POST', 'PUT', 'PATCH']);

/** Every field name a where clause names, at any depth of its `$and` / `$or` / `$not` groups. */
export function whereFields(where: unknown, into: Set<string> = new Set()): Set<string> {
    if (!where || typeof where !== 'object') return into;
    if (Array.isArray(where)) {
        for (const child of where) whereFields(child, into);
        return into;
    }
    for (const [key, value] of Object.entries(where)) {
        if (key.startsWith('$')) whereFields(value, into);
        else into.add(key);
    }
    return into;
}

const refuse = (message: string, status = 403, code = 'FORBIDDEN', hint?: string) =>
    errorResponse(message, status, { code, ...(hint ? { hint } : {}) });

/**
 * The refusal for a request outside the grant, or null when it is inside. Runs before any
 * policy of the route, so a refused request reaches no model code.
 */
export function refuseOutsideGrant(
    grant: CrudGrant,
    request: CrudRequest,
    env: Record<string, unknown>,
): Response | null {
    const access = Object.prototype.hasOwnProperty.call(grant.models, request.model)
        ? grant.models[request.model]
        : undefined;
    if (!access) {
        return refuse(`'${request.model}' is not available to this token`, 403, 'CRUD_NOT_ALLOWED');
    }

    const method = request.method.toUpperCase();
    // Default deny: a method this function does not know is not inside any grant.
    if (method !== 'GET' && method !== 'DELETE' && !WRITES.has(method)) {
        return errorResponse('Method not allowed', 405, { code: 'METHOD_NOT_ALLOWED' });
    }
    if (method === 'GET' && !access.read) return refuse(`This token cannot read '${request.model}'`);
    if (WRITES.has(method) && !access.write) {
        return refuse(
            `This token cannot write '${request.model}'`,
            403,
            'FORBIDDEN',
            'A key with the write scope is needed',
        );
    }
    if (method === 'DELETE' && !access.delete) return refuse(`This token cannot delete '${request.model}'`);
    // The kill switch refuses writing methods at the edge; an in-process call never passes it.
    if (method !== 'GET' && getKillSwitchStatus(env).readonly) {
        return errorResponse('Read-only mode is enabled', 503, { code: 'READONLY_MODE' });
    }

    if (method !== 'GET') return null;
    const Model = getModel(request.model);
    if (!Model) return null; // The route answers an unknown model itself.
    const visible = new Set(visibleFieldNames(Model as never));
    const query = request.query ?? {};

    if (request.id === 'unique')
        return refuse('The uniqueness check is not available to tokens', 400, 'VALIDATION_ERROR');
    const named = whereFields(query.where);
    if (query.field) named.add(query.field);
    if (query.orderBy) named.add(query.orderBy);
    const unknown = [...named].filter((field) => !visible.has(field));
    if (unknown.length) {
        return refuse(
            `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`,
            400,
            'VALIDATION_ERROR',
            `Filter and sort on these fields of '${request.model}': ${[...visible].join(', ')}`,
        );
    }
    if (query.search) {
        const searchable = (Model as { getSearchableFields?: () => string[] }).getSearchableFields?.() ?? [];
        if (searchable.some((field) => !visible.has(field))) {
            return refuse(`Text search is not available on '${request.model}' to tokens`, 400, 'VALIDATION_ERROR');
        }
    }
    return null;
}
