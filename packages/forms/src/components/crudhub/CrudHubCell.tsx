// ============================================================
// @ottabase/forms - CrudHub cell renderer
// ============================================================
// One renderer for list cells and detail values. Priority:
//   1. a client renderer registered for `entity.field`
//   2. the title field links to details (+ pencil to edit)
//   3. by type/format (id, boolean, date, json, url, code, array/object)
//   4. empties: nothing in a list, where a column of "null" is noise; typed on the record's own page,
//      where an admin must tell '' from [].
// ============================================================

import type { ModelFieldDescriptor } from '@ottabase/ottaorm';
import { Tag } from '@ottabase/ui';
import { JsonEditor, type JsonValue as JsonEditorValue } from '@ottabase/ui/json-editor';
import { Popover, PopoverContent, PopoverTrigger } from '@ottabase/ui/popover';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Pencil } from 'lucide-react';
import React from 'react';
import { LongText, OutLink, YesNo } from '../parts';

export type CrudHubRenderer = (value: unknown, row: Record<string, unknown>, mode: CrudHubCellMode) => React.ReactNode;
export type CrudHubCellMode = 'table' | 'details';

const renderers = new Map<string, CrudHubRenderer>();

/**
 * Register a client renderer for one field: `registerCrudHubRenderer('posts.status', (v) => <Badge>{v}</Badge>)`.
 * Server `valueRenderer` functions cannot travel to the browser; this is the client-side counterpart.
 */
export function registerCrudHubRenderer(key: `${string}.${string}`, renderer: CrudHubRenderer): void {
    renderers.set(key, renderer);
}

export function getCrudHubRenderer(entity: string, field: string): CrudHubRenderer | undefined {
    return renderers.get(`${entity}.${field}`);
}

const EMPTY_CLASS = 'font-mono text-xs italic text-faint-foreground';
/** A value a person can press: an id to copy, an object to open. */
const VALUE_BUTTON =
    'relative inline-flex h-6 max-w-full items-center truncate rounded-sm border bg-muted px-1.5 font-mono text-xs text-subtle-foreground transition duration-fast ease-theme after:absolute after:-inset-1 hover:border-input hover:bg-secondary hover:text-foreground';
const MUTED = 'text-muted-foreground';

/** `null`, `—` (undefined), `''`, `[]`, `{}` as visible, typed empties. Returns null when the value is not empty. */
export function emptyLabel(value: unknown): string | null {
    if (value === null) return 'null';
    if (value === undefined) return '—';
    if (value === '') return "''";
    if (Array.isArray(value) && value.length === 0) return '[]';
    if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value as object).length === 0) return '{}';
    return null;
}

