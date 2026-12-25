import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OttaQueryProvider } from '@ottabase/ottaorm/client';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ModelForm } from '../components/ModelForm';
import { ModelTable } from '../components/ModelTable';
import type { ModelConfig } from '../types';
import { defineModelConfig } from '../utils/modelConfig';
import { humanize, isShortField, saysMore, sectionsOf, type FieldEntry } from '../utils/fieldLayout';

type Field = ModelConfig['fields'][string];
const text: Field = { type: 'string', editable: true, formConfig: { visible: true, fieldType: 'input' } };
const flag: Field = { type: 'boolean', editable: true, formConfig: { visible: true, fieldType: 'boolean' } };
const json: Field = { type: 'json', editable: true, formConfig: { visible: true, fieldType: 'json' } };
const entries = (fields: Record<string, Field>): FieldEntry[] =>
    Object.entries(fields).map(([key, field], order) => ({ key, field, order }));

const show = (ui: ReactElement, apiClient = vi.fn()) =>
    render(
        <OttaQueryProvider
            apiClient={apiClient}
            visibilityScope={{ appId: 'test', organizationId: null, principalId: null }}
        >
            {ui}
        </OttaQueryProvider>,
    );

describe('field layout', () => {
    it('writes a key as a person would', () => {
        expect(['authorName', 'sort_order', 'heroImageUrl', 'id'].map(humanize)).toEqual([
            'Author name',
            'Sort order',
            'Hero image URL',
            'ID',
        ]);
    });

    it('drops a note that only repeats the label', () => {
        expect(saysMore('Name', 'Category name')).toBe(false);
        expect(saysMore('Name', 'Shown in the menu, so keep it short')).toBe(true);
        expect(saysMore('Name', undefined)).toBe(false);
    });

    it('knows a short answer from a long one', () => {
        expect(isShortField(flag)).toBe(true);
        expect(isShortField(text)).toBe(false);
    });

    it('keeps a short form whole and divides a long one by kind', () => {
        expect(sectionsOf(entries({ a: text, b: flag })).map((section) => section.title)).toEqual(['']);
        const long = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`t${i}`, text]));
        const sections = sectionsOf(entries({ data: json, ...long, on: flag }));
        expect(sections.map(({ title, fields }) => [title, fields.length])).toEqual([
            ['Content', 8],
            ['Settings', 1],
            ['Structured data', 1],
        ]);
    });

    it("follows the model's own groups and loses no field", () => {
        const sections = sectionsOf(entries({ a: text, b: flag, c: json }), [
            { title: 'First', fields: ['b', 'gone'] },
            { title: 'Nothing here', fields: ['gone'] },
        ]);
        expect(sections.map(({ title, fields }) => [title, fields.map((entry) => entry.key)])).toEqual([
            ['First', ['b']],
            ['More', ['a', 'c']],
        ]);
    });
});

/** The bar is there from the start and out of reach until there is something in it. */
const saveBar = () => document.querySelector<HTMLElement>('[data-slot="save-bar"]')!;

