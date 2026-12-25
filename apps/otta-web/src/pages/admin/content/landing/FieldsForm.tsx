// Renders an editing form from @ottabase/ottalanding field descriptors: the same
// descriptors that type and validate the content, so form, types and validation can't drift.

import type { Fields, ListField, ScalarField } from '@ottabase/ottalanding';
import {
    Button,
    ConfirmDialog,
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldLabel,
    Input,
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    NativeSelect,
    NativeSelectOption,
    Switch,
    Textarea,
} from '@ottabase/ui';
import type { FileSource } from '@ottabase/utils/media';
import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { createContext, useContext, useId, useState } from 'react';
import { ImageField } from './ImageField';

type Value = Record<string, unknown>;

/** The class a full-width control spans the form with: none in a one-column form (a span there would add a column). */
const FullWidth = createContext('sm:col-span-2');
export type FieldErrors = Record<string, string[] | undefined>;

type FieldsFormProps = {
    fields: Fields;
    value: Value;
    onChange: (next: Value) => void;
    /** Server/Zod errors keyed by dotted path, e.g. `sections.2.data.items.0.title`. */
    errors?: FieldErrors;
    /** Prefix of this form's keys within `errors`. */
    path?: string;
    /** Render only these keys, in this order (for splitting one record across panels). */
    only?: string[];
    omit?: string[];
    /** Per-key placeholders that override the descriptor's, e.g. the value an empty field falls back to. */
    placeholders?: Record<string, string | undefined>;
    /** One column for narrow areas; two (the default) lets short fields pair up. */
    columns?: 1 | 2;
};

export function FieldsForm({
    fields,
    value,
    onChange,
    errors = {},
    path = '',
    only,
    omit = [],
    placeholders = {},
    columns = 2,
}: FieldsFormProps) {
    const id = useId();
    const set = (key: string, next: unknown) => onChange({ ...value, [key]: next });
    const keys = (only ?? Object.keys(fields)).filter((key) => fields[key] && !omit.includes(key));
    const full = columns === 2 ? 'sm:col-span-2' : '';
    return (
        <FullWidth.Provider value={full}>
            <div className={`grid items-start gap-x-4 gap-y-6 ${columns === 2 ? 'sm:grid-cols-2' : ''}`}>
                {keys.map((key) => {
                    const field = fields[key];
                    if (field.kind === 'list') {
                        return (
                            <ListEditor
                                key={key}
                                field={field}
                                items={(value[key] as Value[] | undefined) ?? []}
                                onChange={(items) => set(key, items)}
                                errors={errors}
                                path={`${path}${key}`}
                            />
                        );
                    }
                    if (field.kind === 'group') {
                        return (
                            <fieldset key={key} className={`min-w-0 ${full}`}>
                                <legend className="mb-3 text-sm font-medium">{field.label}</legend>
                                <FieldsForm
                                    fields={field.fields}
                                    value={(value[key] as Value | undefined) ?? {}}
                                    onChange={(next) => set(key, next)}
                                    errors={errors}
                                    path={`${path}${key}.`}
                                />
                            </fieldset>
                        );
                    }
                    return (
                        <ScalarInput
                            key={key}
                            id={`${id}-${key}`}
                            field={placeholders[key] ? { ...field, placeholder: placeholders[key] } : field}
                            value={value[key]}
                            onChange={(next, alt) => {
                                // A picked image brings its library description; use it if none was written yet.
                                const altKey = field.kind === 'image' ? field.altKey : undefined;
                                onChange({
                                    ...value,
                                    [key]: next,
                                    ...(altKey && alt && !value[altKey] ? { [altKey]: alt } : {}),
                                });
                            }}
                            error={errors[`${path}${key}`]?.[0]}
                        />
                    );
                })}
            </div>
        </FullWidth.Provider>
    );
}

const HEX = /^#[0-9a-f]{6}$/i;

