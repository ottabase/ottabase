/** /verify-email: the link from the email. It checks itself; a link that has run out can be replaced on the spot. */
import { AuthFrame } from '@/components/auth/AuthFrame';
import { AuthLine } from '@/components/auth/AuthLine';
import { verifyEmail } from '@/lib/auth-api';
import { Button } from '@ottabase/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { VerifyAddress } from './VerifyAddress';

/** How long "Email verified" stands before the sign-in page follows. */
const LEAVE_AFTER_MS = 2400;

export function VerifyEmailPage() {
    const navigate = useNavigate();
    const { token, email } = useMemo(() => {
        const search = new URLSearchParams(window.location.search);
        return { token: search.get('token') || '', email: search.get('email') || '' };
    }, []);
    const [status, setStatus] = useState<'checking' | 'done' | 'spent' | 'unreachable'>('checking');
    const [attempt, setAttempt] = useState(0);
    // A link works once: the second run of an effect (StrictMode) must not spend it and then report it as spent
    const asked = useRef(-1);

    useEffect(() => {
        if (asked.current === attempt) return;
        asked.current = attempt;
        if (!token || !email) {
            setStatus('spent');
            return;
        }
        setStatus('checking');
        verifyEmail(token, email)
            .then((result) => {
                if (result.success) setStatus('done');
                // The two answers about the link itself; anything else is a failure to ask
                else if (/invalid|expired/i.test(result.error ?? '')) setStatus('spent');
                else setStatus('unreachable');
            })
            .catch(() => setStatus('unreachable'));
    }, [attempt, token, email]);

    useEffect(() => {
        if (status !== 'done') return;
        const timer = window.setTimeout(() => navigate({ to: '/login' }), LEAVE_AFTER_MS);
        return () => window.clearTimeout(timer);
    }, [status, navigate]);

    if (status === 'checking') {
        return (
            <AuthFrame title="Checking your link" description="This takes a moment.">
                <div role="status" aria-label="Checking your link" aria-busy="true">
                    <AuthLine shape="waiting" />
                </div>
            </AuthFrame>
        );
    }

    if (status === 'done') {
        return (
            <AuthFrame
                title="Email verified"
                description={
                    <>
                        <span className="break-words text-foreground">{email}</span> is yours. You can sign in now.
                    </>
                }
            >
                <AuthLine shape="done" />
                <p role="status" className="sr-only">
                    Your email is verified. Taking you to the sign-in page.
                </p>
                <Button asChild size="lg" className="w-full text-[0.9375rem]">
                    <Link to="/login">Sign in</Link>
                </Button>
            </AuthFrame>
        );
    }

    if (status === 'unreachable') {
        return (
            <AuthFrame title="We could not check it" description="The link may be fine: the server did not answer.">
                <AuthLine shape="expired" />
                <Button size="lg" className="w-full text-[0.9375rem]" onClick={() => setAttempt((n) => n + 1)}>
                    Try again
                </Button>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title="This link no longer works"
            description="A verification link works for 24 hours, and stops once a newer one is sent or the address is verified."
            footer={
                <>
                    Verified already?{' '}
                    <Link
                        to="/login"
                        className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                    >
                        Sign in
                    </Link>
                </>
            }
        >
            {email ? (
                <VerifyAddress email={email}>
                    <AuthLine shape="expired" />
                    <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
                        A new one goes to <strong className="break-words font-medium text-foreground">{email}</strong>.
                    </p>
                </VerifyAddress>
            ) : (
                <AuthLine shape="expired" />
            )}
        </AuthFrame>
    );
}
