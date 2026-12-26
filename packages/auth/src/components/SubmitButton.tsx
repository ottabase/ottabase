import { Button, Spinner, cn } from '@ottabase/ui';
import { Check } from 'lucide-react';
import React from 'react';

export type SubmitState = 'idle' | 'busy' | 'done';

export interface SubmitButtonProps extends Omit<React.ComponentProps<typeof Button>, 'loading' | 'asChild'> {
    /** What the form is doing. The button says it, in its own place, and the form does not move. */
    state?: SubmitState;
    busyLabel?: React.ReactNode;
    doneLabel?: React.ReactNode;
}

/**
 * The one button of a sign-in form. It turns into the state of the request: what it will do, doing it, done. Until it
 * rests again it takes no press, and it keeps the keyboard focus, which `disabled` would throw away.
 */
export function SubmitButton({
    state = 'idle',
    busyLabel,
    doneLabel,
    disabled,
    className,
    children,
    ...props
}: SubmitButtonProps) {
    const resting = state === 'idle';
    return (
        <Button
            type="submit"
            size="lg"
            data-state={state}
            aria-busy={state === 'busy' || undefined}
            aria-disabled={!resting || undefined}
            disabled={disabled}
            className={cn('w-full text-[0.9375rem]', !resting && 'disabled:opacity-100', className)}
            {...props}
            {...(!resting && { onClick: (event: React.MouseEvent) => event.preventDefault() })}
        >
            {state === 'busy' && <Spinner aria-hidden="true" role={undefined} aria-label={undefined} />}
            {state === 'done' && <Check key="done" className="draw-in" aria-hidden="true" />}
            <span aria-live="polite">
                {state === 'busy' ? (busyLabel ?? children) : state === 'done' ? (doneLabel ?? children) : children}
            </span>
        </Button>
    );
}
