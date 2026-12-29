/** /reset-password: the link from the email. Choose a new password, or ask for another link when this one is spent. */
import { AuthFrame } from '@/components/auth/AuthFrame';
import { AuthLine } from '@/components/auth/AuthLine';
import { resetPassword } from '@/lib/auth-api';
import { PasswordField, SubmitButton, checkPassword } from '@ottabase/auth/components';
import { Button } from '@ottabase/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ForgotPasswordPage } from './ForgotPasswordPage';

/** How long "Password changed" stands before the sign-in page follows. */
const LEAVE_AFTER_MS = 2400;

export function ResetPasswordPage() {
    const navigate = useNavigate();
    const searchParams = new URLSearchParams(window.location.search);
    const token = searchParams.get('token') || '';
    const email = searchParams.get('email') || '';

    const [password, setPassword] = useState('');
    const [again, setAgain] = useState('');
    const [problems, setProblems] = useState<{ password?: string; again?: string }>({});
    const [error, setError] = useState<string | null>(null);
    // A link can be broken from the start, or turn out to be spent when it is used
    const [state, setState] = useState<'form' | 'spent' | 'done' | 'newLink'>(token && email ? 'form' : 'spent');
    const [isLoading, setIsLoading] = useState(false);
    const passwordField = useRef<HTMLInputElement>(null);
    const againField = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (state !== 'done') return;
        const timer = window.setTimeout(() => navigate({ to: '/login' }), LEAVE_AFTER_MS);
        return () => window.clearTimeout(timer);
    }, [state, navigate]);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        const found = {
            password: !password
                ? 'Choose a password.'
                : checkPassword(password).accepted
                  ? undefined
                  : 'This would be refused. See what is missing below.',
            again: !again
                ? 'Type the password once more.'
                : again !== password
                  ? 'The two passwords are different.'
                  : undefined,
        };
        setProblems(found);
        setError(null);
        if (found.password) return passwordField.current?.focus();
        if (found.again) return againField.current?.focus();

        setIsLoading(true);
        try {
            const result = await resetPassword({ email, token, password });
            if (result.success) setState('done');
            else if (/token is invalid or expired/i.test(result.error ?? '')) setState('spent');
            else setError(result.error || 'Your password was not changed. Try again.');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Your password was not changed. Try again.');
        } finally {
            setIsLoading(false);
        }
    };

    if (state === 'newLink')
        return <ForgotPasswordPage initialEmail={email} onBack={() => navigate({ to: '/login' })} />;

    if (state === 'spent') {
        return (
            <AuthFrame
                title="This link no longer works"
                description="A reset link works once, for an hour. This one is used, too old or not complete."
            >
                <AuthLine shape="expired" />
                <div className="flex flex-col gap-2.5">
                    <Button size="lg" className="w-full text-[0.9375rem]" onClick={() => setState('newLink')}>
                        Get a new link
                    </Button>
                    <Button asChild variant="ghost" className="w-full text-muted-foreground">
                        <Link to="/login">Back to sign in</Link>
                    </Button>
                </div>
            </AuthFrame>
        );
    }

    if (state === 'done') {
        return (
            <AuthFrame
                title="Password changed"
                description="You were signed out everywhere, and connected apps and your own API keys no longer work. Sign in with the new one."
            >
                <AuthLine shape="done" />
                <p role="status" className="sr-only">
                    Your password is changed. Taking you to the sign-in page.
                </p>
                <Button asChild size="lg" className="w-full text-[0.9375rem]">
                    <Link to="/login">Sign in</Link>
                </Button>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title="Choose a new password"
            description={
                <>
                    For <span className="break-words text-foreground">{email}</span>. It signs you out everywhere,
                    disconnects connected apps and revokes your own API keys.
                </>
            }
        >
            <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
                {/* For password managers: which account the new password belongs to */}
                <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
                <PasswordField
                    ref={passwordField}
                    id="password"
                    name="password"
                    label="New password"
                    autoFocus
                    autoComplete="new-password"
                    value={password}
                    disabled={isLoading}
                    error={problems.password}
                    showStrength
                    onChange={(event) => {
                        setPassword(event.target.value);
                        setProblems((prev) => ({ ...prev, password: undefined }));
                    }}
                />
                <PasswordField
                    ref={againField}
                    id="confirm"
                    name="confirm"
                    label="New password again"
                    autoComplete="new-password"
                    value={again}
                    disabled={isLoading}
                    error={problems.again}
                    onChange={(event) => {
                        setAgain(event.target.value);
                        setProblems((prev) => ({ ...prev, again: undefined }));
                    }}
                />
                {error && (
                    <p role="alert" className="text-sm text-destructive-text">
                        {error}
                    </p>
                )}
                <SubmitButton state={isLoading ? 'busy' : 'idle'} busyLabel="Changing your password">
                    Change password
                </SubmitButton>
            </form>
        </AuthFrame>
    );
}