function ScalarInput({
    id,
    field,
    value,
    onChange,
    error,
}: {
    id: string;
    field: ScalarField;
    value: unknown;
    onChange: (next: unknown, alt?: string) => void;
    error?: string;
}) {
    const full = useContext(FullWidth);
    const wide = field.kind === 'textarea' || field.kind === 'lines' || field.kind === 'image';
    const describedBy = error ? `${id}-error` : field.help ? `${id}-help` : undefined;
    const required = 'required' in field && field.required ? true : undefined;
    const common = {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
        'aria-required': required,
    };

    if (field.kind === 'boolean') {
        return (
            <Field orientation="horizontal" className={full}>
                <FieldContent>
                    <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
                    {field.help && <FieldDescription id={`${id}-help`}>{field.help}</FieldDescription>}
                </FieldContent>
                <Switch {...common} checked={Boolean(value)} onCheckedChange={onChange} />
            </Field>
        );
    }

    let control;
    if (field.kind === 'image') {
        control = (
            <ImageField {...common} label={field.label} value={value as FileSource | undefined} onChange={onChange} />
        );
    } else if (field.kind === 'color') {
        const hex = (value as string) ?? '';
        // An empty color means "the theme's own": show that color, not an arbitrary black.
        const shown = HEX.test(hex)
            ? hex
            : field.placeholder && HEX.test(field.placeholder)
              ? field.placeholder
              : '#888888';
        control = (
            <InputGroup className="max-w-60">
                <InputGroupAddon>
                    {/* The swatch is the native picker, wearing the color it holds. */}
                    <span
                        className="relative size-5 rounded-sm border border-input has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
                        style={{ backgroundColor: shown }}
                    >
                        <input
                            type="color"
                            aria-label={`${field.label} picker`}
                            value={shown}
                            onChange={(e) => onChange(e.target.value)}
                            className="absolute -inset-1.5 size-8 cursor-pointer opacity-0"
                        />
                    </span>
                </InputGroupAddon>
                <InputGroupInput
                    {...common}
                    className="font-mono text-sm"
                    placeholder={`${shown}, the theme’s`}
                    value={hex}
                    onChange={(e) => onChange(e.target.value)}
                />
                {hex && (
                    <InputGroupAddon align="inline-end">
                        <InputGroupButton onClick={() => onChange('')}>Reset</InputGroupButton>
                    </InputGroupAddon>
                )}
            </InputGroup>
        );
    } else if (field.kind === 'textarea' || field.kind === 'lines') {
        control = (
            <Textarea
                {...common}
                rows={field.kind === 'lines' ? 4 : 3}
                // Grows with the text where the browser can, so a long answer is read whole.
                className="field-sizing-content max-h-80"
                placeholder={field.placeholder}
                value={
                    field.kind === 'lines'
                        ? ((value as string[] | undefined) ?? []).join('\n')
                        : ((value as string) ?? '')
                }
                onChange={(e) => onChange(field.kind === 'lines' ? e.target.value.split('\n') : e.target.value)}
            />
        );
    } else if (field.kind === 'select') {
        control = (
            <NativeSelect {...common} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}>
                {field.options.map((o) => (
                    <NativeSelectOption key={o.value} value={o.value}>
                        {o.label}
                    </NativeSelectOption>
                ))}
            </NativeSelect>
        );
    } else {
        control = (
            <Input
                {...common}
                type={field.kind === 'email' ? 'email' : undefined}
                inputMode={field.kind === 'url' ? 'url' : field.kind === 'email' ? 'email' : undefined}
                placeholder={field.placeholder}
                value={(value as string) ?? ''}
                onChange={(e) => onChange(e.target.value)}
            />
        );
    }

    return (
        <Field className={`gap-2 ${wide ? full : ''}`} data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
            {control}
            {/* The error takes the help text's line, so nothing below it moves. */}
            {error ? (
                <FieldError id={`${id}-error`}>{error}</FieldError>
            ) : (
                field.help && <FieldDescription id={`${id}-help`}>{field.help}</FieldDescription>
            )}
        </Field>
    );
}

// ── Lists ────────────────────────────────────────────────────────────────────

type ListProps = {
    field: ListField;
    items: Value[];
    onChange: (items: Value[]) => void;
    errors: FieldErrors;
    path: string;
};

/** Short, single-line fields (links: label + address) edit best as one compact row per item. */
const isRowList = (field: ListField) =>
    Object.values(field.fields).every((f) => f.kind === 'text' || f.kind === 'url' || f.kind === 'email');

