import { Field, FieldError, FieldLabel, PasswordInput, cn } from '@ottabase/ui';
import { ArrowBigUpDash } from 'lucide-react';
import React, { useId, useState } from 'react';
import { checkPassword, inWords } from './password-rule';

const LINE = 'M3 11H350L359 19L380 3';
/** Where the line stops short of its last turn: only an accepted password gets the check. */
const BEFORE_THE_CHECK = 0.9;

/**
 * A new password as a line being drawn: it runs further with every character that helps, and ends in a check once the
 * server would accept it. Under it, in words, what is still missing. Give the field `aria-describedby={id}`.
 */
export function PasswordLine({ password, id, className }: { password: string; id?: string; className?: string }) {
    const { accepted, missing, progress } = checkPassword(password);
    const drawn = accepted ? 1 : progress * BEFORE_THE_CHECK;
    return (
        <div
            data-slot="password-line"
            data-accepted={accepted || undefined}
            className={cn('flex flex-col gap-1', className)}
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 384 22"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={cn('h-auto w-full max-w-sm', accepted ? 'text-success' : 'text-subtle-foreground')}
            >
                <path d={LINE} className="text-border" />
                <path
                    d={LINE}
                    pathLength={1}
                    style={{
                        strokeDasharray: '1 2',
                        strokeDashoffset: 1 - drawn,
                        // A round cap would leave a dot at the start of an empty line
                        opacity: drawn > 0 ? 1 : 0,
                        transition:
                            'stroke-dashoffset var(--duration-slow, 360ms) var(--ease, ease), stroke var(--duration-normal, 200ms) ease',
                    }}
                />
            </svg>
            <p id={id} aria-live="polite" className="text-xs leading-relaxed text-muted-foreground">
                {!password
                    ? '8 or more characters: both cases, a number, a symbol.'
                    : accepted
                      ? 'That meets every rule. Longer is stronger.'
                      : `Still needs ${inWords(missing)}.`}
            </p>
        </div>
    );
}

export interface PasswordFieldProps extends Omit<
    React.ComponentProps<typeof PasswordInput>,
    'requirements' | 'inputClassName'
> {
    label: React.ReactNode;
    /** Beside the label: "Forgot password?". */
    action?: React.ReactNode;
    /** Said under the field, which turns red. */
    error?: React.ReactNode;
    /** For a new password: draws how close it is to being accepted. */
    showStrength?: boolean;
}

/** A password field with its label, a button to see what was typed, a word when Caps Lock is on, and its own error. */
export const PasswordField = React.forwardRef<HTMLInputElement, PasswordFieldProps>(
    (
        {
            label,
            action,
            error,
            showStrength = false,
            className,
            id: givenId,
            value,
            onKeyDown,
            onKeyUp,
            onBlur,
            ...props
        },
        ref,
    ) => {
        const ownId = useId();
        const id = givenId ?? ownId;
        const [capsLock, setCapsLock] = useState(false);
        const readCapsLock = (event: React.KeyboardEvent) => setCapsLock(!!event.getModifierState?.('CapsLock'));
        const described = [props['aria-describedby'], showStrength && `${id}-strength`, error && `${id}-error`]
            .filter(Boolean)
            .join(' ');

        return (
            <Field className="gap-1.5">
                <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3">
                    <FieldLabel htmlFor={id}>{label}</FieldLabel>
                    {action}
                </div>
                <div className="relative">
                    <PasswordInput
                        ref={ref}
                        id={id}
                        value={value}
                        aria-invalid={error ? true : undefined}
                        {...props}
                        aria-describedby={described || undefined}
                        onKeyDown={(event) => {
                            // The Caps Lock key itself reports the state before it changes; its key-up has the new one
                            if (event.key !== 'CapsLock') readCapsLock(event);
                            onKeyDown?.(event);
                        }}
                        onKeyUp={(event) => {
                            readCapsLock(event);
                            onKeyUp?.(event);
                        }}
                        onBlur={(event) => {
                            setCapsLock(false);
                            onBlur?.(event);
                        }}
                        className={cn('h-11', className)}
                        inputClassName={cn('text-base sm:text-sm', capsLock && 'pr-28')}
                    />
                    <span
                        role="status"
                        className="pointer-events-none absolute inset-y-0 right-11 flex items-center gap-1 text-xs font-medium text-warning-text"
                    >
                        {capsLock && (
                            <>
                                <ArrowBigUpDash className="size-4" aria-hidden="true" />
                                Caps Lock is on
                            </>
                        )}
                    </span>
                </div>
                {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
                {showStrength && <PasswordLine id={`${id}-strength`} password={String(value ?? '')} className="pt-1" />}
            </Field>
        );
    },
);
PasswordField.displayName = 'PasswordField';
