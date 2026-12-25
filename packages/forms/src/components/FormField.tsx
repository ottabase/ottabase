// ============================================================
// @ottabase/forms - FormField Component
// ============================================================
// Auto-renders the correct input based on model field metadata
// ============================================================

import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import { cn } from '@ottabase/ui';
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from '@ottabase/ui/field';
import { FileInput } from '@ottabase/ui/file-input';
import { Input } from '@ottabase/ui/input';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import { NumberInput } from '@ottabase/ui/number-input';
import { PasswordInput, passwordRequirements } from '@ottabase/ui/password-input';
import { Switch } from '@ottabase/ui/switch';
import { Textarea } from '@ottabase/ui/textarea';
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { formatDateForUser } from '@ottabase/utils/timezone';
import React, { useCallback } from 'react';
import { useFormRequest } from '../hooks/useFormRequest';
import type { FormFieldProps, ModelFieldDescriptor } from '../types';
import { fieldTypeOf, isNumeric, saysMore } from '../utils/fieldLayout';

/** How long the answer is, so the box says what is expected before a word is typed. */
const WIDTH: Record<string, string> = {
    number: 'max-w-40',
    time: 'max-w-36',
    date: 'max-w-44',
    datetime: 'max-w-60',
    tel: 'max-w-60',
    select: 'max-w-sm',
    password: 'max-w-sm',
};

/** The plain text inputs, by field type. */
const TEXT_INPUT: Record<string, string> = { input: 'text', email: 'email', url: 'url', tel: 'tel' };

/**
 * FormField - Renders the appropriate input based on field type
 */
