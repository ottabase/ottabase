// ============================================================
// @ottabase/forms - ModelForm Component
// ============================================================
// Auto-generated create/edit form from model metadata
// Uses Zod schemas (from field metadata) for real-time validation
// Supports standalone use via action prop (POST/PATCH to endpoint)
// ============================================================

import { validateField } from '@ottabase/ottaorm';
import { Button, cn, SaveBar } from '@ottabase/ui';
import { X } from 'lucide-react';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { getServerErrorData, useFormRequest } from '../hooks/useFormRequest';
import type { ModelFormProps } from '../types';
import { fieldLabel, humanize, isShortField, sectionsOf, singularize, type FieldEntry } from '../utils/fieldLayout';
import { FORM_CHECK } from '../utils/modelConfig';
import { FormField } from './FormField';

/**
 * ModelForm - Auto-generated form for creating/editing model records
 *
 * Features:
 * - Auto-generated fields from model metadata
 * - Real-time Zod validation (on blur per field, on submit for all)
 * - Laid out by what each field holds: short answers share a line, a long form has parts (`config.groups`)
 * - An edit form shows its save bar with the first change: what changed, Discard, Save. Ctrl+S or Cmd+S saves too
 * - Standalone mode: set `action` prop to POST/PATCH directly to an endpoint
 * - Works with ModelCrud or independently
 *
 * @example Standalone usage
 * ```tsx
 * <ModelForm
 *   config={tagConfig}
 *   mode="create"
 *   action="/api/ottaorm/tags"
 *   onSuccess={(tag) => router.push(`/tags/${tag.id}`)}
 *   onError={(err) => toast.error(err.message)}
 * />
 * ```
 */
