import { Field, FieldDescription, FieldError, FieldLabel, Input, cn } from '@ottabase/ui';
import React, { useRef, useState } from 'react';
import { emailProblem } from './email-rule';
import { EmailSent } from './EmailSent';
import { SubmitButton } from './SubmitButton';

export interface MagicLinkFormProps {
    onSubmit: (email: string) => Promise<void>;
    isLoading?: boolean;
    error?: string;
    /** The link was sent: the form gives way to where it went, with "send again" and a way back. */
    success?: boolean;
    /** Called when the person goes back to type another address, so a parent holding `success` can clear it. */
    onReset?: () => void;
    emailLabel?: string;
    submitButtonText?: string;
    /** Said once the link is sent. Default: where it went, and that it works once for 15 minutes. */
    successMessage?: React.ReactNode;
    /** Your own drawing over that message. Default: an envelope. */
    sentPicture?: React.ReactNode;
    /** Controlled address, when the parent needs it too (LoginForm keeps it when the method changes). */
    email?: string;
    onEmailChange?: (email: string) => void;
    /** A bot check (the `useTurnstile` widget) rendered above the submit button. */
    botCheck?: React.ReactNode;
    className?: string;
}

export function MagicLinkForm({
    onSubmit,
    isLoading = false,
    error,
    success = false,
    onReset,
    emailLabel = 'Email',
    submitButtonText = 'Email me a sign-in link',
    successMessage,
    sentPicture,
    email: controlledEmail,
    onEmailChange,
    botCheck,
    className = '',
}: MagicLinkFormProps) {
    const [ownEmail, setOwnEmail] = useState('');
    const [problem, setProblem] = useState<string>();
    // `success` belongs to the parent and may stay true while another address is typed
    const [changing, setChanging] = useState(false);
    const field = useRef<HTMLInputElement>(null);
    const email = controlledEmail ?? ownEmail;

    const setEmail = (value: string) => {
        setOwnEmail(value);
        onEmailChange?.(value);
        setProblem(undefined);
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const next = emailProblem(email);
        setProblem(next);
        if (next) return field.current?.focus();
        await onSubmit(email.trim());
        setChanging(false);
    };

    if (success && !changing) {
        return (
            <EmailSent
                email={email}
                picture={sentPicture}
                onResend={() => onSubmit(email.trim())}
                onChangeEmail={() => {
                    setChanging(true);
                    onReset?.();
                }}
                isLoading={isLoading}
                error={error}
                botCheck={botCheck}
                className={className}
            >
                {successMessage ?? (
                    <>
                        We sent a sign-in link to{' '}
                        <strong className="break-words font-medium text-foreground">{email.trim()}</strong>. It works
                        once, for 15 minutes.
                    </>
                )}
            </EmailSent>
        );
    }

    const said = problem ?? error;
    return (
        <form noValidate onSubmit={handleSubmit} className={cn('flex flex-col gap-5', className)}>
            <Field className="gap-1.5">
                <FieldLabel htmlFor="email">{emailLabel}</FieldLabel>
                <Input
                    ref={field}
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={isLoading}
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={said ? true : undefined}
                    aria-describedby={said ? 'email-error' : 'email-hint'}
                    className="h-11 text-base sm:text-sm"
                />
                {said ? (
                    <FieldError id="email-error">{said}</FieldError>
                ) : (
                    <FieldDescription id="email-hint">No password needed. The link signs you in.</FieldDescription>
                )}
            </Field>

            {botCheck}

            <SubmitButton state={isLoading ? 'busy' : 'idle'} busyLabel="Sending the link">
                {submitButtonText}
            </SubmitButton>
        </form>
    );
}