export function FormField({
    name,
    label,
    value,
    onChange,
    field,
    error,
    disabled = false,
    className,
    apiBasePath = '/api/ottaorm',
    onBlur,
}: FormFieldProps) {
    const formConfig = field.formConfig || {};
    const uiConfig = field.uiConfig || {};
    const fieldType = fieldTypeOf(field);

    // An empty box needs no "Enter name": the label over it says so. A model that has an example to give, gives it.
    const placeholder = formConfig.placeholder || uiConfig.placeholder;
    const note =
        formConfig.helpText ||
        uiConfig.hint ||
        (saysMore(label, uiConfig.description) ? uiConfig.description : undefined);
    const required = Boolean(field.validation?.rules?.split('|').includes('required'));

    // Check if value is an object (not null, not array, not Date, not primitive)
    const isObjectValue = React.useMemo(() => {
        if (value === null || value === undefined) return false;
        if (Array.isArray(value)) return false;
        if (value instanceof Date) return false;
        return typeof value === 'object' && value.constructor === Object;
    }, [value]);

    // Use JSON editor when field is explicitly 'json' or when value is an object
    const useJsonEditor = fieldType === 'json' || fieldType === 'editor' || (isObjectValue && fieldType !== 'readonly');

    if (fieldType === 'hidden') {
        return <input type="hidden" name={name} value={String(value || '')} />;
    }

    const labelId = `${name}-label`;
    const noteId = `${name}-note`;
    const errorId = `${name}-error`;
    const control = {
        id: name,
        name,
        disabled,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
        'aria-describedby': error ? errorId : note ? noteId : undefined,
    };

    const renderControl = () => {
        if (useJsonEditor) {
            return <JsonField value={value} onChange={onChange} disabled={disabled} labelledBy={labelId} />;
        }

        switch (fieldType) {
            case 'textarea':
                return (
                    <Textarea
                        {...control}
                        value={toText(value)}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder={placeholder}
                        rows={formConfig.rows || 4}
                        className="resize-y"
                    />
                );

            case 'number':
                return (
                    <NumberInput
                        {...control}
                        value={toNumberOrNull(value)}
                        onChange={onChange}
                        placeholder={placeholder}
                        min={formConfig.min}
                        max={formConfig.max}
                        step={formConfig.step}
                        decimalScale={field.type === 'integer' ? 0 : undefined}
                        className={WIDTH.number}
                    />
                );

            case 'password':
                return (
                    <PasswordInput
                        {...control}
                        value={toText(value)}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder={placeholder}
                        autoComplete="new-password"
                        requirements={
                            formConfig.showPasswordHints ? passwordRequirements(formConfig.min || 8) : undefined
                        }
                    />
                );

            case 'date':
                return (
                    <Input
                        {...control}
                        type="date"
                        value={formatDateValue(value)}
                        onChange={(e) => {
                            if (!e.target.value) {
                                onChange(null);
                                return;
                            }
                            const [year, month, day] = e.target.value.split('-').map((v) => Number(v));
                            const utcMillis = Date.UTC(year, (month || 1) - 1, day || 1);
                            onChange(new Date(utcMillis));
                        }}
                        className={cn('tabular-nums', WIDTH.date)}
                    />
                );

            case 'datetime':
                return (
                    <Input
                        {...control}
                        type="datetime-local"
                        value={formatDateTimeValue(value)}
                        onChange={(e) => onChange(e.target.value ? new Date(e.target.value) : null)}
                        className={cn('tabular-nums', WIDTH.datetime)}
                    />
                );

            case 'time':
                return (
                    <Input
                        {...control}
                        type="time"
                        value={toText(value)}
                        onChange={(e) => onChange(e.target.value)}
                        className={cn('tabular-nums', WIDTH.time)}
                    />
                );

            case 'select':
            case 'multiselect':
                return (
                    <SelectField
                        control={control}
                        value={value}
                        onChange={onChange}
                        field={field}
                        placeholder={placeholder || (fieldType === 'select' ? 'Choose one' : 'Choose any')}
                        apiBasePath={apiBasePath}
                        mode={fieldType === 'select' ? 'single' : 'multiple'}
                    />
                );

            case 'file':
            case 'image':
                return (
                    <FileField
                        control={control}
                        value={value}
                        onChange={onChange}
                        accept={formConfig.accept || (fieldType === 'image' ? 'image/*' : undefined)}
                        maxSize={formConfig.maxSize}
                        isImage={fieldType === 'image'}
                        uploadEndpoint={formConfig.uploadEndpoint}
                        uploadPurpose={formConfig.uploadPurpose}
                    />
                );

            case 'readonly':
                return (
                    <div
                        className={cn(
                            'min-w-0 break-words text-sm text-subtle-foreground',
                            field.type === 'id' && 'font-mono text-[0.8125rem]',
                        )}
                    >
                        {formatDisplayValue(value, field)}
                    </div>
                );

            default:
                return (
                    <Input
                        {...control}
                        type={TEXT_INPUT[fieldType] ?? 'text'}
                        value={toText(value)}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder={placeholder || (fieldType === 'url' ? 'https://' : undefined)}
                        // A number the model asks for as text keeps its text, in a box the size of a number
                        inputMode={isNumeric(field) ? 'decimal' : undefined}
                        className={isNumeric(field) ? cn('tabular-nums', WIDTH.number) : WIDTH[fieldType]}
                    />
                );
        }
    };

    if (fieldType === 'boolean' && !useJsonEditor) {
        return (
            <Field
                orientation="horizontal"
                data-invalid={Boolean(error)}
                className={cn('items-start gap-3', className)}
                onBlur={onBlur}
            >
                <Switch {...control} checked={Boolean(value)} onCheckedChange={(checked) => onChange(checked)} />
                <FieldContent className="gap-1">
                    <FieldLabel htmlFor={name}>{label}</FieldLabel>
                    {error ? (
                        <FieldError id={errorId}>{error}</FieldError>
                    ) : (
                        note && <FieldDescription id={noteId}>{note}</FieldDescription>
                    )}
                </FieldContent>
            </Field>
        );
    }

    return (
        <Field
            data-invalid={Boolean(error)}
            data-noted={note ? '' : undefined}
            className={cn('relative gap-2', className)}
            onBlur={onBlur}
        >
            {/* The mark stands beside the label, not in it: the field's name stays its name */}
            <div className="flex gap-1">
                <FieldLabel id={labelId} htmlFor={useJsonEditor || fieldType === 'readonly' ? undefined : name}>
                    {label}
                </FieldLabel>
                {required && fieldType !== 'readonly' && (
                    <span aria-hidden="true" title="Required" className="text-sm leading-snug text-destructive-text">
                        *
                    </span>
                )}
            </div>
            {renderControl()}
            {error ? (
                <FieldError id={errorId} title={error}>
                    {error}
                </FieldError>
            ) : (
                note && <FieldDescription id={noteId}>{note}</FieldDescription>
            )}
        </Field>
    );
}

