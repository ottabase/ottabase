// ============================================================
// @ottabase/forms - ModelDetail Component
// ============================================================
// Auto-generated detail view from model metadata
// ============================================================

import { Button, cn, Tag } from '@ottabase/ui';
import { JsonEditor, type JsonValue } from '@ottabase/ui/json-editor';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { ModelDetailProps, ModelFieldDescriptor } from '../types';
import { fieldLabel, humanize, singularize, type FieldEntry } from '../utils/fieldLayout';
import { LongText, OutLink, RecordFact, RecordFacts, RecordSkeleton, YesNo } from './parts';

/**
 * ModelDetail - Auto-generated detail view for a model record: every field's name and value, one to a line
 */
export function ModelDetail<T extends Record<string, unknown>>({
    config,
    data,
    onEdit,
    onDelete,
    onBack,
    isLoading = false,
    hideHeader = false,
    className,
}: ModelDetailProps<T>) {
    // Get all displayable fields sorted by order
    const fields = useMemo(() => {
        const entries: FieldEntry[] = [];

        for (const [key, field] of Object.entries(config.fields)) {
            // Include all fields in detail view (unless explicitly hidden)
            if (field.formConfig?.fieldType === 'hidden') continue;

            entries.push({
                key,
                field,
                order: field.tableConfig?.order ?? field.formConfig?.order ?? 999,
            });
        }

        return entries.sort((a, b) => a.order - b.order);
    }, [config.fields]);

    if (isLoading) return <RecordSkeleton className={className} rows={Math.min(fields.length || 6, 8)} />;

    return (
        <div className={cn('flex flex-col gap-6', className)}>
            {!hideHeader && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                    <div className="flex min-w-0 items-center gap-2">
                        {onBack && (
                            <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back">
                                <ArrowLeft />
                            </Button>
                        )}
                        <h2 className="min-w-0 truncate text-lg font-semibold leading-snug tracking-[-0.025em]">
                            {recordTitle(data, config)}
                        </h2>
                    </div>
                    {(onEdit || onDelete) && (
                        <div className="flex items-center gap-2">
                            {onDelete && (
                                <Button variant="ghost" onClick={onDelete} className="text-destructive-text">
                                    <Trash2 className="draw-line" />
                                    Delete
                                </Button>
                            )}
                            {onEdit && (
                                <Button onClick={onEdit}>
                                    <Pencil className="draw-line" />
                                    Edit
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            )}

            <RecordFacts>
                {fields.map(({ key, field }) => (
                    <RecordFact key={key} label={fieldLabel(key, field)} hint={field.uiConfig?.description}>
                        <DetailValue value={data[key]} field={field} />
                    </RecordFact>
                ))}
            </RecordFacts>
        </div>
    );
}

/** What a record is called: its name or title, else its kind and id. */
export function recordTitle(
    data: Record<string, unknown>,
    config: { displayName?: string; entity: string; primaryKey?: string },
): string {
    for (const key of ['name', 'title', 'label', 'subject', 'email', 'slug']) {
        const value = data[key];
        if (typeof value === 'string' && value.trim()) return value;
    }
    const id = data[config.primaryKey || 'id'];
    return `${config.displayName || humanize(singularize(config.entity))}${id == null ? '' : ` ${String(id)}`}`;
}

// ============================================================
// Detail Value Component
// ============================================================

function DetailValue({ value, field }: { value: unknown; field: ModelFieldDescriptor }) {
    if (value === null || value === undefined || value === '') {
        return <span className="text-faint-foreground">Not set</span>;
    }

    // How the table shows it, when the model says; otherwise what kind of data it is
    switch (field.tableConfig?.format ?? field.type) {
        case 'boolean':
            return <YesNo value={Boolean(value)} />;

        case 'date':
            return <>{formatDateForUser(value as string, 'long') || String(value)}</>;

        case 'datetime':
            return <>{formatDateForUser(value as string, 'datetime') || String(value)}</>;

        case 'currency':
            return (
                <span className="tabular-nums">
                    {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value))}
                </span>
            );

        case 'percentage':
            return <span className="tabular-nums">{Number(value).toFixed(1)}%</span>;

        case 'image':
            return (
                <div className="flex flex-col items-start gap-2">
                    <img
                        src={sanitizeUrl(String(value))}
                        alt=""
                        className="max-h-40 max-w-full rounded-lg border object-cover"
                    />
                    <OutLink href={sanitizeUrl(String(value))}>View full size</OutLink>
                </div>
            );

        case 'link':
            return <OutLink href={sanitizeUrl(String(value))}>{String(value)}</OutLink>;

        case 'json':
            return (
                <JsonEditor
                    readOnly
                    value={value as JsonValue}
                    collapseAtDepth={2}
                    className="max-h-72 overflow-auto"
                />
            );

        case 'array':
            if (!Array.isArray(value)) return <>{String(value)}</>;
            if (value.length === 0) return <span className="text-faint-foreground">None</span>;
            return (
                <div className="flex flex-wrap gap-1.5">
                    {value.map((item, index) => (
                        <Tag key={index}>{typeof item === 'object' ? JSON.stringify(item) : String(item)}</Tag>
                    ))}
                </div>
            );

        case 'id':
            return <span className="font-mono text-[0.8125rem]">{String(value)}</span>;

        default: {
            const text = String(value);
            if (/^https?:\/\/\S+$/i.test(text)) return <OutLink href={sanitizeUrl(text)}>{text}</OutLink>;
            return text.length > 200 || text.includes('\n') ? <LongText>{text}</LongText> : <>{text}</>;
        }
    }
}

export default ModelDetail;
