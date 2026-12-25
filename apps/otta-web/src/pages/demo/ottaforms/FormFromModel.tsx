import { defineModelConfig, type ModelConfig } from '@ottabase/forms';
import { ModelForm } from '@ottabase/forms/react';
import { Switch, ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import { Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Stage, StageControl } from '../Stage';

type FormFields = ModelConfig['fields'];

const kind = (name: string) => ({ id: name.toLowerCase(), name });
const required = (label: string) => ({ rules: 'required', messages: { required: `Give it ${label}` } });

/** What a library might want to know of a book, each as the model would write it. */
const FIELDS = {
    title: {
        type: 'string',
        editable: true,
        formConfig: { visible: true, fieldType: 'input' },
        validation: required('a title'),
    },
    author: {
        type: 'string',
        editable: true,
        formConfig: { visible: true, fieldType: 'input' },
    },
    genre: {
        type: 'string',
        editable: true,
        formConfig: {
            visible: true,
            fieldType: 'select',
            options: [kind('Novel'), kind('Poetry'), kind('Essays'), kind('Memoir')],
        },
    },
    pages: {
        type: 'number',
        editable: true,
        formConfig: { visible: true, fieldType: 'number' },
    },
    published: {
        type: 'date',
        editable: true,
        formConfig: { visible: true, fieldType: 'date' },
    },
    summary: {
        type: 'string',
        editable: true,
        uiConfig: { description: 'Two or three lines, for the shelf card.' },
        formConfig: { visible: true, fieldType: 'textarea' },
    },
    website: {
        type: 'string',
        editable: true,
        formConfig: { visible: true, fieldType: 'url' },
    },
    lendable: {
        type: 'boolean',
        editable: true,
        uiConfig: { label: 'Can be borrowed' },
        formConfig: { visible: true, fieldType: 'boolean' },
    },
} satisfies FormFields;
type FieldName = keyof typeof FIELDS;
const NAMES = Object.keys(FIELDS) as FieldName[];

const STORED = {
    id: 'b-104',
    title: 'War and Peace',
    author: 'Leo Tolstoy',
    genre: 'novel',
    pages: 1225,
    published: '1869-12-12',
    summary: 'First there is a war, then there is peace. Lend it out for the whole winter.',
    website: 'https://example.com/war-and-peace',
    lendable: true,
};

/** Leaves out what says nothing, and puts each field on as few lines as it reads well on. */
const asCode = (names: FieldName[], grouped: boolean) =>
    [
        'const books = defineModelConfig({',
        "    entity: 'books',",
        '    fields: {',
        ...names.map((name) => {
            const { type, formConfig } = FIELDS[name];
            const rules = name === 'title' ? ", validation: { rules: 'required' }" : '';
            return `        ${name}: { type: '${type}', editable: true, formConfig: { fieldType: '${formConfig.fieldType}' }${rules} },`;
        }),
        '    },',
        ...(grouped
            ? [
                  '    groups: [',
                  "        { title: 'The book', fields: ['title', 'author', 'genre', 'summary'] },",
                  "        { title: 'The copy', fields: ['pages', 'published', 'website', 'lendable'] },",
                  '    ],',
              ]
            : []),
        '});',
        '',
        '<ModelForm config={books} mode="create" onSubmit={save} />',
    ].join('\n');

/** The model on the left, the form it makes on the right: put a field in and the form has it. */
export function FormFromModel() {
    const [names, setNames] = useState<FieldName[]>(['title', 'author', 'genre', 'pages', 'summary']);
    const [mode, setMode] = useState<'create' | 'edit'>('create');
    const [grouped, setGrouped] = useState(false);
    const [saved, setSaved] = useState<Record<string, unknown> | null>(null);
    const [round, setRound] = useState(0);
    const [dirty, setDirty] = useState(false);

    const config = useMemo(
        () =>
            defineModelConfig({
                entity: 'books',
                displayName: 'Book',
                fields: Object.fromEntries(names.map((name) => [name, FIELDS[name]])) as FormFields,
                groups: grouped
                    ? [
                          { title: 'The book', fields: ['title', 'author', 'genre', 'summary'] },
                          { title: 'The copy', fields: ['pages', 'published', 'website', 'lendable'] },
                      ]
                    : undefined,
            }),
        [names, grouped],
    );
    // In the order of the model, wherever it was put back
    const toggle = (name: FieldName) =>
        setNames((now) => NAMES.filter((one) => (one === name ? !now.includes(name) : now.includes(one))));

    return (
        <Stage
            title="A model goes in, a form comes out"
            description="Put a field in the model, or take one out. The form follows, down to the kind of control and the room it needs."
            bleed
            className="bg-card"
            code={asCode(names, grouped)}
            controls={
                <>
                    <StageControl label="For">
                        <ToggleGroup
                            type="single"
                            value={mode}
                            onValueChange={(next) => next && setMode(next as typeof mode)}
                            aria-label="For"
                        >
                            <ToggleGroupItem value="create">A new book</ToggleGroupItem>
                            <ToggleGroupItem value="edit">One on the shelf</ToggleGroupItem>
                        </ToggleGroup>
                    </StageControl>
                    <StageControl label="In parts" htmlFor="forms-grouped">
                        <Switch id="forms-grouped" checked={grouped} onCheckedChange={setGrouped} />
                    </StageControl>
                    {saved && (
                        <span
                            className="ml-auto max-w-full truncate font-mono text-[0.8125rem] text-success-text"
                            role="status"
                        >
                            onSubmit({JSON.stringify(saved)})
                        </span>
                    )}
                </>
            }
        >
            <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)]">
                <div
                    data-brand-scope="terminal"
                    className="flex flex-col bg-background py-3 font-mono text-[0.8125rem] text-foreground"
                >
                    <p className="px-4 pb-2 text-muted-foreground">class Book</p>
                    <ul>
                        {NAMES.map((name) => {
                            const on = names.includes(name);
                            const last = on && names.length === 1;
                            return (
                                <li key={name}>
                                    <button
                                        type="button"
                                        aria-pressed={on}
                                        disabled={last}
                                        aria-label={on ? `Take ${name} out` : `Put ${name} in`}
                                        onClick={() => toggle(name)}
                                        className="group flex h-9 w-full items-center gap-3 px-4 text-left transition-colors duration-fast ease-theme -outline-offset-2 hover:bg-muted disabled:pointer-events-none"
                                    >
                                        <span
                                            className={cn(
                                                'flex-1 transition-colors duration-normal',
                                                on
                                                    ? 'text-foreground'
                                                    : 'text-muted-foreground line-through decoration-input',
                                            )}
                                        >
                                            {name}
                                        </span>
                                        <span className="text-muted-foreground group-hover:hidden group-focus-visible:hidden">
                                            {FIELDS[name].formConfig.fieldType === 'input'
                                                ? 'text'
                                                : FIELDS[name].formConfig.fieldType}
                                        </span>
                                        <span className="hidden size-4 group-hover:block group-focus-visible:block">
                                            {on ? <X className="size-4" /> : <Plus className="size-4" />}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
                <div className="min-w-0 border-t p-5 sm:p-8 lg:border-l lg:border-t-0">
                    <ModelForm
                        // A new round is an empty form; another mode is another form
                        key={`${mode}-${round}`}
                        config={config}
                        mode={mode}
                        hideHeader
                        initialData={mode === 'edit' ? STORED : undefined}
                        onDirtyChange={setDirty}
                        onSubmit={async (data) => {
                            await new Promise((resolve) => setTimeout(resolve, 500));
                            setSaved(data);
                            if (mode === 'create') setRound((n) => n + 1);
                        }}
                    />
                    {mode === 'edit' && !dirty && (
                        <p className="pt-6 text-sm text-muted-foreground">
                            Change something and the save bar comes up, saying what changed. Ctrl or Cmd with S saves
                            too.
                        </p>
                    )}
                </div>
            </div>
        </Stage>
    );
}
