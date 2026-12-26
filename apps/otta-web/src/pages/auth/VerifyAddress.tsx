/**
 * An account whose address is not verified yet: right after signing up, when signing in before it is done, and when the
 * link from the email has run out. It sends the link (again) and says where it went.
 */
import { AuthLine } from '@/components/auth/AuthLine';
import { requestEmailVerification } from '@/lib/auth-api';
import { EmailSent, SubmitButton } from '@ottabase/auth/components';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { useState, type ReactNode } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';

export function VerifyAddress({
    email,
    alreadySent = false,
    children,
}: {
    email: string;
    /** A link is on its way already (signing up sends one). Otherwise the first step is to send it. */
    alreadySent?: boolean;
    /** Said above the button while nothing has been sent. */
    children?: ReactNode;
}) {
    const [sent, setSent] = useState(alreadySent);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const human = useTurnstile(TURNSTILE_ACTIONS.verifyResend);

    const send = async () => {
        setBusy(true);
        setError(null);
        try {
            const result = await requestEmailVerification(email, { headers: await human.headers() });
            if (!result.success) throw new Error(result.error || 'The link was not sent. Try again.');
            setSent(true);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'The link was not sent. Try again.');
        } finally {
            setBusy(false);
        }
    };

    if (sent) {
        return (
            <EmailSent
                picture={<AuthLine shape="mail" />}
                email={email}
                isLoading={busy}
                error={error}
                botCheck={human.widget}
                onResend={send}
            >
                We sent a link to <strong className="break-words font-medium text-foreground">{email}</strong>. Open it
                to verify the address, then sign in. It works for 24 hours.
            </EmailSent>
        );
    }
    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
                event.preventDefault();
                void send();
            }}
        >
            {children}
            {human.widget}
            {error && (
                <p role="alert" className="text-sm text-destructive-text">
                    {error}
                </p>
            )}
            <SubmitButton state={busy ? 'busy' : 'idle'} busyLabel="Sending the link">
                Send me a new link
            </SubmitButton>
        </form>
    );
}
