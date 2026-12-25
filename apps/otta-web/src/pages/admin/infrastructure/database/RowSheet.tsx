import {
    Button,
    cn,
    CopyButton,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    useClipboard,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Check, ChevronDown, ChevronUp, Copy, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { asJson, asMoment, keyColumn, type Column } from './tables';

type Row = Record<string, unknown>;

/**
 * One row, whole: every column on its own line, JSON opened up, moments readable. Up and Down (or K and J) walk the page's
 * rows without closing it.
 */
export function RowSheet({
    table,
    columns,
    rows,
    index,
    onIndexChange,
    onDelete,
}: {
    table: string;
    columns: Column[];
    rows: Row[];
    /** Which row of the page is open; null for none. */
    index: number | null;
    onIndexChange: (index: number | null) => void;
    onDelete: (row: Row) => void;
}) {
    const { copy, copied } = useClipboard();
    const bodyRef = useRef<HTMLDivElement>(null);
    // The last row stays on the sheet while it slides away
    const last = useRef<number>(0);
    if (index !== null) last.current = index;
    const at = index ?? last.current;
    const row = rows[at];
    const key = keyColumn(columns);

    const step = (by: number) => {
        const next = at + by;
        if (index === null || next < 0 || next >= rows.length) return;
        onIndexChange(next);
        bodyRef.current?.scrollTo({ top: 0 });
    };

    return (
        <Sheet open={index !== null && Boolean(row)} onOpenChange={(open) => !open && onIndexChange(null)}>
            <SheetContent
                className="gap-0 p-0 sm:max-w-[600px]"
                onKeyDown={(event) => {
                    if (event.ctrlKey || event.metaKey || event.altKey) return;
                    const by = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
                    if (!by) return;
                    event.preventDefault();
                    step(by);
                }}
            >
                {row && (
                    <>
                        <SheetHeader className="flex-row items-center gap-1 space-y-0 border-b py-3 pl-6 pr-14 text-left">
                            <div className="min-w-0 flex-1">
                                <SheetTitle className="truncate font-mono text-[0.9375rem] tracking-[-0.03em]">
                                    {String(row[key] ?? table)}
                                </SheetTitle>
                                <SheetDescription className="text-xs tabular-nums text-muted-foreground">
                                    Row {at + 1} of {rows.length} on this page of{' '}
                                    <span className="font-mono">{table}</span>
                                </SheetDescription>
                            </div>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Previous row"
                                title="Previous row (Up)"
                                disabled={at === 0}
                                onClick={() => step(-1)}
                            >
                                <ChevronUp />
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Next row"
                                title="Next row (Down)"
                                disabled={at >= rows.length - 1}
                                onClick={() => step(1)}
                            >
                                <ChevronDown />
                            </Button>
                        </SheetHeader>
                        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-2">
                            <dl className="m-0">
                                {columns.map((column) => (
                                    <Cell key={column.name} column={column} value={row[column.name]} />
                                ))}
                            </dl>
                        </div>
                        <div className="flex items-center justify-between gap-3 border-t px-6 py-3">
                            <Button
                                variant="ghost"
                                className="-ml-3 text-destructive-text hover:text-destructive-text"
                                onClick={() => onDelete(row)}
                            >
                                <Trash2 className="draw-line" />
                                Delete row
                            </Button>
                            <Button variant="outline" onClick={() => void copy(JSON.stringify(row, null, 2))}>
                                {copied ? <Check className="draw-in" /> : <Copy className="draw-line" />}
                                Copy as JSON
                            </Button>
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}

function Cell({ column, value }: { column: Column; value: unknown }) {
    const json = asJson(value);
    const moment = asMoment(column.name, value);
    const text = value === null || value === undefined ? null : String(value);
    return (
        <div className="group/cell relative border-b py-3 last:border-b-0">
            <dt className="flex items-baseline gap-2">
                <span className="font-mono text-xs font-medium text-foreground">{column.name}</span>
                <span className="font-mono text-[0.6875rem] text-faint-foreground">
                    {column.type.toLowerCase()}
                    {column.pk > 0 && ', primary key'}
                </span>
            </dt>
            <dd className="m-0 mt-1.5 pr-9">
                {text === null ? (
                    <span className="font-mono text-xs italic text-faint-foreground">null</span>
                ) : text === '' ? (
                    <span className="font-mono text-xs italic text-faint-foreground">empty text</span>
                ) : json ? (
                    <CodeBlock
                        code={json}
                        language="json"
                        hideHeader
                        className="-mr-9 max-h-80 overflow-auto text-xs"
                    />
                ) : (
                    <span
                        className={cn(
                            'block max-h-60 overflow-y-auto whitespace-pre-wrap break-words',
                            // Prose reads; an id, a number and a slug are looked at character by character
                            /\s/.test(text) ? 'text-sm leading-relaxed' : 'font-mono text-[0.8125rem] leading-5',
                        )}
                    >
                        {text}
                    </span>
                )}
                {moment && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">{formatDateForUser(moment)}</span>
                )}
            </dd>
            {text && (
                <CopyButton
                    value={text}
                    label={column.name}
                    className="absolute right-0 top-2 opacity-0 transition duration-fast ease-theme focus-visible:opacity-100 group-hover/cell:opacity-100 data-[copied]:opacity-100 [@media(hover:none)]:opacity-100"
                />
            )}
        </div>
    );
}
