// ============================================================
// @ottabase/ottaorm - a model's fields as JSON Schema
// ============================================================
// One description of a model's columns for everything outside the app that needs one: the
// tools an agent calls (`@ottabase/mcp`) and the OpenAPI document of the model API. Built from
// the Drizzle table (every column, with its storage type), refined by the model's `casts` (what
// a reader actually receives) and its field metadata (labels, descriptions, select options).
//
// `hidden` fields and password fields are never in it: what is not described cannot be asked
// for. `visibleFieldNames()` is the same set as a list, for routes that refuse a filter or a
// sort on anything else.
// ============================================================

import { getTableColumns } from 'drizzle-orm';
import type { ModelFieldDescriptor, ModelFields } from './base/AbstractBaseModel';
import { globalRLS } from './rls/engine';

/** The statics this module reads off a model class. */
export interface JsonSchemaModel {
    entity: string;
    table: unknown;
    primaryKey?: string;
    getFields?: () => ModelFields;
}

/**
 * A JSON Schema object with `type: 'object'` at the root (draft 2020-12, as OpenAPI 3.1 reads it).
 * Write schemas are closed (`additionalProperties: false`); a read schema is open, because a
 * route may add view fields to a record (a media row's URLs, a comment's author).
 */
export interface ModelJsonSchema {
    type: 'object';
    properties: Record<string, Record<string, unknown>>;
    required?: string[];
    additionalProperties?: false;
}

export type ModelJsonSchemaMode = 'read' | 'create' | 'update';

/** Columns the server always owns, never written by a caller. */
const SERVER_OWNED = new Set(['createdAt', 'updatedAt', 'deletedAt']);

/**
 * The columns RLS fills from the caller's security context on create and refuses any other value
 * for (the policy's tenant, owner or app field, and its `contextFields`): never the caller's to write.
 */
function contextOwned(entity: string): Set<string> {
    const config = globalRLS.getPolicy(entity);
    const owned = new Set<string>(config?.contextFields ?? []);
    const { level, field } = config?.policy ?? {};
    if (field && (level === 'tenant' || level === 'user' || level === 'app')) owned.add(field);
    return owned;
}

/** Adds `null` to a nullable column's type (and enum): rows return it, a write may send it. */
function nullable(schema: Record<string, unknown>): Record<string, unknown> {
    if (schema.type === undefined) return schema; // any JSON value already includes null
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    return {
        ...schema,
        type: [...types, 'null'],
        ...(Array.isArray(schema.enum) ? { enum: [...schema.enum, null] } : {}),
    };
}

interface ColumnLike {
    dataType?: string;
    columnType?: string;
    notNull?: boolean;
    hasDefault?: boolean;
    primary?: boolean;
    enumValues?: readonly string[];
}

function staticOf<T>(Model: JsonSchemaModel, key: string): T | undefined {
    return (Model as unknown as Record<string, T | undefined>)[key];
}

function columnsOf(Model: JsonSchemaModel): Record<string, ColumnLike> {
    try {
        return getTableColumns(Model.table as never) as unknown as Record<string, ColumnLike>;
    } catch {
        return {};
    }
}

function fieldsOf(Model: JsonSchemaModel): ModelFields {
    try {
        return Model.getFields?.() ?? {};
    } catch {
        return {};
    }
}

/**
 * The attribute names a caller outside the app may see, filter and sort on: every column of the
 * model's table, minus `hidden` and password fields. Order follows the table.
 */
export function visibleFieldNames(Model: JsonSchemaModel): string[] {
    const hidden = new Set(staticOf<string[]>(Model, 'hidden') ?? []);
    const fields = fieldsOf(Model);
    return Object.keys(columnsOf(Model)).filter(
        (name) => !hidden.has(name) && fields[name]?.formConfig?.fieldType !== 'password',
    );
}

