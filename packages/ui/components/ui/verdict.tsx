import * as React from 'react';

import { cn } from '@ottabase/ui/lib/utils';
import { Skeleton } from './skeleton';

export interface VerdictProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
    /** The answer in one sentence: "Mail goes out through Resend". */
    title: React.ReactNode;
    /** `bad` when somebody has to act, `warn` when it can wait. A healthy answer has no colour. */
    tone?: 'plain' | 'warn' | 'bad';
    /** What it rests on, in a line or two. */
    description?: React.ReactNode;
    /** The way on, at the end of the line. */
    actions?: React.ReactNode;
    /** Keeps the line's place while the answer is on its way. */
    loading?: boolean;
}

/**
 * What a status page is for, said first: is it all right, and if not, what is wrong. One sentence under the page's
 * header, a step smaller than the title, with what it rests on in `children`. It draws no line: what follows brings its
 * own, as `PageSection` does.
 */
function Verdict({
    title,
    tone = 'plain',
    description,
    actions,
    loading = false,
    children,
    className,
    ...props
}: VerdictProps) {
    return (
        <section
            data-slot="verdict"
            data-tone={tone}
            aria-busy={loading || undefined}
            className={cn('flex flex-col gap-6', className)}
            {...props}
        >
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div className="flex min-w-0 flex-col gap-2">
                    {loading ? (
                        <Skeleton className="h-7 w-80 max-w-full" />
                    ) : (
                        <h2
                            className={cn(
                                'max-w-[36ch] text-balance text-xl font-semibold leading-tight tracking-[-0.03em] sm:text-2xl',
                                tone === 'bad' && 'text-destructive-text',
                                tone === 'warn' && 'text-warning-text',
                            )}
                        >
                            {title}
                        </h2>
                    )}
                    {description && (
                        <div className="max-w-[68ch] text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                            {description}
                        </div>
                    )}
                </div>
                {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
            </div>
            {children}
        </section>
    );
}

export { Verdict };
