'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import * as React from 'react';

import { Button } from './button';

export interface PagerProps {
    page: number;
    totalPages: number;
    total: number;
    /** Plural: "people", "events". */
    noun: string;
    onPage: (page: number) => void;
    /** A control beside the count, such as rows per page. It keeps the pager on screen for a single page. */
    children?: React.ReactNode;
}

/**
 * Where you are in a long list, and the way on. Nothing while everything fits on one page. For numbered pages use
 * `Pagination`.
 */
export function Pager({ page, totalPages, total, noun, onPage, children }: PagerProps) {
    if (totalPages <= 1 && !children) return null;
    return (
        <div
            data-slot="pager"
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted-foreground"
        >
            <div className="flex items-center gap-4">
                <span className="tabular-nums">
                    Page {page} of {Math.max(totalPages, 1)}, {total.toLocaleString()} {noun}
                </span>
                {children}
            </div>
            {totalPages > 1 && (
                <div className="flex items-center gap-1">
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Previous page"
                        disabled={page <= 1}
                        onClick={() => onPage(page - 1)}
                    >
                        <ChevronLeft />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Next page"
                        disabled={page >= totalPages}
                        onClick={() => onPage(page + 1)}
                    >
                        <ChevronRight />
                    </Button>
                </div>
            )}
        </div>
    );
}
