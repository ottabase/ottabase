import { Field, FieldError, FieldLabel, PasswordInput, Progress, cn } from '@ottabase/ui';
import { ArrowBigUpDash } from 'lucide-react';
import React, { useId, useState } from 'react';
import { checkPassword, inWords } from './password-rule';

/**
 * How far a new password is from being accepted, as a bar: it fills with every character that helps and turns green
 * once the server would take it. Under it, in words, what is still missing. Give the field `aria-describedby={id}`.
 */
export function PasswordMeter({ password, id, className }: { password: string; id?: string; className?: string }) {
    const { accepted, missing, progress } = checkPassword(password);
    return (
        <div
            data-slot="password-meter"
            data-accepted={accepted || undefined}
            className={cn('flex flex-col gap-1.5', className)}
        >
            {/* The words below say it to everybody */}
            <Progress
                aria-hidden="true"
                value={progress * 100}
                className={cn(
                    'h-1',
                    accepted
                        ? '[&>[data-slot=progress-indicator]]:bg-success'
                        : '[&>[data-slot=progress-indicator]]:bg-subtle-foreground',
                )}
            />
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
    /** For a new password: shows how close it is to being accepted. */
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
                {showStrength && (
                    <PasswordMeter id={`${id}-strength`} password={String(value ?? '')} className="pt-1" />
                )}
            </Field>
        );
    },
);
PasswordField.displayName = 'PasswordField';