// ============================================================
// Helper Components
// ============================================================

/** What every control gets from its field. */
interface ControlProps {
    id: string;
    name: string;
    disabled: boolean;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
}

/**
 * JSON field: wraps `@ottabase/ui/json-editor` JsonEditor (Tree + Raw modes,
 * inline editing, live validation). Used for fieldType 'json' and 'editor', and for
 * arbitrary object values (instead of rendering [Object]).
 *
 * Accepts `unknown` from the form system and normalizes it to a JsonValue:
 * - string: try to parse; fall back to wrapping as `{ value: string }` so
 *   the user always has a tree to edit.
 * - null/undefined: empty object.
 * - object/array/primitive: passed through.
 */
function JsonField({
    value,
    onChange,
    disabled,
    labelledBy,
}: {
    value: unknown;
    onChange: (value: unknown) => void;
    disabled: boolean;
    labelledBy: string;
}) {
    // Normalize the incoming value so the editor always has something JSON-shaped
    const normalized: JsonValue = React.useMemo(() => {
        if (value === null || value === undefined) return {};
        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (trimmed === '') return {};
            try {
                return JSON.parse(trimmed) as JsonValue;
            } catch {
                // Invalid JSON string: keep the raw text under a `value` key so
                // users don't lose their input. They can fix it in Raw mode.
                return { value };
            }
        }
        if (typeof value === 'object') return value as JsonValue;
        // Primitive (number/boolean): wrap so root remains an object
        return { value: value as JsonValue };
    }, [value]);

    return (
        <div role="group" aria-labelledby={labelledBy}>
            <JsonEditor
                value={normalized}
                onChange={(next) => onChange(next)}
                readOnly={disabled}
                collapseAtDepth={2}
            />
        </div>
    );
}