export function ModelForm<T extends Record<string, unknown>>({
    config,
    mode,
    initialData = {},
    onSubmit,
    onCancel,
    isLoading = false,
    className,
    apiBasePath = '/api/ottaorm',
    action,
    method,
    onSuccess,
    onError,
    serverErrors,
    onServerErrorClear,
    onDirtyChange,
    disableUntilDirty = false,
    submitLabel,
    hideHeader = false,
    cleanKey,
}: ModelFormProps<T>) {
    const request = useFormRequest();
    const formRef = useRef<HTMLFormElement>(null);
    const titleId = useId();

    // Validate that at least one submit handler is provided
    if (!action && !onSubmit) {
        console.warn(
            'ModelForm: Neither `action` nor `onSubmit` prop is provided. Form submission will be a no-op. ' +
                'Please provide either `action` (for standalone mode) or `onSubmit` (for callback mode).',
        );
    }

    // Initialize form data with defaults for create, or initialData for edit
    const [formData, setFormData] = useState<Partial<T>>(() => {
        if (mode === 'edit') {
            return { ...initialData };
        }
        // Apply defaults for create mode
        const defaults: Record<string, unknown> = {};

        if (config.defaults) {
            for (const [key, value] of Object.entries(config.defaults)) {
                defaults[key] = typeof value === 'function' ? value() : value;
            }
        }

        for (const [key, field] of Object.entries(config.fields)) {
            if (field.uiConfig?.defaultValue !== undefined) {
                defaults[key] = field.uiConfig.defaultValue;
            }
        }
        return defaults as Partial<T>;
    });

    const [errors, setErrors] = useState<Record<string, string>>({});
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const touchedRef = useRef<Set<string>>(new Set());

    // Dirty tracking: the baseline is the initial values, re-taken whenever `cleanKey` changes
    // (a host bumps it after a save that keeps the form mounted). Compared by JSON so a value
    // typed and then reverted reads as clean again.
    const [clean, setClean] = useState(formData);
    const baseline = useMemo(() => JSON.stringify(clean), [clean]);
    const latestData = useRef(formData);
    latestData.current = formData;
    const firstCleanKey = useRef(cleanKey);
    useEffect(() => {
        if (cleanKey === firstCleanKey.current) return;
        firstCleanKey.current = cleanKey;
        setClean(latestData.current);
    }, [cleanKey]);
    const isDirty = JSON.stringify(formData) !== baseline;
    const lastDirty = useRef<boolean | null>(null);
    useEffect(() => {
        if (lastDirty.current === isDirty) return;
        lastDirty.current = isDirty;
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    const discard = () => {
        setFormData(clean);
        setErrors({});
        setSubmitError(null);
        touchedRef.current.clear();
        Object.keys(serverErrors ?? {}).forEach((key) => onServerErrorClear?.(key));
    };

    // Merge external server errors into displayed errors
    const displayErrors = useMemo(() => {
        if (!serverErrors || Object.keys(serverErrors).length === 0) return errors;
        return { ...errors, ...serverErrors };
    }, [errors, serverErrors]);

    // Get visible form fields sorted by order
    const visibleFields = useMemo(() => {
        const fields: FieldEntry[] = [];

        for (const [key, field] of Object.entries(config.fields)) {
            // Skip if form visibility is explicitly false
            if (field.formConfig?.visible === false) continue;

            // Skip primary key in create mode
            if (mode === 'create' && field.primaryKey) continue;

            // A field nobody may set is never asked for: what was typed into it would be dropped on the way out
            if (field.editable === false && !field.primaryKey) continue;

            // For edit mode, make primary key readonly
            const adjustedField = { ...field };
            if (mode === 'edit' && field.primaryKey) {
                adjustedField.formConfig = {
                    ...adjustedField.formConfig,
                    fieldType: 'readonly',
                };
            }

            fields.push({
                key,
                field: adjustedField,
                order: field.formConfig?.order ?? 999,
            });
        }

        return fields.sort((a, b) => a.order - b.order);
    }, [config.fields, mode]);

    // Validate a single field using Zod (via ottaorm validateField)
    const validateSingleField = useCallback(
        (key: string, value: unknown): string | null => {
            const field = config.fields[key];
            if (!field) return null;
            return validateField(field, value, FORM_CHECK);
        },
        [config.fields],
    );

    // Handle field blur - validate the field
    const handleBlur = useCallback(
        (key: string) => {
            touchedRef.current.add(key);
            const value = formData[key as keyof T];
            const error = validateSingleField(key, value);
            setErrors((prev) => {
                if (error) return { ...prev, [key]: error };
                const { [key]: _, ...rest } = prev;
                return rest;
            });
        },
        [formData, validateSingleField],
    );

    // Handle field value change
    const handleChange = useCallback(
        (key: string, value: unknown) => {
            setFormData((prev) => ({ ...prev, [key]: value }));
            setSubmitError(null);
            onServerErrorClear?.(key);
            // If field was touched (blurred before), validate on change too
            if (touchedRef.current.has(key)) {
                const error = validateSingleField(key, value);
                setErrors((prev) => {
                    if (error) return { ...prev, [key]: error };
                    const { [key]: _, ...rest } = prev;
                    return rest;
                });
            }
        },
        [onServerErrorClear, validateSingleField],
    );

    // Build the candidate DTO before validation so readonly/non-editable values
    // can never be reintroduced after the schema strips them.
    const buildSubmitData = useCallback((): Partial<T> => {
        const submitData: Record<string, unknown> = {};
        for (const { key, field } of visibleFields) {
            if (field.editable === false) continue;
            if (mode === 'create' && field.primaryKey) continue;

            const value = formData[key as keyof T];
            if (value !== undefined) {
                submitData[key] = value;
            }
        }
        return submitData as Partial<T>;
    }, [visibleFields, formData, mode]);

    // Validate all fields and return the parsed DTO. Zod coercions,
    // transformations, and stripped fields are therefore honored on submit.
    const validateAll = useCallback((): Partial<T> | null => {
        const schema = mode === 'create' ? config.zodCreateSchema : config.zodUpdateSchema;
        const submitData = buildSubmitData();

        if (schema) {
            // Use the pre-built Zod schema
            const result = schema.safeParse(submitData);
            if (!result.success) {
                const fieldErrors = result.error.flatten().fieldErrors;
                const newErrors: Record<string, string> = {};
                for (const [key, messages] of Object.entries(fieldErrors)) {
                    if (messages && messages.length > 0) {
                        newErrors[key] = messages[0];
                    }
                }
                setErrors(newErrors);
                // Mark all fields as touched
                for (const { key } of visibleFields) {
                    touchedRef.current.add(key);
                }
                return null;
            }
            setErrors({});
            return result.data as Partial<T>;
        }

        // Fallback: validate each field individually
        const newErrors: Record<string, string> = {};
        for (const { key, field } of visibleFields) {
            if (field.editable === false) continue;
            const value = submitData[key as keyof T];
            const error = validateField(field, value, FORM_CHECK);
            if (error) newErrors[key] = error;
        }

        setErrors(newErrors);
        for (const { key } of visibleFields) {
            touchedRef.current.add(key);
        }
        return Object.keys(newErrors).length === 0 ? submitData : null;
    }, [mode, config.zodCreateSchema, config.zodUpdateSchema, buildSubmitData, visibleFields]);

    // Handle standalone action submit (POST/PATCH to endpoint)
    // Parses server-side field errors from 422 responses (e.g. { errors: { email: "already exists" } })
    const submitToAction = useCallback(
        async (data: Partial<T>) => {
            if (!action) {
                throw new Error('ModelForm action is required for standalone submission');
            }

            const httpMethod = method || (mode === 'create' ? 'POST' : 'PATCH');
            try {
                return await request<T>(action, {
                    method: httpMethod,
                    body: data,
                });
            } catch (error) {
                const body = getServerErrorData(error);
                // Parse server-side field errors (422 validation errors)
                // Supports: { errors: { field: "msg" } }, { errors: { field: ["msg"] } },
                // or OttaORM format: { fieldErrors: { field: ["msg"] } }
                const fieldErrors = body.errors || body.fieldErrors;
                if (fieldErrors && typeof fieldErrors === 'object' && !Array.isArray(fieldErrors)) {
                    const serverFieldErrors: Record<string, string> = {};
                    for (const [key, val] of Object.entries(fieldErrors)) {
                        serverFieldErrors[key] = Array.isArray(val) ? val[0] : String(val);
                    }
                    if (Object.keys(serverFieldErrors).length > 0) {
                        setErrors((prev) => ({ ...prev, ...serverFieldErrors }));
                        // Mark those fields as touched so they show errors
                        for (const key of Object.keys(serverFieldErrors)) {
                            touchedRef.current.add(key);
                        }
                    }
                }

                throw error;
            }
        },
        [action, method, mode, request],
    );

    // Handle form submission
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitError(null);

        const submitData = validateAll();
        if (!submitData) {
            // To the first field that needs a look, once its message is on the page
            requestAnimationFrame(() => {
                const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
                first?.focus({ preventScroll: true });
                first?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
            });
            return;
        }

        setIsSubmitting(true);
        try {
            if (action) {
                // Standalone mode: submit to action endpoint
                const result = await submitToAction(submitData);
                onSuccess?.(result);
            } else if (onSubmit) {
                // Callback mode: call onSubmit handler
                await onSubmit(submitData);
            }
        } catch (err) {
            const error = err instanceof Error ? err : new Error(String(err));
            setSubmitError(error.message);
            onError?.(error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const displayName = config.displayName || humanize(singularize(config.entity));
    const title = `${mode === 'create' ? 'New' : 'Edit'} ${displayName.toLowerCase()}`;
    const loading = isLoading || isSubmitting;
    const submitDisabled = loading || (disableUntilDirty && !isDirty);
    const sections = useMemo(() => sectionsOf(visibleFields, config.groups), [visibleFields, config.groups]);

    const names = (keys: string[]) => {
        const labels = keys.map((key) => fieldLabel(key, config.fields[key]));
        return labels.length > 3 ? `${labels.slice(0, 2).join(', ')} and ${labels.length - 2} more` : list(labels);
    };
    const wrong = visibleFields.filter(({ key }) => displayErrors[key]).map(({ key }) => key);
    const changed = isDirty
        ? visibleFields
              .filter(({ key }) => JSON.stringify(formData[key as keyof T]) !== JSON.stringify(clean[key as keyof T]))
              .map(({ key }) => key)
        : [];
    const status = submitError ? (
        <span role="alert" className="text-destructive-text">
            {submitError}
        </span>
    ) : wrong.length > 0 ? (
        <span className="text-destructive-text">
            {names(wrong)} {wrong.length === 1 ? 'needs' : 'need'} a look.
        </span>
    ) : mode === 'edit' && changed.length > 0 ? (
        <>
            Not saved yet: <span className="font-medium text-foreground">{names(changed)}</span>
        </>
    ) : null;
    const saveByKey = (event: React.KeyboardEvent) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        if (!submitDisabled) formRef.current?.requestSubmit();
    };
    // An untouched edit form has nothing to save, so it has no bar. A server's refusal keeps it.
    const showBar = isDirty || loading || Boolean(submitError);

    const form = (
        <form
            ref={formRef}
            onSubmit={handleSubmit}
            onKeyDown={saveByKey}
            aria-labelledby={hideHeader ? undefined : titleId}
            className={cn('@container flex flex-col gap-8', mode === 'create' && className)}
            noValidate
            data-dirty={isDirty}
        >
            {/* Header */}
            {!hideHeader && (
                <div className="flex items-center justify-between gap-4">
                    <h2 id={titleId} className="text-lg font-semibold leading-snug tracking-[-0.025em]">
                        {title}
                    </h2>
                    {onCancel && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={onCancel}
                            disabled={loading}
                            aria-label="Close"
                        >
                            <X />
                        </Button>
                    )}
                </div>
            )}

            {/* Form Fields */}
            {sections.map((section) => (
                <div
                    key={section.title}
                    role={section.title ? 'group' : undefined}
                    aria-label={section.title || undefined}
                    className={cn(
                        section.title &&
                            'grid gap-x-12 gap-y-5 border-t pt-8 first:border-t-0 first:pt-0 @3xl:grid-cols-[13rem_minmax(0,1fr)]',
                    )}
                >
                    {section.title && (
                        <div>
                            <h3 className="text-base font-semibold tracking-[-0.02em]">{section.title}</h3>
                            {section.description && (
                                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                    {section.description}
                                </p>
                            )}
                        </div>
                    )}
                    <div className="@container min-w-0">
                        {/* An error takes the note's place, or the gap under a field that has none: nothing moves */}
                        <div className="grid gap-x-6 gap-y-6 @md:grid-cols-2 [&>:not([data-noted])>[data-slot=field-error]]:absolute [&>:not([data-noted])>[data-slot=field-error]]:inset-x-0 [&>:not([data-noted])>[data-slot=field-error]]:top-full [&>:not([data-noted])>[data-slot=field-error]]:truncate [&>:not([data-noted])>[data-slot=field-error]]:pt-1">
                            {section.fields.map(({ key, field }) => (
                                <FormField
                                    key={key}
                                    name={key}
                                    label={fieldLabel(key, field)}
                                    value={formData[key as keyof T]}
                                    onChange={(value) => handleChange(key, value)}
                                    onBlur={() => handleBlur(key)}
                                    field={field}
                                    error={displayErrors[key]}
                                    disabled={loading || field.formConfig?.fieldType === 'readonly'}
                                    apiBasePath={apiBasePath}
                                    className={isShortField(field) ? undefined : '@md:col-span-2'}
                                />
                            ))}
                        </div>
                    </div>
                </div>
            ))}

            {/* Actions */}
            {mode === 'create' && (
                <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 border-t bg-card py-4">
                    <div aria-live="polite" className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">
                        {status}
                    </div>
                    <div className="ml-auto flex gap-2">
                        {onCancel && (
                            <Button type="button" variant="ghost" onClick={onCancel} disabled={loading}>
                                Cancel
                            </Button>
                        )}
                        <Button type="submit" disabled={submitDisabled} loading={loading}>
                            {submitLabel ?? 'Create'}
                        </Button>
                    </div>
                </div>
            )}
            {/* The bar stands outside, and a form with no submit button does not hear Enter */}
            {mode === 'edit' && <button type="submit" hidden disabled={submitDisabled || !showBar} />}
        </form>
    );
    if (mode === 'create') return form;
    return (
        <div className={cn('flex flex-col gap-8', className)}>
            {form}
            {/* Beside the form, not in it: its buttons say what they do, and none of them is a submit */}
            <div className="contents" onKeyDown={saveByKey}>
                <SaveBar
                    show={showBar}
                    onDiscard={discard}
                    onSave={() => formRef.current?.requestSubmit()}
                    saving={loading}
                    saveText={submitLabel}
                >
                    <span className="text-muted-foreground">{status}</span>
                </SaveBar>
            </div>
        </div>
    );
}

function list(words: string[]): string {
    if (words.length < 2) return words.join('');
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export default ModelForm;
