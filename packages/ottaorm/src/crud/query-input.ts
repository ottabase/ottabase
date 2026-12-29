// ============================================================
// @ottabase/ottaorm - What a request may ask of a model
// ============================================================
// A request's filter, lookup and sort are text somebody outside the app wrote. Before they reach a query:
//   - a column the model hides from answers is not one to ask about either (`refuseHiddenFields`). Whether a row
//     matches a guess, or where it sorts, says as much as reading the value.
//   - a value is read as the column's own type (`typeQueryInput`). SQLite compares a text with a number column without
//     complaint and answers wrongly: every row for a date sent as text, the wrong rows for the text "false".
// Both live here, where request input is read. `Model.where` stays as it is: the app's own code filters on hidden
// columns and passes its own values.
// ============================================================

import { InvalidFilterError, UnknownFieldError, isWhereObject } from '../base/BaseModel';

/** How a column's values are stored, which decides how a request's value for it is read. */
export type ColumnKind = 'date' | 'number' | 'boolean' | 'text' | 'other';

/** The slice of a model this file asks about. */
export interface QueryInputModel {
    entity: string;
    hasColumn(field: string): boolean;
    /** Columns no answer shows: the model's `hidden`, and its password fields. */
    isHiddenField(field: string): boolean;
    /** Null for a name that is no column. */
    columnKind(field: string): ColumnKind | null;
}

/** The parts of a request's query this file reads. */
export interface QueryInput {
    where?: Record<string, any>;
    field?: string;
    value?: unknown;
    orderBy?: string;
    uniqueField?: string;
    uniqueValue?: unknown;
}

const COMPARISONS = new Set(['$eq', '$ne', '$gt', '$gte', '$lt', '$lte']);
const LISTS = new Set(['$in', '$nin']);
const TEXT_MATCHES = new Set(['$contains', '$startsWith', '$endsWith']);

/** Every field a `where` names, at any depth of its `$and` and `$or` groups. */
export function whereFields(where: unknown, into: Set<string> = new Set()): Set<string> {
    if (!where || typeof where !== 'object') return into;
    if (Array.isArray(where)) {
        for (const child of where) whereFields(child, into);
        return into;
    }
    for (const [key, value] of Object.entries(where)) {
        // Whatever sits under a `$` name is looked into: a name hidden there must not pass because the group is odd
        if (key.startsWith('$')) whereFields(value, into);
        else into.add(key);
    }
    return into;
}

/**
 * Refuse a query that filters, looks up or checks uniqueness on a column the model hides. The refusal is the one for
 * a field the table does not have, so it does not say that the column is there. A sort on one is taken out of the
 * query instead (`withoutHiddenSort`), as a sort on a name that is no column is.
 */
export function refuseHiddenFields(Model: QueryInputModel, query: QueryInput | undefined): void {
    if (!query) return;
    const named = whereFields(query.where);
    for (const field of [query.field, query.uniqueField]) if (field) named.add(field);
    for (const field of named) {
        if (Model.isHiddenField(field)) throw new UnknownFieldError(field, Model.entity);
    }
}

/** The query without its sort when that names a column the model hides: the rows come in the usual order. */
export function withoutHiddenSort<Q extends QueryInput>(Model: QueryInputModel, query: Q | undefined): Q | undefined {
    if (!query?.orderBy || !Model.isHiddenField(query.orderBy)) return query;
    const { orderBy: _hidden, ...rest } = query;
    return rest as Q;
}

const refuse = (field: string, expected: string) =>
    new InvalidFilterError(`The filter on "${field.slice(0, 64)}" needs ${expected}`);

const NUMBER_TEXT = /^-?\d+(?:\.\d+)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * An ISO 8601 date or date and time as milliseconds, or null when the text is not one. Strict on purpose: `new Date`
 * would also read "June 1, 2019". A date alone is midnight UTC, and a time without an offset is UTC.
 */
function isoMillis(text: string): number | null {
    const match = ISO_DATE.exec(text);
    if (!match) return null;
    const [, year, month, day, hour = '00', minute = '00', second = '00', fraction = '', zone] = match;
    const parts = [year, month, day, hour, minute, second].map(Number);
    const at = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]);
    const made = new Date(at);
    // 2020-13-45 and 25:61 roll over into another day: not a date somebody meant
    if (
        made.getUTCFullYear() !== parts[0] ||
        made.getUTCMonth() !== parts[1] - 1 ||
        made.getUTCDate() !== parts[2] ||
        made.getUTCHours() !== parts[3] ||
        made.getUTCMinutes() !== parts[4] ||
        made.getUTCSeconds() !== parts[5]
    ) {
        return null;
    }
    let offset = 0;
    if (zone && zone !== 'Z') {
        const sign = zone.startsWith('-') ? -1 : 1;
        const digits = zone.slice(1).replace(':', '');
        offset = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
    }
    return at + Math.round(Number(`0.${fraction || '0'}`) * 1000) - offset;
}