describe('ModelForm', () => {
    const config = defineModelConfig({
        entity: 'books',
        fields: {
            title: { ...text, validation: { rules: 'required', messages: { required: 'Give it a title' } } },
            author: text,
        },
        groups: [
            { title: 'The book', fields: ['title'] },
            { title: 'Who wrote it', fields: ['author'] },
        ],
    });
    const stored = { title: 'The Ferry', author: 'Lani' };

    it('heads its parts with the names the model gives them', () => {
        show(<ModelForm config={config} mode="create" onSubmit={vi.fn()} />);
        expect(screen.getByRole('heading', { name: 'The book' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Who wrote it' })).toBeInTheDocument();
    });

    it('does not ask for what nobody may set, new or stored', () => {
        const config = defineModelConfig({
            entity: 'notes',
            fields: {
                id: { type: 'id', primaryKey: true, editable: false },
                body: { ...text, uiConfig: { label: 'Body' } },
                createdAt: { type: 'date', editable: false, uiConfig: { label: 'Created' } },
            },
        });
        const { unmount } = show(<ModelForm config={config} mode="create" onSubmit={vi.fn()} />);
        expect(screen.getByLabelText('Body')).toBeInTheDocument();
        expect(screen.queryByLabelText('Created')).toBeNull();
        unmount();
        show(<ModelForm config={config} mode="edit" initialData={{ id: '1', body: 'Hi' }} onSubmit={vi.fn()} />);
        expect(screen.queryByLabelText('Created')).toBeNull();
    });

    it('offers to save only what changed, says what that is, and can take it back', () => {
        const onDirtyChange = vi.fn();
        show(
            <ModelForm
                config={config}
                mode="edit"
                initialData={stored}
                onSubmit={vi.fn()}
                onDirtyChange={onDirtyChange}
            />,
        );
        expect(saveBar()).toHaveAttribute('inert');

        const author = screen.getByRole('textbox', { name: /Author/ });
        fireEvent.change(author, { target: { value: 'Lani Kealoha' } });
        expect(saveBar()).not.toHaveAttribute('inert');
        expect(saveBar()).toHaveTextContent('Not saved yet: Author');
        expect(onDirtyChange).toHaveBeenLastCalledWith(true);

        fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
        expect(author).toHaveValue('Lani');
        expect(saveBar()).toHaveAttribute('inert');
        expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    });

    it('hears Enter once something has changed: a form with no submit button of its own would not', () => {
        show(<ModelForm config={config} mode="edit" initialData={stored} onSubmit={vi.fn()} />);
        const submit = document.querySelector<HTMLButtonElement>('form button[type="submit"]')!;
        expect(submit).toBeDisabled();
        fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Another' } });
        expect(submit).toBeEnabled();
    });

    it('saves with Ctrl+S', async () => {
        const onSubmit = vi.fn().mockResolvedValue(undefined);
        show(<ModelForm config={config} mode="edit" initialData={stored} onSubmit={onSubmit} />);
        const title = screen.getByRole('textbox', { name: /Title/ });
        fireEvent.change(title, { target: { value: 'The Ferry at Dusk' } });
        fireEvent.keyDown(title, { key: 's', ctrlKey: true });
        await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
        expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: 'The Ferry at Dusk' });
    });

    it('stays put on a mistake: the words by the field, the cursor in it, nothing sent', async () => {
        const onSubmit = vi.fn();
        show(<ModelForm config={config} mode="edit" initialData={stored} onSubmit={onSubmit} />);
        const title = screen.getByRole('textbox', { name: /Title/ });
        fireEvent.change(title, { target: { value: '' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
        });
        expect(title).toHaveAttribute('aria-invalid', 'true');
        await waitFor(() => expect(title).toHaveFocus());
        expect(onSubmit).not.toHaveBeenCalled();
    });
});

describe('ModelTable', () => {
    const config = defineModelConfig({
        entity: 'books',
        fields: {
            id: { type: 'id', primaryKey: true },
            title: { type: 'string', sortable: true },
            pages: { type: 'number' },
            genre: { type: 'string', formConfig: { options: [{ id: 'novel', name: 'Novel' }] } },
            lent: { type: 'boolean' },
        },
    });

    it('is read by the name of the thing, with the id under View and values as words', () => {
        const id = '0723a5dd-d73e-4c54-a0ad-0d91e52a90eb';
        render(
            <ModelTable config={config} data={[{ id, title: 'The Ferry', pages: 312, genre: 'novel', lent: true }]} />,
        );
        const heads = screen.getAllByRole('columnheader').map((head) => head.textContent);
        expect(heads).toEqual(['Title', 'Pages', 'Genre', 'Lent']);
        const row = screen.getAllByRole('row')[1];
        expect(within(row).getByText('Novel')).toBeInTheDocument();
        expect(within(row).getByText('Yes')).toBeInTheDocument();
        expect(screen.queryByText(id)).toBeNull();
    });
});
