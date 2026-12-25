// ============================================================
// @ottabase/forms - Shared parts
// ============================================================
// What the list, the record and the form of any model have in common,
// so ModelCrud and CrudHub read as one tool.
// ============================================================

import { cn, LoadFailed as Failed, Skeleton } from '@ottabase/ui';
import { Check, ExternalLink } from 'lucide-react';
import React from 'react';

export function YesNo({ value }: { value: boolean }) {
    return value ? (
        <span className="inline-flex items-center gap-1.5 align-top text-success-text">
            <Check aria-hidden="true" className="size-3.5 [stroke-width:2.5]" />
            Yes
        </span>
    ) : (
        <span className="text-muted-foreground">No</span>
    );
}

export function OutLink({ href, title, children }: { href: string; title?: string; children: React.ReactNode }) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={title}
            // Inside a table row, a press on the link is not a press on the row
            onClick={(event) => event.stopPropagation()}
            className="inline-flex max-w-full items-center gap-1.5 text-accent-foreground"
        >
            <span className="link-line min-w-0 truncate">{children}</span>
            <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
            <span className="sr-only">opens in a new tab</span>
        </a>
    );
}

/** Text of any length as it was written, folded past a dozen lines. */
export function LongText({ children }: { children: string }) {
    return <div className="max-h-72 max-w-[68ch] overflow-y-auto whitespace-pre-wrap leading-relaxed">{children}</div>;
}

/** What a record holds: a name and a value on each line, the same on a page, in a sheet and on a phone. */
export function RecordFacts({ className, children }: { className?: string; children: React.ReactNode }) {
    return <dl className={cn('@container m-0 min-w-0 text-sm', className)}>{children}</dl>;
}

export function RecordFact({
    label,
    hint,
    children,
}: {
    label: string;
    /** What the field is for, on the label's tooltip: a record is read for its values. */
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="grid gap-x-8 gap-y-1 border-t py-3 first:border-t-0 first:pt-0 @md:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="text-muted-foreground" title={hint}>
                {label}
            </dt>
            <dd className="m-0 min-w-0 break-words text-foreground">{children}</dd>
        </div>
    );
}

export function RecordSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
    return (
        <div aria-busy="true" className={cn('flex flex-col', className)}>
            <span className="sr-only">Loading</span>
            {Array.from({ length: rows }, (_, index) => (
                <div key={index} className="flex gap-8 border-t py-3.5 first:border-t-0 first:pt-0">
                    <Skeleton className="h-4 w-24 shrink-0" />
                    <Skeleton className="h-4" style={{ width: `${[58, 34, 72, 26, 48, 40][index % 6]}%` }} />
                </div>
            ))}
        </div>
    );
}

/** What did not load, in the server's words, and a way to ask again unless the answer would be the same. */
export function LoadFailed({
    what,
    error,
    fallback = 'The server did not answer.',
    onRetry,
    retrying,
}: {
    /** The start of the sentence: "The posts". */
    what: string;
    error: Error | null | undefined;
    fallback?: string;
    onRetry?: () => void;
    retrying?: boolean;
}) {
    const denied = (error as (Error & { status?: unknown }) | null | undefined)?.status === 403;
    return (
        <Failed
            what={what}
            reason={
                denied
                    ? 'Your account may not open this. An administrator can change that.'
                    : error?.message || fallback
            }
            onRetry={denied ? undefined : onRetry}
            retrying={retrying}
        />
    );
}
