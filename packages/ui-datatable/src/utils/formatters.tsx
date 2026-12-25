// ============================================================
// @ottabase/ui-datatable - Cell Formatters
// ============================================================
// One look per kind of value, so a column reads the same in every list
// ============================================================

import { Tag } from '@ottabase/ui';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Check, ExternalLink } from 'lucide-react';
import type React from 'react';

/** Nothing in this cell. A dash to the eye, a word to a screen reader. */
export function EmptyCell() {
    return (
        <span className="text-faint-foreground">
            <span aria-hidden="true">–</span>
            <span className="sr-only">Empty</span>
        </span>
    );
}

/**
 * Format a cell value based on a named format.
 * Returns a React node for rendering.
 */
export function formatCellValue(
    value: unknown,
    format: 'date' | 'datetime' | 'boolean' | 'currency' | 'percentage' | 'image' | 'link' | 'badge',
    options: { currency?: string } = {},
): React.ReactNode {
    if (value === null || value === undefined) return <EmptyCell />;

    switch (format) {
        // Dates follow the signed-in user's locale and timezone (see @ottabase/utils/timezone);
        // the raw value sits in the tooltip for anyone who needs the exact instant.
        case 'date':
        case 'datetime':
            return (
                <span title={String(value)}>
                    {formatDateForUser(value as string | number | Date, format) || String(value)}
                </span>
            );

        case 'boolean':
            return value ? (
                <span className="inline-flex items-center gap-1.5">
                    <Check aria-hidden="true" className="size-4 text-success" />
                    Yes
                </span>
            ) : (
                <span className="text-muted-foreground">No</span>
            );

        case 'currency':
            return new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: options.currency ?? 'USD',
            }).format(Number(value));

        case 'percentage':
            return `${Number(value).toFixed(1)}%`;

        case 'image':
            // Cell values are untrusted data: only allowlisted schemes reach src/href
            return (
                <img
                    src={sanitizeUrl(String(value))}
                    alt=""
                    className="size-8 rounded-sm object-cover ring-1 ring-border"
                />
            );

        case 'link':
            return (
                <a
                    href={sanitizeUrl(String(value))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-sm text-accent-foreground"
                    onClick={(e) => e.stopPropagation()}
                >
                    <span className="link-line truncate">{String(value).replace(/^https?:\/\//, '')}</span>
                    <ExternalLink aria-hidden="true" className="draw-line size-3.5 shrink-0" />
                </a>
            );

        case 'badge':
            return <Tag>{String(value)}</Tag>;

        default:
            return String(value);
    }
}