/** Whether anything was put into it: an empty item goes without a question. */
const hasContent = (value: Value) =>
    Object.values(value).some((v) => (Array.isArray(v) ? v.some(Boolean) : v !== '' && v !== undefined && v !== false));

function ListEditor(props: ListProps) {
    const { field, items, onChange, errors, path } = props;
    const full = useContext(FullWidth);
    // Expanded rich items, by index (moves and removals keep it in step).
    const [open, setOpen] = useState<boolean[]>([]);
    const [removing, setRemoving] = useState<number | null>(null);
    const move = (from: number, to: number) => {
        const reorder = <T,>(list: T[]) => {
            const next = [...list];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            return next;
        };
        onChange(reorder(items));
        setOpen((o) => reorder(items.map((_, i) => Boolean(o[i]))));
    };
    const remove = (i: number) => {
        onChange(items.filter((_, j) => j !== i));
        setOpen((o) => o.filter((_, j) => j !== i));
    };
    const add = () => {
        onChange([...items, {}]);
        setOpen((o) => [...items.map((_, i) => Boolean(o[i])), true]);
    };
    const item = field.itemLabel.toLowerCase();
    const listError = errors[path]?.[0];
    const rowErrors = (i: number) =>
        Object.entries(errors)
            .filter(([k]) => k.startsWith(`${path}.${i}.`))
            .flatMap(([, v]) => v ?? []);

    const actions = (i: number) => (
        <div className="flex shrink-0 items-center justify-end">
            <IconAction label={`Move ${item} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                <ArrowUp />
            </IconAction>
            <IconAction
                label={`Move ${item} ${i + 1} down`}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
            >
                <ArrowDown />
            </IconAction>
            <IconAction
                label={`Remove ${item} ${i + 1}`}
                destructive
                onClick={() => (hasContent(items[i]) ? setRemoving(i) : remove(i))}
            >
                <Trash2 />
            </IconAction>
        </div>
    );

    const subFields = Object.entries(field.fields);
    return (
        <fieldset className={`min-w-0 ${full}`}>
            <legend className="mb-2 text-sm font-medium">{field.label}</legend>
            {field.help && <p className="-mt-1 mb-2 text-xs text-muted-foreground">{field.help}</p>}

            {isRowList(field) ? (
                // One grid template for the headings and every row, so columns line up exactly:
                // the first field (a label) narrower than the rest, then the row's actions.
                <div
                    className="grid gap-2"
                    style={{ '--cols': `2fr ${'3fr '.repeat(subFields.length - 1)}6rem` } as React.CSSProperties}
                >
                    {items.length > 0 && full && (
                        <div className="hidden gap-2 text-xs text-muted-foreground sm:grid sm:[grid-template-columns:var(--cols)]">
                            {subFields.map(([k, f]) => (
                                <span key={k}>{f.label}</span>
                            ))}
                        </div>
                    )}
                    {items.map((value, i) => {
                        const problems = rowErrors(i);
                        return (
                            <div key={i} className="grid gap-1.5">
                                <div
                                    className={`grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border p-2 ${full ? 'sm:items-center sm:border-0 sm:p-0 sm:[grid-template-columns:var(--cols)]' : ''}`}
                                >
                                    {subFields.map(([k, f], at) => {
                                        const error = errors[`${path}.${i}.${k}`]?.[0];
                                        return (
                                            <Input
                                                key={k}
                                                aria-label={`${field.itemLabel} ${i + 1} ${f.label.toLowerCase()}`}
                                                aria-invalid={error ? true : undefined}
                                                aria-required={'required' in f && f.required ? true : undefined}
                                                // The first shares its line with the row's actions; the rest take a line each.
                                                className={`min-w-0 ${at ? 'col-span-2' : 'col-start-1 row-start-1'} ${full ? 'sm:col-auto sm:row-auto' : ''}`}
                                                inputMode={f.kind === 'url' ? 'url' : undefined}
                                                placeholder={f.placeholder ?? f.label}
                                                value={(value[k] as string) ?? ''}
                                                onChange={(e) =>
                                                    onChange(
                                                        items.map((it, j) =>
                                                            j === i ? { ...it, [k]: e.target.value } : it,
                                                        ),
                                                    )
                                                }
                                            />
                                        );
                                    })}
                                    <div className={`col-start-2 row-start-1 ${full ? 'sm:col-auto sm:row-auto' : ''}`}>
                                        {actions(i)}
                                    </div>
                                </div>
                                {problems.length > 0 && (
                                    <p className="text-xs text-destructive-text">{[...new Set(problems)].join(' ')}</p>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                items.length > 0 && (
                    <div className="divide-y overflow-hidden rounded-lg border">
                        {items.map((value, i) => {
                            const problems = rowErrors(i).length > 0;
                            const expanded = Boolean(open[i]) || problems;
                            return (
                                <div key={i}>
                                    <div className="flex items-center gap-1 pr-1.5 transition duration-fast hover:bg-muted/60">
                                        <button
                                            type="button"
                                            aria-expanded={expanded}
                                            onClick={() =>
                                                setOpen((o) =>
                                                    items.map((_, j) => (j === i ? !expanded : Boolean(o[j]))),
                                                )
                                            }
                                            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md pl-2.5 pr-1 text-left text-sm -outline-offset-2"
                                        >
                                            <ChevronRight
                                                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-normal ${expanded ? 'rotate-90' : ''}`}
                                                aria-hidden
                                            />
                                            <span className="truncate">
                                                {summary(field, value) || (
                                                    <span className="text-muted-foreground">
                                                        {field.itemLabel} {i + 1}, empty so far
                                                    </span>
                                                )}
                                            </span>
                                            {problems && (
                                                <span className="shrink-0 text-xs font-medium text-destructive-text">
                                                    Needs a look
                                                </span>
                                            )}
                                        </button>
                                        {actions(i)}
                                    </div>
                                    {expanded && (
                                        <div className="border-t bg-muted/40 p-4">
                                            <FieldsForm
                                                fields={field.fields}
                                                value={value}
                                                onChange={(next) =>
                                                    onChange(items.map((it, j) => (j === i ? next : it)))
                                                }
                                                errors={errors}
                                                path={`${path}.${i}.`}
                                                columns={full ? 2 : 1}
                                            />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )
            )}

            {listError && <p className="mt-2 text-xs text-destructive-text">{listError}</p>}
            <Button
                type="button"
                variant="ghost"
                size="sm"
                className={items.length ? '-ml-2 mt-1.5' : 'border border-dashed border-input'}
                disabled={items.length >= field.max}
                onClick={add}
            >
                <Plus aria-hidden />
                Add {item}
                {items.length >= field.max && <span>(up to {field.max})</span>}
            </Button>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(next) => !next && setRemoving(null)}
                title={`Remove ${nameOf(field, items, removing)}?`}
                description="It goes from this draft. Nothing changes on the site until you save."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Remove"
                onConfirm={() => {
                    if (removing !== null) remove(removing);
                    setRemoving(null);
                }}
            />
        </fieldset>
    );
}

/** A rich item's one-line summary: its first filled-in text field. */
function summary(field: ListField, value: Value): string {
    for (const [k, f] of Object.entries(field.fields)) {
        if ((f.kind === 'text' || f.kind === 'textarea') && typeof value[k] === 'string' && value[k]) {
            return value[k] as string;
        }
    }
    return '';
}

/** What a question about removing it calls the item: its own words, else its place in the list. */
function nameOf(field: ListField, items: Value[], index: number | null): string {
    const value = index === null ? undefined : items[index];
    const words = value ? summary(field, value) : '';
    if (!words) return `${field.itemLabel.toLowerCase()} ${(index ?? 0) + 1}`;
    return `“${words.length > 48 ? `${words.slice(0, 47).trimEnd()}…` : words}”`;
}

function IconAction(props: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    destructive?: boolean;
    children: React.ReactNode;
}) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={`text-muted-foreground [&_svg]:size-3.5 ${props.destructive ? 'hover:text-destructive-text' : ''}`}
            disabled={props.disabled}
            onClick={props.onClick}
            aria-label={props.label}
        >
            {props.children}
        </Button>
    );
}
