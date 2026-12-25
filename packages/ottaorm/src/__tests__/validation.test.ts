import { describe, expect, it } from 'vitest';
import type { ModelFieldDescriptor } from '../base/AbstractBaseModel';
import { Organization } from '../models/Organization';
import { buildZodSchema, validateField, validateWithSchema } from '../validation';

describe('alpha_dash', () => {
    const slug: ModelFieldDescriptor = {
        type: 'string',
        validation: {
            rules: 'required|alpha_dash|max:10',
            messages: { required: 'Give it a slug', alpha_dash: 'Only letters, numbers, dashes and underscores' },
        },
    };

    it('refuses anything else, in the words of the model', () => {
        for (const value of ['two words', 'a/b', 'a.b', 'é', 'a?b']) {
            expect(validateField(slug, value), value).toBe('Only letters, numbers, dashes and underscores');
        }
        for (const value of ['ok', 'Ok-2_b', '-']) expect(validateField(slug, value), value).toBeNull();
    });

    it('says only that it is required when it is empty', () => {
        expect(validateField(slug, '')).toBe('Give it a slug');
        expect(validateField({ type: 'string', validation: { rules: 'alpha_dash' } }, '')).toBeNull();
    });

    it("is enforced on an organization's slug", () => {
        const check = (value: string) =>
            validateWithSchema(Organization.getZodSchema('create'), { name: 'Kiln', slug: value, ownerId: 'u1' }).errors
                .slug;
        expect(check('kiln & crumb')).toBe('Slug can only contain letters, numbers, dashes and underscores');
        expect(check('kiln-crumb')).toBeUndefined();
    });
});

describe('a file field', () => {
    const fields = {
        doc: {
            type: 'string' as const,
            editable: true,
            formConfig: { fieldType: 'file' as const },
            validation: { rules: 'required|url|max:12', messages: { required: 'Choose a file' } },
        },
        title: { type: 'string' as const, editable: true },
    };
    const file = new File(['x'], 'a-rather-long-name.pdf', { type: 'application/pdf' });

    it('holds the chosen File in a form, whatever the rules say about the text it becomes', () => {
        expect(validateField(fields.doc, file, { acceptFiles: true })).toBeNull();
        const parsed = buildZodSchema(fields, 'create', undefined, { acceptFiles: true }).safeParse({ doc: file });
        expect(parsed.success && parsed.data.doc).toBe(file);
    });

    it('is still checked as text, and still required', () => {
        expect(validateField(fields.doc, 'not a url', { acceptFiles: true })).toBe('Invalid URL format');
        for (const nothing of ['', null, undefined]) {
            expect(validateField(fields.doc, nothing, { acceptFiles: true })).not.toBeNull();
        }
        expect(validateField(fields.doc, null, { acceptFiles: true })).toBe('Choose a file');
    });

    it('takes no File on the server, and none in a field for text', () => {
        expect(validateField(fields.doc, file)).not.toBeNull();
        expect(buildZodSchema(fields).safeParse({ doc: file }).success).toBe(false);
        expect(validateField(fields.title, file, { acceptFiles: true })).not.toBeNull();
    });
});

describe('in', () => {
    const role = { type: 'string' as const, validation: { rules: 'required|in:owner,admin,member' } };

    it('takes one of the listed values and names them when it refuses another', () => {
        expect(validateField(role, 'admin')).toBeNull();
        expect(validateField(role, 'root')).toBe('Must be one of: owner, admin, member');
    });

    it('leaves an empty value to `required`', () => {
        expect(validateField(role, '')).toBe('This field is required');
        expect(validateField({ type: 'string', validation: { rules: 'in:a,b' } }, '')).toBeNull();
    });
});

describe('a required text that is missing', () => {
    const name = {
        type: 'string' as const,
        validation: { rules: 'required|min:2|email', messages: { required: 'Give it a name' } },
    };

    it('says so in the words of the model, whether it is null or not there', () => {
        for (const nothing of [null, undefined]) expect(validateField(name, nothing)).toBe('Give it a name');
        expect(validateField({ type: 'string', validation: { rules: 'required' } }, null)).toBe(
            'This field is required',
        );
    });

    it('keeps the words of the other rules, and the type message for a value of the wrong type', () => {
        expect(validateField(name, 'x@')).toBe('Invalid email format');
        expect(validateField(name, 'a')).not.toBe('Give it a name');
        expect(validateField(name, 12)).toMatch(/Expected string/);
    });
});
