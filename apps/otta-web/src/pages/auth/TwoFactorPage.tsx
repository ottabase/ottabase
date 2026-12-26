/**
 * /login/two-factor: the second step of a sign-in for an account with two-factor sign-in on.
 * Password, magic-link and OAuth sign-ins land here with a short-lived pending cookie; a code
 * from the authenticator app, a passkey or a recovery code finishes the sign-in and the person
 * goes on to `callbackUrl`, with the sign-in form's "Remember me" choice (`remember`).
 */
import { AuthFrame } from '@/components/auth/AuthFrame';
import { AuthLine } from '@/components/auth/AuthLine';
import { SixDigitCode } from '@/components/auth/SixDigitCode';
import { useSession } from '@/lib/auth';
import {
    getTwoFactorChallenge,
    isPasskeySupported,
    submitTwoFactor,
    type TwoFactorChallengeState,
} from '@/lib/auth-api';
import { rememberReturnPath, safeAuthRedirect } from '@/lib/auth-redirect';
import { SubmitButton } from '@ottabase/auth/components';
import { Button, Field, FieldLabel, Input, Skeleton } from '@ottabase/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { KeyRound } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

type Mode = 'code' | 'passkey' | 'recovery';
type Methods = TwoFactorChallengeState['methods'];

const ERROR_ID = 'two-factor-error';