/** `abcd…wxyz` for long ids in tables; the full id in details and in the tooltip. */
export function shortId(value: string, mode: CrudHubCellMode): string {
    if (mode === 'details' || value.length <= 12) return value;
    return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function middleTruncate(text: string, max = 48): string {
    if (text.length <= max) return text;
    const half = Math.floor((max - 1) / 2);
    return `${text.slice(0, half)}…${text.slice(-half)}`;
}

function isHttpUrl(value: string): boolean {
    return /^https?:\/\/\S+$/i.test(value);
}

export interface CrudHubCellProps {
    entity: string;
    fieldKey: string;
    field: ModelFieldDescriptor | undefined;
    value: unknown;
    row: Record<string, unknown>;
    mode?: CrudHubCellMode;
    /** When set, the title field renders as this link (details) plus a pencil to `editHref`. */
    titleHref?: string;
    editHref?: string;
    onNavigate?: (path: string) => void;
    onCopy?: (text: string) => void;
}

export function CrudHubCell({
    entity,
    fieldKey,
    field,
    value,
    row,
    mode = 'table',
    titleHref,
    editHref,
    onNavigate,
    onCopy,
}: CrudHubCellProps) {
    const custom = getCrudHubRenderer(entity, fieldKey);
    if (custom) return <>{custom(value, row, mode)}</>;

    const empty = emptyLabel(value);
    if (empty !== null) {
        return mode === 'table' ? <span className="sr-only">Empty</span> : <span className={EMPTY_CLASS}>{empty}</span>;
    }

    const go = (path: string) => (e: React.MouseEvent) => {
        if (!onNavigate) return;
        e.preventDefault();
        e.stopPropagation();
        onNavigate(path);
    };

    if (titleHref && mode === 'table') {
        return (
            <span className="flex max-w-[26rem] items-center gap-1">
                <a
                    href={titleHref}
                    onClick={go(titleHref)}
                    title={String(value)}
                    className="link-line min-w-0 truncate font-medium text-foreground"
                >
                    {String(value)}
                </a>
                {editHref && (
                    <a
                        href={editHref}
                        onClick={go(editHref)}
                        aria-label="Edit"
                        data-icon-tip=""
                        // It takes no room on the line's height, and a finger never needs it: the row menu has Edit too
                        className="relative -my-1 grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground opacity-0 transition duration-fast ease-theme after:absolute after:-inset-1 hover:bg-secondary hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100"
                    >
                        <Pencil aria-hidden="true" className="draw-line size-3.5" />
                    </a>
                )}
            </span>
        );
    }

    const format = field?.tableConfig?.format;
    const type = field?.type;

    if (type === 'id' || (format === undefined && fieldKey === 'id')) {
        const full = String(value);
        return (
            <button
                type="button"
                title={`Copy ${full}`}
                onClick={(e) => {
                    e.stopPropagation();
                    onCopy?.(full);
                }}
                className={VALUE_BUTTON}
            >
                {shortId(full, mode)}
            </button>
        );
    }

    if (type === 'boolean' || format === 'boolean' || typeof value === 'boolean') {
        return <YesNo value={Boolean(value)} />;
    }

    // A column the model does not describe still says what it is by its name: `updatedAt` holds a moment
    const moment = !field && /(At|_at)$/.test(fieldKey) && (typeof value === 'number' ? value > 1e11 : true);
    if (type === 'date' || type === 'datetime' || format === 'date' || format === 'datetime' || moment) {
        const style =
            type === 'date' || format === 'date' ? 'date' : mode === 'details' && !moment ? 'long' : 'datetime';
        const raw = value instanceof Date ? value.toISOString() : String(value);
        return (
            <span title={raw} className="whitespace-nowrap tabular-nums">
                {formatDateForUser(value as string | number | Date, style) || raw}
            </span>
        );
    }

    if (type === 'json' || (typeof value === 'object' && value !== null)) {
        return <JsonValue value={value} mode={mode} />;
    }

    if (format === 'image' && typeof value === 'string') {
        return <img src={sanitizeUrl(value)} alt="" className="size-8 rounded-sm border object-cover" />;
    }

    if (typeof value === 'string' && (format === 'link' || isHttpUrl(value))) {
        return (
            <OutLink href={sanitizeUrl(value)} title={value}>
                {mode === 'details' ? value : middleTruncate(value)}
            </OutLink>
        );
    }

    if (format === 'currency' || format === 'percentage') {
        const number = Number(value);
        return (
            <span className="tabular-nums">{format === 'currency' ? number.toFixed(2) : `${number.toFixed(1)}%`}</span>
        );
    }

    // One of a known few shows its name, as a tag the eye can run down
    const option = field?.formConfig?.options?.find((candidate) => String(candidate.id) === String(value));
    if (option) return <Tag>{option.name}</Tag>;

    const text = String(value);
    // An id that points at another record: short in a list, whole on the record's own page
    if (UUID.test(text)) {
        return (
            <span title={text} className="font-mono text-xs text-subtle-foreground">
                {shortId(text, mode)}
            </span>
        );
    }
    if (mode === 'details' && (text.length > 200 || text.includes('\n'))) return <LongText>{text}</LongText>;
    if (mode === 'table' && text.length > 80) {
        return <span title={text}>{`${text.slice(0, 77)}…`}</span>;
    }
    return <span>{text}</span>;
}

/** Arrays and objects: compact inline in tables with a popover viewer; a read-only JsonEditor tree in details. */
function JsonValue({ value, mode }: { value: unknown; mode: CrudHubCellMode }) {
    const pretty = JSON.stringify(value, null, 2);
    if (mode === 'details') {
        return (
            <JsonEditor
                readOnly
                value={value as JsonEditorValue}
                collapseAtDepth={2}
                className="max-h-72 overflow-auto"
            />
        );
    }
    // A table cell keeps the light quick-look popover: a full tree viewer per cell would be heavy.
    // It is drawn outside the table (a portal), because the table's container clips what is inside it.
    const preview = inlinePreview(value);
    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    title={pretty.length > 400 ? `${pretty.slice(0, 400)}…` : pretty}
                    className={VALUE_BUTTON}
                >
                    {preview}
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className="max-h-72 w-[22rem] overflow-auto p-4 text-left"
                onClick={(e) => e.stopPropagation()}
            >
                <pre className="font-mono text-xs leading-relaxed">
                    <code>{pretty}</code>
                </pre>
            </PopoverContent>
        </Popover>
    );
}

function inlinePreview(value: unknown): React.ReactNode {
    const punct = (s: string) => <span className={MUTED}>{s}</span>;
    const scalar = (v: unknown) =>
        typeof v === 'object' && v !== null ? (Array.isArray(v) ? '[…]' : '{…}') : String(v);
    if (Array.isArray(value)) {
        const shown = value.slice(0, 3).map(scalar).join(', ');
        return (
            <>
                {punct('[')}
                {shown}
                {value.length > 3 ? punct(`, +${value.length - 3}`) : null}
                {punct(']')}
            </>
        );
    }
    const entries = Object.entries(value as Record<string, unknown>);
    const shown = entries
        .slice(0, 2)
        .map(([k, v]) => `${k}: ${scalar(v)}`)
        .join(', ');
    return (
        <>
            {punct('{')}
            {shown}
            {entries.length > 2 ? punct(`, +${entries.length - 2}`) : null}
            {punct('}')}
        </>
    );
}
