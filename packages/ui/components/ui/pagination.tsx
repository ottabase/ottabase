'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Slot } from '@radix-ui/react-slot';

import { cn } from '@ottabase/ui/lib/utils';
import { ButtonProps, buttonVariants } from './button';
import { GlideMarker, useGlide } from './glide';

const Pagination = ({ className, ...props }: React.ComponentProps<'nav'>) => (
    <nav
        role="navigation"
        aria-label="pagination"
        data-slot="pagination"
        className={cn('mx-auto flex w-full justify-center', className)}
        {...props}
    />
);
Pagination.displayName = 'Pagination';

const PaginationContent = React.forwardRef<HTMLUListElement, React.ComponentProps<'ul'>>(
    ({ className, ...props }, ref) => {
        const glide = useGlide<HTMLDivElement>();
        return (
            <div ref={glide} className="relative isolate">
                <GlideMarker />
                <ul
                    ref={ref}
                    data-slot="pagination-content"
                    className={cn('flex flex-row items-center gap-1', className)}
                    {...props}
                />
            </div>
        );
    },
);
PaginationContent.displayName = 'PaginationContent';

const PaginationItem = React.forwardRef<HTMLLIElement, React.ComponentProps<'li'>>(({ className, ...props }, ref) => (
    <li ref={ref} data-slot="pagination-item" className={cn('', className)} {...props} />
));
PaginationItem.displayName = 'PaginationItem';

type PaginationLinkProps = {
    isActive?: boolean;
    asChild?: boolean;
} & Pick<ButtonProps, 'size'> &
    React.ComponentProps<'a'>;

const PaginationLink = React.forwardRef<HTMLAnchorElement, PaginationLinkProps>(
    ({ className, isActive, size = 'icon', asChild, ...props }, ref) => {
        const Comp = asChild ? Slot : 'a';
        return (
            <Comp
                ref={ref}
                aria-current={isActive ? 'page' : undefined}
                data-slot="pagination-link"
                data-variant="ghost"
                data-glide-item=""
                data-size={size ?? 'default'}
                className={cn(
                    buttonVariants({
                        variant: 'ghost',
                        size,
                    }),
                    'tabular-nums hover:bg-transparent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground',
                    className,
                )}
                {...props}
            />
        );
    },
);
PaginationLink.displayName = 'PaginationLink';

const PaginationPrevious = React.forwardRef<HTMLAnchorElement, React.ComponentProps<typeof PaginationLink>>(
    ({ className, ...props }, ref) => (
        <PaginationLink
            ref={ref}
            aria-label="Go to previous page"
            size="default"
            className={cn('gap-1 pl-2.5', className)}
            {...props}
        >
            <ChevronLeft className="h-4 w-4" />
            <span className="max-sm:sr-only">Previous</span>
        </PaginationLink>
    ),
);
PaginationPrevious.displayName = 'PaginationPrevious';

const PaginationNext = React.forwardRef<HTMLAnchorElement, React.ComponentProps<typeof PaginationLink>>(
    ({ className, ...props }, ref) => (
        <PaginationLink
            ref={ref}
            aria-label="Go to next page"
            size="default"
            className={cn('gap-1 pr-2.5', className)}
            {...props}
        >
            <span className="max-sm:sr-only">Next</span>
            <ChevronRight className="h-4 w-4" />
        </PaginationLink>
    ),
);
PaginationNext.displayName = 'PaginationNext';

const PaginationEllipsis = ({ className, ...props }: React.ComponentProps<'span'>) => (
    <span
        data-slot="pagination-ellipsis"
        className={cn('flex h-(--control) w-(--control) items-center justify-center', className)}
        {...props}
    >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
        <span className="sr-only">More pages</span>
    </span>
);
PaginationEllipsis.displayName = 'PaginationEllipsis';

export {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
};
