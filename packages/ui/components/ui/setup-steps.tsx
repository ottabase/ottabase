import * as React from 'react';
import { Check, RefreshCw } from 'lucide-react';

import { cn } from '@ottabase/ui/lib/utils';
import { Button } from './button';

export interface SetupStepsProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
    /** What is there once the steps are done: "Two values, and the numbers appear here". */
    title: React.ReactNode;
    /** Why it is not there yet. */
    description?: React.ReactNode;
    /** Look again, for somebody who has just done the steps. */
    onCheck?: () => void;
    checking?: boolean;
    /** What else to know, small, under the button. */
    note?: React.ReactNode;
    /** `SetupStep`s, in the order they are done. */
    children: React.ReactNode;
}

/**
 * A page whose feature is not set up: what it will be, and the steps to it on one thread. It takes the place of the page's
 * content, so the page never shows an empty chart beside a command to type.
 */
function SetupSteps({ title, description, onCheck, checking, note, children, className, ...props }: SetupStepsProps) {
    const id = React.useId();
    return (
        <section
            aria-labelledby={id}
            data-slot="setup-steps"
            className={cn('w-full @container/setup', className)}
            {...props}
        >
            <div className="grid gap-x-16 gap-y-10 @3xl/setup:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                <div className="flex flex-col items-start gap-4">
                    <h2
                        id={id}
                        className="text-balance text-xl font-semibold leading-tight tracking-[-0.03em] sm:text-2xl"
                    >
                        {title}
                    </h2>
                    {description && (
                        <div className="text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                            {description}
                        </div>
                    )}
                    {onCheck && (
                        <Button type="button" variant="outline" onClick={onCheck} loading={checking}>
                            <RefreshCw className="draw-line" />
                            Check again
                        </Button>
                    )}
                    {note && <div className="text-pretty text-sm leading-relaxed text-subtle-foreground">{note}</div>}
                </div>
                <ol className="[counter-reset:setup]">{children}</ol>
            </div>
        </section>
    );
}

export interface SetupStepProps extends Omit<React.LiHTMLAttributes<HTMLLIElement>, 'title'> {
    /** The step as an order: "Store the token as a secret". */
    title: React.ReactNode;
    /** Already done: the number gives way to a check. */
    done?: boolean;
}

function SetupStep({ title, done = false, children, className, ...props }: SetupStepProps) {
    return (
        <li
            data-slot="setup-step"
            data-done={done || undefined}
            className={cn(
                'group/step relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 pb-9 [counter-increment:setup] last:pb-0',
                className,
            )}
            {...props}
        >
            {/* The thread runs from one number to the next and ends with the last */}
            <span
                aria-hidden="true"
                className="absolute bottom-1 left-[0.8125rem] top-9 w-px bg-border group-last/step:hidden"
            />
            <span
                aria-hidden="true"
                className={cn(
                    'flex size-7 items-center justify-center rounded-full border border-input font-heading text-[0.8125rem] font-semibold tabular-nums',
                    done ? 'border-primary text-primary' : 'before:content-[counter(setup)]',
                )}
            >
                {done && <Check className="draw-in size-3.5" />}
            </span>
            <div className="flex min-w-0 flex-col gap-3 pt-0.5">
                <h3 className="text-[0.9375rem] font-semibold tracking-[-0.015em]">
                    {title}
                    {done && <span className="sr-only">, done</span>}
                </h3>
                {children}
            </div>
        </li>
    );
}

export { SetupSteps, SetupStep };