function SelectField({
    control: { name: _name, ...control },
    value,
    onChange,
    field,
    placeholder,
    apiBasePath,
    mode,
}: {
    control: ControlProps;
    value: unknown;
    onChange: (value: unknown) => void;
    field: ModelFieldDescriptor;
    placeholder: string;
    apiBasePath: string;
    mode: 'single' | 'multiple';
}) {
    const formConfig = field.formConfig || {};
    const relationship = formConfig.relationship;
    const staticOptions = formConfig.options;
    const [fetchError, setFetchError] = React.useState<string | null>(null);
    // Names learned from the options loaded so far: a stored value is only an id
    const [names, setNames] = React.useState<ReadonlyMap<string, OttaSelectItem>>(new Map());
    const request = useFormRequest();
    const requestSequenceRef = React.useRef(0);
    const abortControllerRef = React.useRef<AbortController | null>(null);
    const latestLoadRef = React.useRef<Promise<OttaSelectItem[]> | null>(null);

    React.useEffect(() => {
        return () => {
            requestSequenceRef.current += 1;
            abortControllerRef.current?.abort();
        };
    }, []);

    // Convert value to OttaSelectItem format
    const normalizedValue = React.useMemo(() => {
        if (!value) return null;

        // An id shows the name of its option, or itself until that option has been seen
        const toItem = (v: unknown): OttaSelectItem => {
            if (typeof v === 'object' && v !== null) return v as OttaSelectItem;
            const id = String(v);
            return staticOptions?.find((option) => String(option.id) === id) ?? names.get(id) ?? { id, name: id };
        };
        if (mode === 'single') return toItem(value);
        return Array.isArray(value) ? value.map(toItem) : null;
    }, [value, mode, staticOptions, names]);

    // Create fetch function for relationship fields with error handling
    const fetchCollection = useCallback(
        async (searchQuery: string) => {
            if (!relationship) return [];

            const sequence = requestSequenceRef.current + 1;
            requestSequenceRef.current = sequence;
            abortControllerRef.current?.abort();
            const controller = new AbortController();
            abortControllerRef.current = controller;
            setFetchError(null);

            const endpoint = relationship.endpoint || `${apiBasePath}/${relationship.entity}`;
            const params = new URLSearchParams();

            if (searchQuery) {
                params.set('search', searchQuery);
            }

            if (relationship.where) {
                params.set('where', JSON.stringify(relationship.where));
            }

            const loadPromise = (async (): Promise<OttaSelectItem[]> => {
                const url = params.toString() ? `${endpoint}?${params}` : endpoint;
                const data = await request<Record<string, unknown> | Record<string, unknown>[]>(url, {
                    signal: controller.signal,
                });
                const responseData = data as Record<string, unknown>;
                const items = responseData[relationship.entity] || responseData.data || data;

                if (!Array.isArray(items)) {
                    throw new Error(`Invalid response format for ${relationship.entity}`);
                }

                // Spread server fields first so configured canonical identifiers
                // cannot be overwritten by a differently named raw id/name field.
                return items.map((item: Record<string, unknown>) => ({
                    ...item,
                    id: String(item[relationship.valueField || 'id']),
                    name: String(item[relationship.labelField || 'name'] || item.label || item.title || item.id),
                }));
            })();

            const safeLoadPromise = loadPromise.catch((error: unknown) => {
                if (sequence !== requestSequenceRef.current || controller.signal.aborted) {
                    return [];
                }

                const errorMsg = error instanceof Error ? error.message : '';
                setFetchError(`The options did not load. ${errorMsg}`.trim());
                console.error(`[OttaForms] Fetch error for ${relationship.entity}:`, redactErrorForLog(error));
                return [];
            });
            latestLoadRef.current = safeLoadPromise;

            const items = await safeLoadPromise;
            if (sequence !== requestSequenceRef.current && latestLoadRef.current) {
                // A stale call answers with the newest result, so whichever settles last is right
                return latestLoadRef.current;
            }
            setNames((known) => {
                const next = new Map(known);
                items.forEach((item) => next.set(item.id, item));
                return next;
            });

            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
            }
            return items;
        },
        [relationship, apiBasePath, request],
    );

    const handleChange = useCallback(
        (selected: OttaSelectItem | OttaSelectItem[] | null) => {
            if (mode === 'single') {
                // Return just the ID for single select (or full object if needed)
                onChange(selected ? (selected as OttaSelectItem).id : null);
            } else {
                // Return array of IDs for multiselect
                onChange(selected ? (selected as OttaSelectItem[]).map((s) => s.id) : []);
            }
        },
        [mode, onChange],
    );

    return (
        <>
            <OttaSelect
                {...control}
                mode={mode}
                className={mode === 'single' ? WIDTH.select : undefined}
                value={normalizedValue}
                onChange={handleChange}
                items={staticOptions}
                fetchCollection={relationship ? fetchCollection : undefined}
                placeholder={placeholder}
                searchable={true}
            />
            {fetchError && <FieldError>{fetchError}</FieldError>}
        </>
    );
}

/**
 * File/image field: `@ottabase/ui` FileInput for picking, size checks and the preview; this keeps the upload to
 * `uploadEndpoint` (when set) and the blob URL of a picked image.
 */
