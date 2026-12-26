/**
 * Asking for a password reset link. The sign-in page shows it in place ("Forgot password?"), and a reset link that has
 * run out leads to it too. It never says if an address has an account.
 */
import { AuthFrame } from '@/components/auth/AuthFrame';
import { AuthLine } from '@/components/auth/AuthLine';
import { requestPasswordReset } from '@/lib/auth-api';
import { EmailSent, SubmitButton } from '@ottabase/auth/components';
import { Button, Field, FieldError, FieldLabel, Input } from '@ottabase/ui';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';

export interface ForgotPasswordPageProps {
    initialEmail?: string;
    /** Back to the form it came from. Without it, the way back is a link to /login. */
    onBack?: () => void;
}

export function ForgotPasswordPage({ initialEmail = '', onBack }: ForgotPasswordPageProps) {
    const [email, setEmail] = useState(initialEmail);
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [sent, setSent] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const field = useRef<HTMLInputElement>(null);
    const human = useTurnstile(TURNSTILE_ACTIONS.passwordReset);

    const send = async () => {
        const address = email.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
            setError(
                address ? 'That is not a full address. It looks like name@example.com.' : 'Enter your email address.',
            );
            field.current?.focus();
            return;
        }
        setStatus('sending');
        setError(null);
        try {
            const result = await requestPasswordReset(address, { headers: await human.headers() });
            if (!result.success) throw new Error(result.error || 'The link was not sent. Try again.');
            setStatus('sent');
            setSent(true);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'The link was not sent. Try again.');
            setStatus('idle');
        }
    };

    const back = onBack ? (
        <button
            type="button"
            onClick={onBack}
            className="group inline-flex items-center gap-1.5 rounded-sm hover:text-foreground"
        >
            <ArrowLeft className="size-4 transition duration-fast ease-theme group-hover:-translate-x-0.5" />
            Back to sign in
        </button>
    ) : (
        <Link to="/login" className="group inline-flex items-center gap-1.5 rounded-sm hover:text-foreground">
            <ArrowLeft className="size-4 transition duration-fast ease-theme group-hover:-translate-x-0.5" />
            Back to sign in
        </Link>
    );

    if (sent) {
        return (
            <AuthFrame title="Check your email" footer={back}>
                <EmailSent
                    picture={<AuthLine shape="mail" />}
                    email={email}
                    isLoading={status === 'sending'}
                    error={error}
                    botCheck={human.widget}
                    onResend={send}
                    onChangeEmail={() => {
                        setSent(false);
                        setStatus('idle');
                        setError(null);
                    }}
                >
                    If an account uses{' '}
                    <strong className="break-words font-medium text-foreground">{email.trim()}</strong>, a link to
                    choose a new password is on its way. It works once, for an hour.
                </EmailSent>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title="Forgot your password?"
            description="Say where to write, and we send a link to choose a new one."
            footer={back}
        >
            <form
                noValidate
                className="flex flex-col gap-5"
                onSubmit={(event: FormEvent) => {
                    event.preventDefault();
                    void send();
                }}
            >
                <Field className="gap-1.5">
                    <FieldLabel htmlFor="forgot-email">Email</FieldLabel>
                    <Input
                        ref={field}
                        id="forgot-email"
                        name="email"
                        type="email"
                        value={email}
                        autoFocus
                        autoComplete="email"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={status === 'sending'}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'forgot-email-error' : undefined}
                        onChange={(event) => {
                            setEmail(event.target.value);
                            setError(null);
                        }}
                        className="h-11 text-base sm:text-sm"
                    />
                    {error && <FieldError id="forgot-email-error">{error}</FieldError>}
                </Field>
                {human.widget}
                <SubmitButton state={status === 'sending' ? 'busy' : 'idle'} busyLabel="Sending the link">
                    Send the link
                </SubmitButton>
                {initialEmail && !onBack && (
                    <Button asChild variant="ghost" className="-mt-2 w-full text-muted-foreground">
                        <Link to="/login">I remember it after all</Link>
                    </Button>
                )}
            </form>
        </AuthFrame>
    );
}
