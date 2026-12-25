import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from '@ottabase/ui';
import { useState, type MouseEvent } from 'react';

const LAST = 12;

export default function PaginationExample() {
    const [page, setPage] = useState(3);
    const go = (to: number) => (event: MouseEvent) => {
        event.preventDefault();
        setPage(Math.min(LAST, Math.max(1, to)));
    };
    const near = [page - 1, page, page + 1].filter((number) => number > 1 && number < LAST);
    return (
        <Pagination>
            <PaginationContent>
                <PaginationItem>
                    <PaginationPrevious
                        className="max-sm:[&_span]:sr-only"
                        href="#pagination"
                        aria-disabled={page === 1}
                        onClick={go(page - 1)}
                    />
                </PaginationItem>
                {[1, ...near, LAST].map((number, index, all) => (
                    <PaginationItem key={number} className="flex">
                        {index > 0 && number - all[index - 1] > 1 && <PaginationEllipsis />}
                        <PaginationLink href="#pagination" isActive={number === page} onClick={go(number)}>
                            {number}
                        </PaginationLink>
                    </PaginationItem>
                ))}
                <PaginationItem>
                    <PaginationNext
                        className="max-sm:[&_span]:sr-only"
                        href="#pagination"
                        aria-disabled={page === LAST}
                        onClick={go(page + 1)}
                    />
                </PaginationItem>
            </PaginationContent>
        </Pagination>
    );
}
