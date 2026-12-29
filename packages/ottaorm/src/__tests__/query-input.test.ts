// What a request may ask of a model: no question about a hidden column, and every value read as its column's type.
// A plain stand-in for the model: the rules need only its column kinds. The real routes run the same code over
// SQLite in apps/otta-web (filter-value-types.test.ts, hidden-columns-in-queries.test.ts).

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { BaseModel, InvalidFilterError, UnknownFieldError } from '../base/BaseModel';
import {
    refuseHiddenFields,
    typeQueryInput,
    whereFields,
    withoutHiddenSort,
    type ColumnKind,
    type QueryInputModel,
} from '../crud/query-input';

const KINDS: Record<string, ColumnKind> = {
    title: 'text',
    createdAt: 'date',
    completed: 'boolean',
    position: 'number',
    settings: 'other',
    passwordHash: 'text',
};
const Model: QueryInputModel = {
    entity: 'todos',
    hasColumn: (field) => Object.prototype.hasOwnProperty.call(KINDS, field),
    isHiddenField: (field) => field === 'passwordHash',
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

describe('a hidden column cannot be asked about', () => {
    it.each([
        ['a filter', { where: { passwordHash: { $startsWith: 'a' } } }],
        ['a filter inside groups', { where: { $or: [{ title: 'x' }, { $and: [{ passwordHash: 'x' }] }] } }],
        ['a lookup', { field: 'passwordHash', value: 'x' }],
        ['a uniqueness check', { uniqueField: 'passwordHash', uniqueValue: 'x' }],
    ])('refuses %s, as it refuses a field that does not exist', (_name, query) => {
        expect(() => refuseHiddenFields(Model, query)).toThrow(UnknownFieldError);
        expect(() => refuseHiddenFields(Model, query)).toThrow('it has no such field');
    });

    it('takes a sort on one out of the query, as a sort on a name that is no column', () => {
        const query = { orderBy: 'passwordHash', orderDirection: 'desc', where: { title: 'x' } };
        expect(() => refuseHiddenFields(Model, query)).not.toThrow();
        expect(withoutHiddenSort(Model, query)).toEqual({ orderDirection: 'desc', where: { title: 'x' } });
        const fine = { orderBy: 'createdAt' };
        expect(withoutHiddenSort(Model, fine)).toBe(fine);
    });

    it('lets every other query through', () => {
        expect(() =>
            refuseHiddenFields(Model, { where: { title: 'x', $and: [{ completed: true }] }, orderBy: 'createdAt' }),
        ).not.toThrow();
        expect(() => refuseHiddenFields(Model, undefined)).not.toThrow();
    });

    it('names every field of a filter, at any depth', () => {
        expect([...whereFields({ a: 1, $or: [{ b: 1 }, { $and: [{ c: { $gt: 1 } }] }] })].sort()).toEqual([
            'a',
            'b',
            'c',
        ]);
    });
});

describe('what a real model says about its columns', () => {
    class Thing extends BaseModel {
        static entity = 'qi_things';
        static table = sqliteTable('qi_things', {
            id: text('id').primaryKey(),
            title: text('title'),
            secret: text('secret'),
            pin: text('pin'),
            done: integer('done', { mode: 'boolean' }),
            dueAt: integer('due_at'),
            seenAt: integer('seen_at'),
            count: integer('count'),
            tags: text('tags', { mode: 'json' }),
            notes: text('notes'),
        });
        protected static hidden = ['secret'];
        static casts = { dueAt: 'date' as const, notes: 'json' as const };
        protected static fields = {
            pin: { type: 'string' as const, formConfig: { fieldType: 'password' as const } },
            seenAt: { type: 'date' as const },
        };
    }

    it('hides what is in its hidden list, and a password field that is not', () => {
        expect(['secret', 'pin', 'title', 'nope'].map((field) => Thing.isHiddenField(field))).toEqual([
            true,
            true,
            false,
            false,
        ]);
    });

    it('reads the kind of a column from how it is stored, and from what the model says a number holds', () => {
        const kinds = Object.fromEntries(
            ['title', 'done', 'dueAt', 'seenAt', 'count', 'tags', 'notes', 'nope', 'constructor'].map((field) => [
                field,
                Thing.columnKind(field),
            ]),
        );
        expect(kinds).toEqual({
            title: 'text',
            done: 'boolean',
            // A cast, or the field's own type, says that this number is a date
            dueAt: 'date',
            seenAt: 'date',
            count: 'number',
            tags: 'other',
            notes: 'other',
            nope: null,
            constructor: null,
        });
    });

    it('is what the two rules ask', () => {
        expect(() => refuseHiddenFields(Thing, { where: { pin: '1234' } })).toThrow(UnknownFieldError);
        expect(typeQueryInput(Thing, { where: { seenAt: { $gte: '2026-01-01' }, done: 'false' } })).toEqual({
            where: { seenAt: { $gte: Date.UTC(2026, 0, 1) }, done: false },
        });
    });
});
