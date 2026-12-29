// What a request may ask of a model: every value read as its column's type.
// A plain stand-in for the model: the rules need only its column kinds. The real routes run the same code over
// SQLite in apps/otta-web (filter-value-types.test.ts).

import { describe, expect, it } from 'vitest';
import { InvalidFilterError } from '../base/BaseModel';
import { typeQueryInput, type ColumnKind, type QueryInputModel } from '../crud/query-input';

const KINDS: Record<string, ColumnKind> = {
    title: 'text',
    createdAt: 'date',
    completed: 'boolean',
    position: 'number',
    settings: 'other',
};
const Model: QueryInputModel = {
    entity: 'todos',
    hasColumn: (field) => Object.prototype.hasOwnProperty.call(KINDS, field),
    columnKind: (field) => (Object.prototype.hasOwnProperty.call(KINDS, field) ? KINDS[field] : null),
};
const where = (input: Record<string, unknown>) => typeQueryInput(Model, { where: input })!.where;
const JAN_1 = Date.UTC(2026, 0, 1);

describe('a value is read as its column type', () => {
    it('reads a date as milliseconds, from a number, a number as text or ISO 8601', () => {
        expect(where({ createdAt: JAN_1 })).toEqual({ createdAt: JAN_1 });
        expect(where({ createdAt: String(JAN_1) })).toEqual({ createdAt: JAN_1 });
        expect(where({ createdAt: { $lt: '2026-01-01' } })).toEqual({ createdAt: { $lt: JAN_1 } });
        expect(where({ createdAt: { $gte: '2026-01-01T00:00:00Z' } })).toEqual({ createdAt: { $gte: JAN_1 } });
        // No offset is UTC, an offset moves it, a fraction is kept
        expect(where({ createdAt: '2026-01-01T12:30' })).toEqual({ createdAt: JAN_1 + 12.5 * 3_600_000 });
        expect(where({ createdAt: '2026-01-01T02:00:00+02:00' })).toEqual({ createdAt: JAN_1 });
        expect(where({ createdAt: '2026-01-01T00:00:00.250Z' })).toEqual({ createdAt: JAN_1 + 250 });
        expect(where({ createdAt: { $in: ['2026-01-01', JAN_1] } })).toEqual({ createdAt: { $in: [JAN_1, JAN_1] } });
    });

    it.each(['yesterday', '2026-13-45', '2026-02-30', 'June 1, 2026', '', '2026-01-01T25:00'])(
        'refuses %j for a date',
        (text) => {
            expect(() => where({ createdAt: { $lt: text } })).toThrow(InvalidFilterError);
        },
    );

    it('reads a boolean from true, false, 1 and 0, as a value or as text', () => {
        for (const yes of [true, 1, '1', 'true', 'TRUE'])
            expect(where({ completed: yes })).toEqual({ completed: true });
        for (const no of [false, 0, '0', 'false', 'False']) {
            expect(where({ completed: no })).toEqual({ completed: false });
        }
        expect(where({ completed: { $ne: 'false' } })).toEqual({ completed: { $ne: false } });
        for (const odd of ['maybe', '', 2, { is: true }]) {
            expect(() => where({ completed: odd })).toThrow(InvalidFilterError);
        }
    });

    it('reads a number from text, and text from a number', () => {
        expect(where({ position: '5' })).toEqual({ position: 5 });
        expect(where({ position: { $gt: '-1.5' } })).toEqual({ position: { $gt: -1.5 } });
        expect(() => where({ position: 'abc' })).toThrow(InvalidFilterError);
        expect(() => where({ position: '' })).toThrow(InvalidFilterError);
        expect(where({ title: 2024 })).toEqual({ title: '2024' });
        expect(where({ title: '2024' })).toEqual({ title: '2024' });
        expect(where({ title: '' })).toEqual({ title: '' });
        expect(() => where({ title: { a: 1 } })).toThrow(InvalidFilterError);
    });

    it('leaves alone what is not its to read', () => {
        // Empty stays "is empty", a JSON column takes any value, and a text match looks inside as text
        expect(where({ createdAt: null, settings: { a: 1 } })).toEqual({ createdAt: null, settings: { a: 1 } });
        expect(where({ createdAt: { $startsWith: '17' }, title: { $contains: 2024 } })).toEqual({
            createdAt: { $startsWith: '17' },
            title: { $contains: '2024' },
        });
        expect(where({ title: { $null: 'false' } })).toEqual({ title: { $null: false } });
        // A name that is no column and an operator that is none are the model's to refuse
        expect(where({ nope: 'x', title: { $like: 'a' } })).toEqual({ nope: 'x', title: { $like: 'a' } });
    });

    it('goes into groups, and gives the same answer when run twice', () => {
        const once = where({ $or: [{ completed: 'false' }, { $and: [{ createdAt: { $lt: '2026-01-01' } }] }] });
        expect(once).toEqual({ $or: [{ completed: false }, { $and: [{ createdAt: { $lt: JAN_1 } }] }] });
        expect(where(once!)).toEqual(once);
    });

    it('reads the value of a lookup and of a uniqueness check too', () => {
        expect(typeQueryInput(Model, { field: 'completed', value: 'false' })).toEqual({
            field: 'completed',
            value: false,
        });
        expect(typeQueryInput(Model, { uniqueField: 'createdAt', uniqueValue: '2026-01-01' })).toEqual({
            uniqueField: 'createdAt',
            uniqueValue: JAN_1,
        });
        expect(typeQueryInput(Model, { field: 'title', value: '123' })).toEqual({ field: 'title', value: '123' });
    });

    it('leaves out a sort on a name that is no column, which gives the usual order', () => {
        expect(typeQueryInput(Model, { orderBy: 'creatdAt', where: { title: 'x' } })).toEqual({
            where: { title: 'x' },
        });
        expect(typeQueryInput(Model, { orderBy: 'constructor' })).toEqual({});
        expect(typeQueryInput(Model, { orderBy: 'createdAt' })).toEqual({ orderBy: 'createdAt' });
    });
});
