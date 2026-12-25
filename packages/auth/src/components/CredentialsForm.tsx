import { Button, Checkbox, Field, FieldError, FieldLabel, Input, Label, cn } from '@ottabase/ui';
import React, { useEffect, useRef, useState } from 'react';
import { emailProblem } from './email-rule';
import { PasswordField } from './PasswordField';
import { SubmitButton } from './SubmitButton';

export interface CredentialsFormProps {
    onSubmit: (credentials: { email: string; password: string; rememberMe: boolean }) => Promise<void>;
    isLoading?: boolean;
    /** Signed in: the button says so while the next page loads. */
    isSuccess?: boolean;
    /** Why the last try failed. Said under the password, never which of the two was wrong. */
    error?: string;
    emailLabel?: string;
    passwordLabel?: string;
    submitButtonText?: string;
    showForgotPassword?: boolean;
    /** Gets the address typed so far, so nobody types it twice. */
    onForgotPassword?: (email: string) => void;
    showRememberMe?: boolean;
    rememberMeLabel?: string;
    defaultRememberMe?: boolean;
    /** Controlled "Remember me", when the parent needs it too (LoginForm hands it to the passkey button). */
    rememberMe?: boolean;
    onRememberMeChange?: (rememberMe: boolean) => void;
    /** Controlled address, when the parent needs it too (LoginForm keeps it when the method changes). */
    email?: string;
    onEmailChange?: (email: string) => void;
    /** A bot check (the `useTurnstile` widget) rendered above the submit button. */
    botCheck?: React.ReactNode;
    className?: string;
}

export function CredentialsForm({
    onSubmit,
    isLoading = false,
    isSuccess = false,
    error,
    emailLabel = 'Email',
    passwordLabel = 'Password',
    submitButtonText = 'Sign in',
    showForgotPassword = false,
    onForgotPassword,
    showRememberMe = true,
    rememberMeLabel = 'Remember me',
    defaultRememberMe = true,
    rememberMe: controlledRememberMe,
    onRememberMeChange,
    email: controlledEmail,
    onEmailChange,
    botCheck,
    className = '',
}: CredentialsFormProps) {
    const [ownEmail, setOwnEmail] = useState('');
    const [password, setPassword] = useState('');
    const [ownRememberMe, setOwnRememberMe] = useState(defaultRememberMe);
    const [problems, setProblems] = useState<{ email?: string; password?: string }>({});
    const emailField = useRef<HTMLInputElement>(null);
    const passwordField = useRef<HTMLInputElement>(null);
    const email = controlledEmail ?? ownEmail;
    const rememberMe = controlledRememberMe ?? ownRememberMe;
    const busy = isLoading || isSuccess;

    const setEmail = (value: string) => {
        setOwnEmail(value);
        onEmailChange?.(value);
        setProblems((prev) => ({ ...prev, email: undefined }));
    };
    const setRememberMe = (value: boolean) => {
        setOwnRememberMe(value);
        onRememberMeChange?.(value);
    };

    // After a refusal the password is what gets typed again: go to it, with what is there selected
    useEffect(() => {
        if (!error || isLoading) return;
        passwordField.current?.focus();
        passwordField.current?.select();
    }, [error, isLoading]);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const next = { email: emailProblem(email), password: password ? undefined : 'Enter your password.' };
        setProblems(next);
        if (next.email) return emailField.current?.focus();
        if (next.password) return passwordField.current?.focus();
        await onSubmit({ email, password, rememberMe });
    };

    const passwordError = problems.password ?? (error || undefined);
    return (
        <form noValidate onSubmit={handleSubmit} className={cn('flex flex-col gap-5', className)}>
            <Field className="gap-1.5">
                <FieldLabel htmlFor="email">{emailLabel}</FieldLabel>
                <Input
                    ref={emailField}
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    disabled={busy}
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={problems.email || (error && !problems.password) ? true : undefined}
                    aria-describedby={problems.email ? 'email-error' : error ? 'password-error' : undefined}
                    className="h-11 text-base sm:text-sm"
                />
                {problems.email && <FieldError id="email-error">{problems.email}</FieldError>}
            </Field>

            <PasswordField
                ref={passwordField}
                id="password"
                name="password"
                label={passwordLabel}
                value={password}
                onChange={(event) => {
                    setPassword(event.target.value);
                    setProblems((prev) => ({ ...prev, password: undefined }));
                }}
                disabled={busy}
                required
                autoComplete="current-password"
                error={passwordError}
                action={
                    showForgotPassword &&
                    onForgotPassword && (
                        <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => onForgotPassword(email.trim())}
                            // Set as text, pressed as a button: the area reaches past the words
                            className="relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] h-5 px-0 text-[0.8125rem] text-muted-foreground hover:text-foreground"
                        >
                            Forgot password?
                        </Button>
                    )
                }
            />

            {showRememberMe && (
                <div className="flex items-center gap-2.5">
                    <Checkbox
                        id="rememberMe"
                        checked={rememberMe}
                        onCheckedChange={(value) => setRememberMe(value === true)}
                        disabled={busy}
                    />
                    <Label htmlFor="rememberMe" className="text-sm font-normal">
                        {rememberMeLabel}
                    </Label>
                </div>
            )}

            {botCheck}

            <SubmitButton
                state={isSuccess ? 'done' : isLoading ? 'busy' : 'idle'}
                busyLabel="Signing you in"
                doneLabel="You are in"
            >
                {submitButtonText}
            </SubmitButton>
        </form>
    );
}
