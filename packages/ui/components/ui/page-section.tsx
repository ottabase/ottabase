import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';

/*
 * One part of a page: a heading, a line about it, and what it holds, under a hairline. It is how a page is divided on the
 * sheet. Reach for a Card only when a thing is an object of its own (something you could pick up and move); a page cut
 * into cards is a page with no hierarchy.
 *
 * `split` puts the words on the left and the controls on the right, for settings and long forms.
 */
export interface PageSectionProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
    title: React.ReactNode;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    split?: boolean;
}

export function PageSection({
    title,
    description,
    actions,
    split = false,
    className,
    children,
    ...props
}: PageSectionProps) {
    const headingId = React.useId();
    return (
        <section
            data-slot="page-section"
            data-split={split || undefined}
            aria-labelledby={headingId}
            className={cn(
                'border-t pt-8 first:border-t-0 first:pt-0 [header+&]:border-t-0 [header+&]:pt-0',
                // By the room it has, not by the window: beside a rail, a tablet leaves as little as a phone
                split ? '@container/section' : 'flex flex-col gap-5',
                className,
            )}
            {...props}
        >
            <Body split={split}>
                <div
                    data-slot="page-section-head"
                    className={cn(
                        'flex flex-wrap justify-between gap-x-6 gap-y-3',
                        split ? 'flex-col justify-start' : 'items-end',
                    )}
                >
                    <div className="flex min-w-0 flex-col gap-1">
                        <h2 id={headingId} className="text-lg font-semibold leading-snug tracking-[-0.025em]">
                            {title}
                        </h2>
                        {description ? (
                            <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
                        ) : null}
                    </div>
                    {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
                </div>
                <div data-slot="page-section-body" className="min-w-0">
                    {children}
                </div>
            </Body>
        </section>
    );
}

/** The two columns are one box inside the section: a container cannot measure itself. */
function Body({ split, children }: { split: boolean; children: React.ReactNode }) {
    if (!split) return children;
    return (
        <div className="grid gap-x-12 gap-y-5 @2xl/section:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">{children}</div>
    );
}