/** One value for a column, as the column stores it. `null` asks for "is empty" and passes as it is. */
function typed(field: string, kind: ColumnKind, value: unknown): unknown {
    if (value === null || value === undefined || kind === 'other') return value;
    if (kind === 'boolean') {
        if (typeof value === 'boolean') return value;
        if (value === 0 || value === 1) return value === 1;
        const text = typeof value === 'string' ? value.toLowerCase() : null;
        if (text === 'true' || text === '1') return true;
        if (text === 'false' || text === '0') return false;
        throw refuse(field, 'true or false');
    }
    if (kind === 'date') {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string') {
            if (NUMBER_TEXT.test(value)) return Number(value);
            const at = isoMillis(value);
            if (at !== null) return at;
        }
        throw refuse(field, 'a date: milliseconds, or an ISO 8601 date such as 2026-01-31 or 2026-01-31T12:00:00Z');
    }
    if (kind === 'number') {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string' && NUMBER_TEXT.test(value)) return Number(value);
        // A true or a false for a number is left as it was sent, as before
        if (typeof value === 'boolean') return value;
        throw refuse(field, 'a number');
    }
    // text
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value === 'object') throw refuse(field, 'a text');
    return value;
}

/** A text match looks inside the value as text, whatever the column holds: only a number is turned into text. */
function textOperand(field: string, operand: unknown): unknown {
    if (typeof operand === 'number' && Number.isFinite(operand)) return String(operand);
    if (operand !== null && typeof operand === 'object') throw refuse(field, 'a text to look for');
    return operand;
}

function typedList(field: string, kind: ColumnKind, list: unknown[]): unknown[] {
    return list.map((item) => typed(field, kind, item));
}

/** One field's side of a filter: a value, a list, or operators with their operands. */
function typedCondition(field: string, kind: ColumnKind, condition: unknown): unknown {
    if (Array.isArray(condition)) return typedList(field, kind, condition);
    if (!isWhereObject(condition)) return typed(field, kind, condition);
    const names = Object.keys(condition);
    // A plain object is a value to compare with: only a column that holds one can take it. An object with operators
    // and other names mixed is left for the model to refuse.
    if (!names.some((name) => name.startsWith('$'))) return typed(field, kind, condition);
    const out: Record<string, unknown> = {};
    for (const [operator, operand] of Object.entries(condition)) {
        if (COMPARISONS.has(operator)) out[operator] = typed(field, kind, operand);
        else if (LISTS.has(operator))
            out[operator] = Array.isArray(operand) ? typedList(field, kind, operand) : operand;
        else if (operator === '$null') out[operator] = typed(field, 'boolean', operand);
        else if (TEXT_MATCHES.has(operator)) out[operator] = textOperand(field, operand);
        else out[operator] = operand;
    }
    return out;
}

function typedWhere(Model: QueryInputModel, where: unknown): unknown {
    if (!isWhereObject(where)) return where;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(where)) {
        if (key === '$and' || key === '$or') {
            out[key] = Array.isArray(value) ? value.map((child) => typedWhere(Model, child)) : value;
            continue;
        }
        const kind = Model.columnKind(key);
        // A name that is no column is the model's to refuse
        out[key] = kind ? typedCondition(key, kind, value) : value;
    }
    return out;
}

/**
 * The query with every value read as its column's type: a date as milliseconds, "false" as false, "5" as 5 for a
 * number column, 2024 as "2024" for a text one. Throws `InvalidFilterError` for a value that cannot be read that way.
 * A sort on a name that is no column is left out, which gives the usual order, as it always did: tables send the id of
 * the column that was clicked, and not every column of a table is one of the model. Safe to run twice.
 */
export function typeQueryInput<Q extends QueryInput>(Model: QueryInputModel, query: Q | undefined): Q | undefined {
    if (!query) return query;
    const out: Q = { ...query };
    if (query.where !== undefined) out.where = typedWhere(Model, query.where) as Record<string, any>;
    for (const [nameKey, valueKey] of [
        ['field', 'value'],
        ['uniqueField', 'uniqueValue'],
    ] as const) {
        const name = query[nameKey];
        const kind = name ? Model.columnKind(name) : null;
        if (name && kind && query[valueKey] !== undefined) out[valueKey] = typed(name, kind, query[valueKey]);
    }
    if (query.orderBy && !Model.hasColumn(query.orderBy)) delete out.orderBy;
    return out;
}
