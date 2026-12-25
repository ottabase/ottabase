import { ArrowLeft, ArrowRight } from 'lucide-react';

export interface BlogPaginationProps {
    page: number | undefined;
    lastPage: number | undefined;
    isLoading?: boolean;
    showNextPrev?: boolean;
    showPageNumbers?: boolean;
    onPageChange: (page: number) => void;
}

/** Page numbers with an ellipsis: every page up to 7, else first, last and the current page's neighbours. */
function pageNumbers(page: number, lastPage: number): (number | '…')[] {
    if (lastPage <= 7) return Array.from({ length: lastPage }, (_, i) => i + 1);

    const pages: (number | '…')[] = [1];
    if (page > 3) pages.push('…');
    for (let i = Math.max(2, page - 1); i <= Math.min(lastPage - 1, page + 1); i++) pages.push(i);
    if (page < lastPage - 2) pages.push('…');
    pages.push(lastPage);
    return pages;
}

const STEP =
    'inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground transition-colors duration-fast ease-theme hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-60 sm:h-9';

/** Numbered pagination for post lists: previous and next, with the page numbers between them from `md` up. */
export function BlogPagination({
    page = 1,
    lastPage = 1,
    isLoading,
    showNextPrev = true,
    showPageNumbers = true,
    onPageChange,
}: BlogPaginationProps) {
    return (
        <nav
            aria-label="Pagination"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-input pt-4"
        >
            {showNextPrev && (
                <button
                    type="button"
                    onClick={() => page > 1 && onPageChange(page - 1)}
                    disabled={isLoading || page === 1}
                    className={`${STEP} -ml-3`}
                >
                    <ArrowLeft aria-hidden="true" className="draw-line size-4" />
                    Previous
                </button>
            )}

            {showPageNumbers && (
                <>
                    <div className="hidden items-center gap-1 md:flex">
                        {pageNumbers(page, lastPage).map((pageNum, index) =>
                            pageNum === '…' ? (
                                <span
                                    key={`ellipsis-${index}`}
                                    className="w-9 text-center text-sm font-medium text-muted-foreground"
                                >
                                    …
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    key={pageNum}
                                    onClick={() => onPageChange(pageNum)}
                                    disabled={isLoading}
                                    aria-current={pageNum === page ? 'page' : undefined}
                                    className={`h-9 min-w-9 rounded-md px-2 text-sm font-medium tabular-nums transition-colors duration-fast ease-theme focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                                        pageNum === page
                                            ? 'bg-accent text-accent-foreground'
                                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                >
                                    {pageNum}
                                </button>
                            ),
                        )}
                    </div>
                    <p className="text-sm tabular-nums text-muted-foreground md:hidden">
                        {page} of {lastPage}
                    </p>
                </>
            )}

            {showNextPrev && (
                <button
                    type="button"
                    onClick={() => page < lastPage && onPageChange(page + 1)}
                    disabled={isLoading || page === lastPage}
                    className={`${STEP} -mr-3`}
                >
                    Next
                    <ArrowRight aria-hidden="true" className="draw-line size-4" />
                </button>
            )}
        </nav>
    );
}
