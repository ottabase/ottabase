import { Checkbox, Field, FieldError, FieldLabel, Input, Label, cn } from '@ottabase/ui';
import { Check } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { emailProblem } from './email-rule';
import { PasswordField } from './PasswordField';
import { checkPassword, inWords } from './password-rule';
import { SubmitButton } from './SubmitButton';

export interface RegisterFormData {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
}

type Problems = Partial<Record<keyof RegisterFormData | 'terms', React.ReactNode>>;

export interface RegisterFormProps {
    onSubmit: (data: RegisterFormData) => Promise<void>;
    isLoading?: boolean;
    /** Why the account was not made, when it is about no one field. Said above the button. */
    error?: string;
    /** What the server refused, by field: said beside it ("This address already has an account"). */
    fieldErrors?: Partial<Record<keyof RegisterFormData, React.ReactNode>>;
    /** The account is made: the button says so and the form rests. */
    success?: boolean;
    nameLabel?: string;
    emailLabel?: string;
    passwordLabel?: string;
    confirmPasswordLabel?: string;
    submitButtonText?: string;
    successMessage?: string;
    showTermsCheckbox?: boolean;
    termsText?: string;
    onTermsClick?: () => void;
    /** Override the entire label content with a custom React node (e.g. two separate links) */
    termsContent?: React.ReactNode;
    /** A bot check (the `useTurnstile` widget) rendered above the submit button. */
    botCheck?: React.ReactNode;
    className?: string;
}

/** Field order, for sending the person to the first thing to fix. */
const ORDER = ['name', 'email', 'password', 'confirmPassword', 'terms'] as const;

export function RegisterForm({
    onSubmit,
    isLoading = false,
    error,
    fieldErrors,
    success = false,
    nameLabel = 'Name',
    emailLabel = 'Email',
    passwordLabel = 'Password',
    confirmPasswordLabel = 'Password again',
    submitButtonText = 'Create account',
    successMessage = 'Account created',
    showTermsCheckbox = false,
    termsText = 'I agree to the Terms of Service and Privacy Policy',
    onTermsClick,
    termsContent,
    botCheck,
    className = '',
}: RegisterFormProps) {
    const [formData, setFormData] = useState<RegisterFormData>({
        name: '',
        email: '',
        password: '',
        confirmPassword: '',
    });
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [problems, setProblems] = useState<Problems>({});
    const form = useRef<HTMLFormElement>(null);
    const busy = isLoading || success;

    const goToFirst = (found: Problems) => {
        const first = ORDER.find((field) => found[field]);
        if (first) form.current?.querySelector<HTMLElement>(`#${first}`)?.focus();
    };

    // What the server refused lands on its field, and clears as soon as that field changes
    useEffect(() => {
        if (!fieldErrors || !Object.values(fieldErrors).some(Boolean)) return;
        setProblems((prev) => ({ ...prev, ...fieldErrors }));
        goToFirst(fieldErrors);
    }, [fieldErrors]);

    const findProblems = (): Problems => {
        const { name, email, password, confirmPassword } = formData;
        const { accepted, missing } = checkPassword(password);
        return {
            name: !name.trim() ? 'Enter your name.' : name.trim().length < 2 ? 'Use at least 2 characters.' : undefined,
            email: emailProblem(email),
            password: !password ? 'Choose a password.' : accepted ? undefined : `Add ${inWords(missing)}.`,
            confirmPassword: !confirmPassword
                ? 'Type the password once more.'
                : confirmPassword !== password
                  ? 'The two passwords are different.'
                  : undefined,
            terms: showTermsCheckbox && !acceptedTerms ? 'Agree to the terms to create an account.' : undefined,
        };
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const found = findProblems();
        setProblems(found);
        if (Object.values(found).some(Boolean)) return goToFirst(found);
        await onSubmit(formData);
    };

    const change = (field: keyof RegisterFormData) => (event: React.ChangeEvent<HTMLInputElement>) => {
        const { value } = event.target;
        setFormData((prev) => ({ ...prev, [field]: value }));
        setProblems((prev) => ({ ...prev, [field]: undefined }));
    };

    const text = (field: 'name' | 'email', label: string, props: React.ComponentProps<typeof Input>) => (
        <Field className="gap-1.5">
            <FieldLabel htmlFor={field}>{label}</FieldLabel>
            <Input
                id={field}
                name={field}
                value={formData[field]}
                onChange={change(field)}
                disabled={busy}
                required
                aria-invalid={problems[field] ? true : undefined}
                aria-describedby={problems[field] ? `${field}-error` : undefined}
                className="h-11 text-base sm:text-sm"
                {...props}
            />
            {problems[field] && <FieldError id={`${field}-error`}>{problems[field]}</FieldError>}
        </Field>
    );

    const matches = formData.confirmPassword.length > 0 && formData.confirmPassword === formData.password;
    return (
        <form ref={form} noValidate onSubmit={handleSubmit} className={cn('flex flex-col gap-5', className)}>
            {text('name', nameLabel, { type: 'text', autoComplete: 'name' })}
            {text('email', emailLabel, {
                type: 'email',
                autoComplete: 'email',
                autoCapitalize: 'none',
                spellCheck: false,
            })}

            <PasswordField
                id="password"
                name="password"
                label={passwordLabel}
                value={formData.password}
                onChange={change('password')}
                disabled={busy}
                required
                autoComplete="new-password"
                error={problems.password}
                showStrength
            />
            <PasswordField
                id="confirmPassword"
                name="confirmPassword"
                label={confirmPasswordLabel}
                value={formData.confirmPassword}
                onChange={change('confirmPassword')}
                disabled={busy}
                required
                autoComplete="new-password"
                error={problems.confirmPassword}
                action={
                    matches && (
                        <span className="flex items-center gap-1 text-xs font-medium text-success-text">
                            <Check className="draw-in size-3.5" aria-hidden="true" />
                            The same
                        </span>
                    )
                }
            />

            {showTermsCheckbox && (
                <div className="flex flex-col gap-1.5">
                    <div className="flex items-start gap-2.5">
                        <Checkbox
                            id="terms"
                            checked={acceptedTerms}
                            onCheckedChange={(value) => {
                                setAcceptedTerms(value === true);
                                setProblems((prev) => ({ ...prev, terms: undefined }));
                            }}
                            disabled={busy}
                            aria-invalid={problems.terms ? true : undefined}
                            aria-describedby={problems.terms ? 'terms-error' : undefined}
                            className="mt-0.5"
                        />
                        <Label htmlFor="terms" className="text-sm font-normal leading-snug text-subtle-foreground">
                            {termsContent ??
                                (onTermsClick ? (
                                    <button
                                        type="button"
                                        onClick={onTermsClick}
                                        className="font-medium text-foreground underline decoration-input underline-offset-4"
                                    >
                                        {termsText}
                                    </button>
                                ) : (
                                    termsText
                                ))}
                        </Label>
                    </div>
                    {problems.terms && <FieldError id="terms-error">{problems.terms}</FieldError>}
                </div>
            )}

            {error && (
                <p role="alert" className="text-sm text-destructive-text">
                    {error}
                </p>
            )}

            {botCheck}

            <SubmitButton
                state={success ? 'done' : isLoading ? 'busy' : 'idle'}
                busyLabel="Creating your account"
                doneLabel={successMessage}
            >
                {submitButtonText}
            </SubmitButton>
        </form>
    );
}