/** JSON Schema `type` for one column, reading the model's cast first (what the API returns). */
function typeFor(cast: string | undefined, column: ColumnLike): Record<string, unknown> {
    switch (cast) {
        case 'boolean':
            return { type: 'boolean' };
        case 'number':
        case 'integer':
        case 'int':
        case 'float':
        case 'decimal':
            return { type: 'number' };
        case 'date':
        case 'datetime':
            // Accepted as an ISO 8601 string or epoch milliseconds; read back as ISO 8601.
            return { type: ['string', 'number'], format: 'date-time' };
        case 'json':
        case 'array':
        case 'object':
            return {};
        case 'string':
            return { type: 'string' };
    }
    switch (column.dataType) {
        case 'string':
            return column.enumValues?.length ? { type: 'string', enum: [...column.enumValues] } : { type: 'string' };
        case 'number':
            return column.columnType?.includes('Integer') ? { type: 'integer' } : { type: 'number' };
        case 'bigint':
            return { type: 'integer' };
        case 'boolean':
            return { type: 'boolean' };
        case 'date':
            return { type: ['string', 'number'], format: 'date-time' };
        default:
            // json, buffer, custom: any JSON value.
            return {};
    }
}

function describeField(field: ModelFieldDescriptor | undefined): Record<string, unknown> {
    if (!field) return {};
    const out: Record<string, unknown> = {};
    const label = field.uiConfig?.label;
    const description = field.uiConfig?.description ?? field.formConfig?.helpText ?? field.uiConfig?.hint;
    if (description) out.description = label ? `${label}. ${description}` : description;
    else if (label) out.title = label;
    // Options are typed `{ id, name }`; models also write `{ value, label }`. No enum unless every one has a value.
    const values = (field.formConfig?.options ?? []).map((option) => option.id ?? option.value);
    if (
        values.length &&
        field.formConfig?.fieldType === 'select' &&
        values.every((v) => v !== undefined && v !== null)
    ) {
        out.enum = values;
    }
    return out;
}

/** Which fields a write may name: the model's `writable` list when it declares one, else every editable column. */
function writableNames(Model: JsonSchemaModel, mode: 'create' | 'update', visible: string[]): string[] {
    const declared = staticOf<{ create?: string[]; update?: string[] }>(Model, 'writable')?.[mode];
    const fields = fieldsOf(Model);
    const columns = columnsOf(Model);
    const primaryKey = Model.primaryKey || 'id';
    const owned = contextOwned(Model.entity);
    const allowed = new Set(visible.filter((name) => !owned.has(name)));
    if (declared) return declared.filter((name) => allowed.has(name));
    return [...allowed].filter((name) => {
        if (SERVER_OWNED.has(name)) return false;
        if (fields[name]?.editable === false) return false;
        // A generated key is the server's; a key the caller must supply stays writable on create.
        if (name === primaryKey) return mode === 'create' && !columns[name]?.hasDefault;
        return true;
    });
}

/**
 * A model's fields as a JSON Schema object.
 *
 * - `read` (default): every visible field, as records come back from the API.
 * - `create`: the fields a create may set; `required` lists NOT NULL columns without a default.
 * - `update`: the fields an update may set; none required.
 *
 * Neither write schema has the columns RLS stamps from the caller (organization, owner, app).
 * A nullable column's type includes `null`.
 */
export function fieldsToJsonSchema(Model: JsonSchemaModel, mode: ModelJsonSchemaMode = 'read'): ModelJsonSchema {
    const columns = columnsOf(Model);
    const fields = fieldsOf(Model);
    const casts = staticOf<Record<string, string>>(Model, 'casts') ?? {};
    const visible = visibleFieldNames(Model);
    const names = mode === 'read' ? visible : writableNames(Model, mode, visible);

    const properties: ModelJsonSchema['properties'] = {};
    const required: string[] = [];
    for (const name of names) {
        const column = columns[name] ?? {};
        const typed = { ...typeFor(casts[name], column), ...describeField(fields[name]) };
        properties[name] = column.notNull ? typed : nullable(typed);
        if (mode === 'create' && column.notNull && !column.hasDefault) required.push(name);
    }
    return {
        type: 'object',
        properties,
        ...(required.length ? { required } : {}),
        ...(mode === 'read' ? {} : { additionalProperties: false as const }),
    };
}