export function TwoFactorPage() {
    const navigate = useNavigate();
    const { login } = useSession();
    const search = useSearch({ from: '/login/two-factor' });
    const target = safeAuthRedirect(search.callbackUrl ?? null);
    const [state, setState] = useState<'loading' | 'pending' | 'expired' | 'unreachable'>('loading');
    const [methods, setMethods] = useState<Methods>({ totp: false, passkey: false, recoveryCode: false });
    const [mode, setMode] = useState<Mode>('code');
    const [code, setCode] = useState('');
    const [recoveryCode, setRecoveryCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const codeInput = useRef<HTMLInputElement>(null);
    // The code field stays enabled while a code is checked (so focus stays put); this stops a second submit.
    const submitting = useRef(false);

    const load = useCallback(async () => {
        setState('loading');
        setError(null);
        const challenge = await getTwoFactorChallenge();
        if (challenge.error) {
            setError(challenge.error);
            setState('unreachable');
            return;
        }
        const usable = { ...challenge.methods, passkey: challenge.methods.passkey && isPasskeySupported() };
        setMethods(usable);
        setMode(usable.totp ? 'code' : usable.passkey ? 'passkey' : 'recovery');
        setState(challenge.pending ? 'pending' : 'expired');
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    /** Back to the sign-in form, keeping where the person was going. */
    const startOver = () => rememberReturnPath(target);

    const finish = async (proof: Parameters<typeof submitTwoFactor>[0]) => {
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError(null);
        const result = await submitTwoFactor(proof);
        submitting.current = false;
        setBusy(false);
        if (result.success && result.session) {
            setDone(true);
            login(result.session, { remember: search.remember });
            navigate({ to: target, replace: true });
            return;
        }
        if (result.cancelled) return;
        if (result.code === 'SECOND_FACTOR_EXPIRED') {
            setState('expired');
            return;
        }
        setError(result.error ?? 'That did not work. Try again.');
        setCode('');
        codeInput.current?.focus();
    };

    const switchTo = (next: Mode) => {
        setMode(next);
        setError(null);
    };

    if (state === 'loading') {
        return (
            <AuthFrame title="Enter your code" description="Checking how this account signs in.">
                <Skeleton className="h-14 w-full" aria-busy="true" aria-label="Loading" />
            </AuthFrame>
        );
    }

    if (state === 'expired') {
        return (
            <AuthFrame title="Time ran out" description="This sign-in has expired. Start again to continue.">
                <AuthLine shape="expired" />
                <Button asChild size="lg" className="w-full text-[0.9375rem]">
                    <Link to="/login" onClick={startOver}>
                        Sign in again
                    </Link>
                </Button>
            </AuthFrame>
        );
    }

    const errorText = error && (
        <p id={ERROR_ID} role="alert" className="text-sm text-destructive-text">
            {error}
        </p>
    );

    if (state === 'unreachable') {
        return (
            <AuthFrame title="No answer from the server" description="Your sign-in is still waiting.">
                {errorText}
                <Button size="lg" className="w-full text-[0.9375rem]" onClick={() => void load()}>
                    Try again
                </Button>
                <OtherWays>
                    <StartOver onClick={startOver} />
                </OtherWays>
            </AuthFrame>
        );
    }

    const buttonState = done ? 'done' : busy ? 'busy' : 'idle';
    const otherWays = (
        <OtherWays>
            {mode !== 'recovery' && methods.recoveryCode && (
                <button type="button" className={QUIET} onClick={() => switchTo('recovery')}>
                    Use a recovery code
                </button>
            )}
            {mode === 'recovery' && (methods.totp || methods.passkey) && (
                <button type="button" className={QUIET} onClick={() => switchTo(methods.totp ? 'code' : 'passkey')}>
                    {methods.totp ? 'Use the authenticator app instead' : 'Use a passkey instead'}
                </button>
            )}
            <StartOver onClick={startOver} />
        </OtherWays>
    );

    if (mode === 'passkey') {
        return (
            <AuthFrame
                title="Use your passkey"
                description="Your fingerprint, face or device PIN finishes the sign-in."
            >
                <AuthLine shape="key" />
                {errorText}
                <SubmitButton
                    type="button"
                    state={buttonState}
                    busyLabel="Waiting for your passkey"
                    doneLabel="You are in"
                    onClick={() => void finish({ passkey: true })}
                >
                    <KeyRound className="draw-line mr-2 inline size-[1.125rem] align-[-0.2em]" />
                    Use a passkey
                </SubmitButton>
                {otherWays}
            </AuthFrame>
        );
    }

    if (mode === 'recovery') {
        return (
            <AuthFrame
                title="Use a recovery code"
                description="One of the codes you saved when you turned two-factor on. Each works once."
            >
                <form
                    noValidate
                    className="flex flex-col gap-5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (recoveryCode.trim()) void finish({ recoveryCode: recoveryCode.trim() });
                    }}
                >
                    <Field className="gap-1.5">
                        <FieldLabel htmlFor="recovery-code">Recovery code</FieldLabel>
                        <Input
                            id="recovery-code"
                            value={recoveryCode}
                            onChange={(event) => {
                                setRecoveryCode(event.target.value);
                                setError(null);
                            }}
                            placeholder="xxxx-xxxx-xxxx-xxxx"
                            autoFocus
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-describedby={error ? ERROR_ID : undefined}
                            aria-invalid={error ? true : undefined}
                            className="h-11 font-mono text-base sm:text-[0.9375rem]"
                        />
                        {errorText}
                    </Field>
                    <SubmitButton
                        state={buttonState}
                        busyLabel="Checking the code"
                        doneLabel="You are in"
                        disabled={!recoveryCode.trim()}
                    >
                        Sign in with this code
                    </SubmitButton>
                </form>
                {otherWays}
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title="Enter your code"
            description="Six digits from your authenticator app. They change every 30 seconds."
        >
            <form
                noValidate
                className="flex flex-col gap-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (code.length === 6) void finish({ code });
                }}
            >
                <div className="flex flex-col gap-2.5">
                    <SixDigitCode
                        value={code}
                        onChange={(value) => {
                            setCode(value);
                            if (value) setError(null);
                        }}
                        onComplete={(value) => void finish({ code: value })}
                        inputRef={codeInput}
                        errorId={error ? ERROR_ID : undefined}
                        busy={busy}
                        autoFocus
                    />
                    {errorText}
                </div>
                <SubmitButton
                    state={buttonState}
                    busyLabel="Checking the code"
                    doneLabel="You are in"
                    disabled={code.length !== 6}
                >
                    Continue
                </SubmitButton>
            </form>

            {methods.passkey && (
                <Button
                    variant="outline"
                    size="lg"
                    className="-mt-2 w-full text-[0.9375rem]"
                    disabled={busy || done}
                    onClick={() => void finish({ passkey: true })}
                >
                    <KeyRound className="draw-line size-[1.125rem]" />
                    Use a passkey
                </Button>
            )}
            {otherWays}
        </AuthFrame>
    );
}

/** Reaches past the words, so a line of text is still 32px to press. */
const HIT_AREA = "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";
const QUIET = `link-line rounded-sm text-foreground transition duration-fast ease-theme ${HIT_AREA}`;

function OtherWays({ children }: { children: ReactNode }) {
    return <div className="flex flex-wrap gap-x-5 gap-y-3 border-t pt-5 text-sm font-medium">{children}</div>;
}

function StartOver({ onClick }: { onClick: () => void }) {
    return (
        // Exact: this page is under /login, and a link to where you are is drawn as one
        <Link
            to="/login"
            activeOptions={{ exact: true }}
            onClick={onClick}
            className={`link-line rounded-sm text-muted-foreground ${HIT_AREA}`}
        >
            Cancel and start over
        </Link>
    );
}
