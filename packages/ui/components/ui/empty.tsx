import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import type { Tone } from './status-language';

/*
 * Design System v1 empty state: five kinds, one shape. First run (brand tone,
 * the primary action is the whole point), all clear (green, no action), error
 * (red, say what is safe and offer retry), locked (smoke, what unlocks it),
 * no match (neutral, echo the query). Titles are plain sentences; the second
 * line names the way out. `dashed` (default) stands on its own; `plain` sits
 * inside a card that already has edges.
 */
const emptyVariants = cva(
    'flex flex-col items-center justify-center gap-2 overflow-hidden px-5 py-12 text-center text-subtle-foreground',
    {
        variants: {
            variant: {
                dashed: 'rounded-xl border border-dashed border-input',
                default: 'rounded-xl border border-dashed border-input',
                plain: '',
            },
        },
        defaultVariants: {
            variant: 'default',
        },
    },
);

export interface EmptyProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof emptyVariants> {
    tone?: Tone;
}

const Empty = React.forwardRef<HTMLDivElement, EmptyProps>(({ className, variant, tone, ...props }, ref) => (
    <div
        ref={ref}
        data-slot="empty"
        data-variant={variant ?? 'default'}
        data-tone={tone}
        className={cn(emptyVariants({ variant }), className)}
        {...props}
    />
));
Empty.displayName = 'Empty';

const EmptyIcon = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className, ...props }, ref) => (
        <div
            ref={ref}
            data-slot="empty-icon"
            className={cn(
                // The icon sits on the line: a hairline runs into it from both sides, and its stroke draws once
                'draw-in relative mb-3 flex size-12 items-center justify-center rounded-xl border bg-card text-foreground shadow-sm before:absolute before:right-[calc(100%+1px)] before:top-1/2 before:h-px before:w-40 before:bg-linear-to-l before:from-input before:to-transparent after:absolute after:left-[calc(100%+1px)] after:top-1/2 after:h-px after:w-40 after:bg-linear-to-r after:from-input after:to-transparent [[data-tone]_&]:bg-[color:var(--t-bg)] [[data-tone]_&]:text-[color:var(--t-fg)] [&_svg]:size-6',
                className,
            )}
            {...props}
        />
    ),
);
EmptyIcon.displayName = 'EmptyIcon';

export interface EmptyTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
    /** 1 when it is all the page says, so the page still has a heading. Looks the same. */
    level?: 1 | 2 | 3;
}

const EmptyTitle = React.forwardRef<HTMLHeadingElement, EmptyTitleProps>(({ className, level = 3, ...props }, ref) => {
    const Heading = `h${level}` as const;
    return (
        <Heading
            ref={ref}
            data-slot="empty-title"
            className={cn('font-heading text-base font-semibold tracking-[-0.02em] text-foreground', className)}
            {...props}
        />
    );
});
EmptyTitle.displayName = 'EmptyTitle';

const EmptyDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
    ({ className, ...props }, ref) => (
        <p
            ref={ref}
            data-slot="empty-description"
            className={cn('max-w-[38ch] text-pretty text-sm text-subtle-foreground', className)}
            {...props}
        />
    ),
);
EmptyDescription.displayName = 'EmptyDescription';

const EmptyContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className, ...props }, ref) => (
        <div
            ref={ref}
            data-slot="empty-content"
            className={cn('mt-2 flex flex-wrap items-center justify-center gap-2', className)}
            {...props}
        />
    ),
);
EmptyContent.displayName = 'EmptyContent';

export { Empty, EmptyContent, EmptyDescription, EmptyIcon, EmptyTitle };