function FileField({
    control,
    value,
    onChange,
    accept,
    maxSize,
    isImage,
    uploadEndpoint,
    // Who may read it is decided here: a picture is for everyone, any other file for the organization
    uploadPurpose = isImage ? 'media' : 'attachment',
}: {
    control: ControlProps;
    value: unknown;
    onChange: (value: unknown) => void;
    accept?: string;
    maxSize?: number;
    isImage: boolean;
    /** Where the file goes, such as /api/files */
    uploadEndpoint?: string;
    /** The files purpose it is stored under */
    uploadPurpose?: string;
}) {
    const localPreviewRef = React.useRef<string | null>(null);
    const uploadControllerRef = React.useRef<AbortController | null>(null);
    const mountedRef = React.useRef(true);
    const [localPreview, setLocalPreview] = React.useState<string | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [uploading, setUploading] = React.useState(false);
    const request = useFormRequest();

    const clearLocalPreview = useCallback(() => {
        if (localPreviewRef.current) {
            URL.revokeObjectURL(localPreviewRef.current);
            localPreviewRef.current = null;
        }
        setLocalPreview(null);
    }, []);

    const serverPreview = React.useMemo(() => {
        if (!isImage || typeof value !== 'string' || !value) return null;
        const sanitized = sanitizeUrl(value);
        return sanitized === '#' ? null : sanitized;
    }, [isImage, value]);

    React.useEffect(() => {
        // React StrictMode runs an extra setup/cleanup cycle in development.
        // Reset this flag in setup so a later upload can always leave its
        // loading state after the component's real mount.
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            uploadControllerRef.current?.abort();
            if (localPreviewRef.current) {
                URL.revokeObjectURL(localPreviewRef.current);
                localPreviewRef.current = null;
            }
        };
    }, []);

    const handleFiles = async (files: File[]) => {
        const file = files[0];
        if (!file) return;

        setError(null);

        // Show preview for images
        if (isImage) {
            clearLocalPreview();
            const objectUrl = URL.createObjectURL(file);
            localPreviewRef.current = objectUrl;
            setLocalPreview(objectUrl);
        }

        if (!uploadEndpoint) {
            // No upload endpoint - just pass the File object
            onChange(file);
            return;
        }

        uploadControllerRef.current?.abort();
        const controller = new AbortController();
        uploadControllerRef.current = controller;
        setUploading(true);

        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('name', file.name);
            formData.append('purpose', uploadPurpose);

            const result = await request<unknown>(uploadEndpoint, {
                method: 'POST',
                body: formData,
                signal: controller.signal,
            });
            onChange(getUploadLocation(result));
        } catch (err) {
            if (controller.signal.aborted) return;
            setError(err instanceof Error ? err.message : 'Upload failed');
            console.error('[OttaForms] File upload error:', redactErrorForLog(err));
            clearLocalPreview();
        } finally {
            if (uploadControllerRef.current === controller) {
                uploadControllerRef.current = null;
            }
            if (mountedRef.current) {
                setUploading(false);
            }
        }
    };

    return (
        <FileInput
            {...control}
            accept={accept}
            maxSize={maxSize}
            loading={uploading}
            error={error}
            previewUrl={isImage ? localPreview || serverPreview : null}
            placeholder={isImage ? 'Choose an image' : 'Choose a file'}
            hint={
                uploadEndpoint
                    ? `${accept ? `Accepted: ${accept}. ` : ''}It uploads as soon as you choose it.`
                    : undefined
            }
            onChange={(files) => void handleFiles(files)}
            onClear={() => {
                clearLocalPreview();
                setError(null);
                onChange(null);
            }}
        />
    );
}

// ============================================================
// Utility Functions
// ============================================================

/** A form value as text: a stored 0 is something, only null and undefined are nothing. */
function toText(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
}

/** A form value as a number for NumberInput: numbers pass, numeric strings parse, anything else is empty. */
function toNumberOrNull(value: unknown): number | null {
    if (typeof value === 'number') return Number.isNaN(value) ? null : value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
}

/** Where the uploaded file is: `/api/files` answers `{ file: { url } }`, a route of your own may answer it flat. */
function getUploadLocation(result: unknown): string {
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new Error('Upload response must be an object containing url, key, or path');
    }

    const { file } = result as { file?: unknown };
    const response = (file && typeof file === 'object' ? file : result) as Record<string, unknown>;
    for (const field of ['url', 'key', 'path'] as const) {
        const value = response[field];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }

    throw new Error('Upload response is missing a valid url, key, or path');
}

/**
 * Format date value for input[type="date"]
 */
function formatDateValue(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value as string);
    if (isNaN(date.getTime())) return '';
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Format datetime value for input[type="datetime-local"]
 */
function formatDateTimeValue(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value as string);
    if (isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Format value for display in readonly fields
 */
function formatDisplayValue(value: unknown, field: ModelFieldDescriptor): string {
    if (value === null || value === undefined) return 'Not set';

    switch (field.type) {
        case 'boolean':
            return value ? 'Yes' : 'No';
        case 'date':
            return formatDateForUser(value as string, 'date') || String(value);
        case 'datetime':
            return formatDateForUser(value as string, 'datetime') || String(value);
        case 'json':
            return JSON.stringify(value, null, 2);
        case 'array':
            return Array.isArray(value) ? value.join(', ') : String(value);
        default:
            return String(value);
    }
}

export default FormField;
