// ============================================================
// The OpenAPI 3.1 document of the model API a key may call
// ============================================================
// Built from the same list the agent tools use (`AgentModels`) and the same field schemas
// (`fieldsToJsonSchema`), so the document cannot promise what the policy path refuses: a model
// listed read-only has no write operations here, and the route refuses them for a key.
//
// Honest scope: the model API (`/api/ottaorm/{model}`) only. Custom endpoints are not in it.
// ============================================================

import { fieldsToJsonSchema, getModel } from '@ottabase/ottaorm';
import type { AgentModels } from './grant';
import { MAX_QUERY_LIMIT } from './tools';

export interface OpenApiOptions {
    models: AgentModels;
    title: string;
    version?: string;
    description?: string;
    /** The app's origin, e.g. `https://app.example.com`. */
    serverUrl: string;
}

const MAX_PER_PAGE = 100;

const ERROR_SCHEMA = {
    type: 'object',
    properties: {
        error: { type: 'string' },
        code: { type: 'string' },
        messages: { type: 'array', items: { type: 'string' } },
        details: { type: 'string' },
        hint: { type: 'string' },
        fieldErrors: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
        requestId: { type: 'string' },
    },
    required: ['error', 'code'],
};

const PAGINATION_SCHEMA = {
    type: 'object',
    properties: {
        page: { type: 'integer' },
        perPage: { type: 'integer' },
        total: { type: 'integer' },
        totalPages: { type: 'integer' },
        next: { type: ['string', 'null'] },
        prev: { type: ['string', 'null'] },
    },
};

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const jsonContent = (schema: unknown) => ({ 'application/json': { schema } });
const errorResponses = {
    '400': { description: 'The request is not valid', content: jsonContent(ref('Error')) },
    '401': { description: 'No API key, or the key is not valid', content: jsonContent(ref('Error')) },
    '403': { description: 'The key or its owner may not do this', content: jsonContent(ref('Error')) },
};

/** `posts` to `Posts`, `post_tags` to `PostTags`: a component name. */
const pascal = (entity: string) =>
    entity
        .split(/[^a-zA-Z0-9]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join('');

export function buildOpenApiDocument(options: OpenApiOptions): Record<string, unknown> {
    const paths: Record<string, Record<string, unknown>> = {};
    const schemas: Record<string, unknown> = { Error: ERROR_SCHEMA, Pagination: PAGINATION_SCHEMA };

    for (const [entity, access] of Object.entries(options.models).sort(([a], [b]) => a.localeCompare(b))) {
        const Model = getModel(entity) as unknown as
            | { primaryKey?: string; displayName?: string; admin?: { description?: string } }
            | undefined;
        if (!Model) continue;
        const name = pascal(entity);
        const read = access.read !== false;
        const tag = Model.displayName ?? entity;
        schemas[name] = fieldsToJsonSchema(Model as never, 'read');
        if (access.write) {
            schemas[`${name}Create`] = fieldsToJsonSchema(Model as never, 'create');
            schemas[`${name}Update`] = fieldsToJsonSchema(Model as never, 'update');
        }
        const idParam = {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            description: `The ${Model.primaryKey || 'id'} of the record.`,
        };

        const collection: Record<string, unknown> = {};
        if (read) {
            collection.get = {
                operationId: `list${name}`,
                tags: [tag],
                summary: `List ${entity}`,
                ...(Model.admin?.description ? { description: Model.admin.description } : {}),
                parameters: [
                    { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
                    {
                        name: 'perPage',
                        in: 'query',
                        schema: { type: 'integer', minimum: 1, maximum: MAX_PER_PAGE },
                        description: `Records per page (the agent tools cap it at ${MAX_QUERY_LIMIT}).`,
                    },
                    {
                        name: 'where',
                        in: 'query',
                        schema: { type: 'string' },
                        description:
                            'A JSON where object: {"status":"draft"}, operators $ne $gt $gte $lt $lte $in $nin $contains $startsWith $endsWith $null, groups $and and $or. Only fields of the record schema.',
                    },
                    { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Text search.' },
                    { name: 'orderBy', in: 'query', schema: { type: 'string' } },
                    { name: 'orderDirection', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
                ],
                responses: {
                    '200': {
                        description: 'One page of records',
                        content: jsonContent({
                            type: 'object',
                            properties: { data: { type: 'array', items: ref(name) }, pagination: ref('Pagination') },
                            required: ['data', 'pagination'],
                        }),
                    },
                    ...errorResponses,
                },
            };
        }
        if (access.write) {
            collection.post = {
                operationId: `create${name}`,
                tags: [tag],
                summary: `Create a record in ${entity}`,
                requestBody: { required: true, content: jsonContent(ref(`${name}Create`)) },
                responses: {
                    '201': { description: 'The created record', content: jsonContent(ref(name)) },
                    ...errorResponses,
                },
            };
        }
        if (Object.keys(collection).length) paths[`/api/ottaorm/${entity}`] = collection;

        const item: Record<string, unknown> = { parameters: [idParam] };
        if (read) {
            item.get = {
                operationId: `get${name}`,
                tags: [tag],
                summary: `Get one record of ${entity}`,
                responses: {
                    '200': { description: 'The record', content: jsonContent(ref(name)) },
                    '404': { description: 'No such record', content: jsonContent(ref('Error')) },
                    ...errorResponses,
                },
            };
        }
        if (access.write) {
            item.patch = {
                operationId: `update${name}`,
                tags: [tag],
                summary: `Update a record of ${entity}`,
                requestBody: { required: true, content: jsonContent(ref(`${name}Update`)) },
                responses: {
                    '200': { description: 'The updated record', content: jsonContent(ref(name)) },
                    '404': { description: 'No such record', content: jsonContent(ref('Error')) },
                    ...errorResponses,
                },
            };
        }
        if (access.delete) {
            item.delete = {
                operationId: `delete${name}`,
                tags: [tag],
                summary: `Delete a record of ${entity}`,
                responses: {
                    '200': {
                        description: 'Deleted',
                        content: jsonContent({
                            type: 'object',
                            properties: { success: { type: 'boolean' }, message: { type: 'string' } },
                        }),
                    },
                    '404': { description: 'No such record', content: jsonContent(ref('Error')) },
                    ...errorResponses,
                },
            };
        }
        if (Object.keys(item).length > 1) paths[`/api/ottaorm/${entity}/{id}`] = item;
    }

    return {
        openapi: '3.1.0',
        info: {
            title: options.title,
            version: options.version ?? '1.0.0',
            description:
                options.description ??
                'The model API of this app, for API keys. A key acts as the person who issued it, inside the organization it was issued in: their permissions and row-level security apply. Reads need the agent:read key scope; writes need agent:write.',
        },
        servers: [{ url: options.serverUrl }],
        security: [{ apiKey: [] }],
        paths,
        components: {
            schemas,
            securitySchemes: {
                apiKey: {
                    type: 'http',
                    scheme: 'bearer',
                    description: 'A personal API key (ok_live_...), as `Authorization: Bearer <key>`.',
                },
            },
        },
    };
}
