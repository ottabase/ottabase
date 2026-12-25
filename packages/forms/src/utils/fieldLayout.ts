// ============================================================
// @ottabase/forms - Field layout
// ============================================================
// How wide a field is and what it stands with, read from its type.
// No React in here: the root entry exports none of the UI.
// ============================================================

import type { FieldGroupConfig, ModelFieldDescriptor } from '../types';

export interface FieldEntry {
    key: string;
    field: ModelFieldDescriptor;
    order: number;
}

export interface FieldSection extends Pick<FieldGroupConfig, 'title' | 'description'> {
    fields: FieldEntry[];
}

/** `authorName` and `author_name` as a person writes it: "Author name". */
export function humanize(name: string): string {
    const words = name
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b(id|url|ip|seo|api)\b/g, (word) => word.toUpperCase());
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export function singularize(str: string): string {
    if (str.endsWith('ies')) return str.slice(0, -3) + 'y';
    if (str.endsWith('s')) return str.slice(0, -1);
    return str;
}

export function fieldLabel(key: string, field: ModelFieldDescriptor | undefined): string {
    if (field?.uiConfig?.label) return field.uiConfig.label;
    // `updatedAt` stands beside a time already: "Updated"
    return humanize(key.replace(/(?<=ed)(At|_at)$/, ''));
}

/** The input a field gets: what `formConfig.fieldType` says, else what its data type calls for. */
export function fieldTypeOf(field: ModelFieldDescriptor): string {
    if (field.formConfig?.fieldType) return field.formConfig.fieldType;
    switch (field.type) {
        case 'boolean':
            return 'boolean';
        case 'number':
        case 'integer':
        case 'float':
            return 'number';
        case 'date':
            return 'date';
        case 'datetime':
            return 'datetime';
        case 'json':
            return 'json';
        case 'array':
            return 'multiselect';
        case 'id':
            return field.primaryKey ? 'readonly' : 'input';
        default:
            return 'input';
    }
}

/** Does a note tell the reader anything the label did not? "Category name" under "Name" does not. */
export function saysMore(label: string, note: string | undefined): boolean {
    if (!note) return false;
    const words = (text: string) => text.trim().split(/\s+/).length;
    return !(note.toLowerCase().includes(label.toLowerCase()) && words(note) <= words(label) + 2);
}

const SHORT = new Set(['number', 'date', 'datetime', 'time', 'tel', 'select', 'boolean', 'readonly']);

/** A short answer shares its line with the next short one; anything a person writes at length has the line to itself. */
export function isShortField(field: ModelFieldDescriptor): boolean {
    return SHORT.has(fieldTypeOf(field)) || isNumeric(field);
}

export function isNumeric(field: ModelFieldDescriptor | undefined): boolean {
    return field?.type === 'number' || field?.type === 'integer' || field?.type === 'float';
}

/** Fields the system fills in: worth seeing, never the point of the record. */
const SYSTEM_KEYS = new Set(['createdAt', 'updatedAt', 'deletedAt', 'appId', 'organizationId']);
export function isSystemField(key: string, field: ModelFieldDescriptor | undefined): boolean {
    return Boolean(field?.primaryKey) || field?.type === 'id' || SYSTEM_KEYS.has(key);
}

const SETTINGS = new Set(['select', 'multiselect', 'boolean', 'number', 'date', 'datetime', 'time']);
/** From this many fields on, a form with no groups of its own is divided by kind. */
const LONG_FORM = 10;

/**
 * The parts of a form. The model's own groups when it names them (fields left out come last, under "More"); otherwise a
 * long form is divided into what a person writes, what they set, and structured data, and a short one stays whole.
 */
export function sectionsOf(fields: FieldEntry[], groups?: FieldGroupConfig[]): FieldSection[] {
    if (groups?.length) {
        const left = new Map(fields.map((entry) => [entry.key, entry]));
        const sections: FieldSection[] = [];
        for (const group of groups) {
            const members = group.fields.flatMap((key) => left.get(key) ?? []);
            members.forEach((entry) => left.delete(entry.key));
            if (members.length) {
                sections.push({ title: group.title, description: group.description, fields: members });
            }
        }
        if (left.size) sections.push({ title: 'More', fields: [...left.values()] });
        return sections;
    }
    if (fields.length < LONG_FORM) return [{ title: '', fields }];
    const kind = ({ field }: FieldEntry) => {
        const type = fieldTypeOf(field);
        return type === 'json' ? 2 : SETTINGS.has(type) ? 1 : 0;
    };
    return ['Content', 'Settings', 'Structured data']
        .map((title, index) => ({ title, fields: fields.filter((entry) => kind(entry) === index) }))
        .filter((section) => section.fields.length > 0);
}
