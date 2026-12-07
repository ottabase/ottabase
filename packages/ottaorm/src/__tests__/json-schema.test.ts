import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { fieldsToJsonSchema, visibleFieldNames } from '../json-schema';
import { globalRLS } from '../rls/engine';

const notesTable = sqliteTable('notes', {
    id: text('id')
        .primaryKey()
        .$defaultFn(() => 'generated'),
    title: text('title').notNull(),
    body: text('body'),
    status: text('status', { enum: ['draft', 'done'] })
        .notNull()
        .default('draft'),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    dueAt: integer('due_at'),
    secret: text('secret'),
    pin: text('pin'),
    organizationId: text('organization_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: integer('created_at').notNull(),
});

class Note {
    static entity = 'json_schema_notes';
    static table = notesTable;
    static primaryKey = 'id';
    static casts = { dueAt: 'datetime' };
    protected static hidden = ['secret'];
    static getFields() {
        return {
            title: { uiConfig: { label: 'Title', description: 'Shown in lists' } },
            pin: { formConfig: { fieldType: 'password' } },
            body: {
                formConfig: {
                    fieldType: 'select',
                    options: [
                        { value: 'a', label: 'A' },
                        { id: 'b', name: 'B' },
                    ],
                },
            },
        } as never;
    }
}

globalRLS.register({
    model: 'json_schema_notes',
    policy: { level: 'tenant', field: 'organizationId' },
    contextFields: ['userId'],
});

describe('fieldsToJsonSchema', () => {
    it('describes what a reader receives: casts first, nullable columns allow null, hidden and password fields never', () => {
        expect(visibleFieldNames(Note)).not.toContain('secret');
        expect(visibleFieldNames(Note)).not.toContain('pin');
        const read = fieldsToJsonSchema(Note);
        expect(read.additionalProperties).toBeUndefined();
        expect(read.properties.title).toEqual({ type: 'string', description: 'Title. Shown in lists' });
        expect(read.properties.body).toEqual({ type: ['string', 'null'], enum: ['a', 'b', null] });
        expect(read.properties.status).toEqual({ type: 'string', enum: ['draft', 'done'] });
        expect(read.properties.pinned).toEqual({ type: 'boolean' });
        expect(read.properties.dueAt).toEqual({ type: ['string', 'number', 'null'], format: 'date-time' });
        expect(read.properties.secret).toBeUndefined();
        expect(read.properties.pin).toBeUndefined();
    });

    it('leaves the server and RLS-stamped columns out of writes, and requires only what a create must send', () => {
        const create = fieldsToJsonSchema(Note, 'create');
        expect(create.additionalProperties).toBe(false);
        expect(Object.keys(create.properties).sort()).toEqual(['body', 'dueAt', 'pinned', 'status', 'title']);
        expect(create.required).toEqual(['title']);
        const update = fieldsToJsonSchema(Note, 'update');
        expect(update.required).toBeUndefined();
        expect(update.properties.organizationId).toBeUndefined();
        expect(update.properties.userId).toBeUndefined();
    });
});
