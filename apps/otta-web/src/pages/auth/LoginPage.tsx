import { AuthFrame } from '@/components/auth/AuthFrame';
import { AuthLine } from '@/components/auth/AuthLine';
import { useNotice } from '@/components/UrlNotices';
import { useAppBrand } from '@/hooks/useAppBrand';
import { PACKAGE_SIGN_IN_LINKS } from '@/ottabase/config/packages';
import { useSession } from '@/lib/auth';
import {
    isPasskeySupported,
    sendMagicLink,
    signInWithCredentials,
    signInWithPasskey,
    signInWithProvider,
} from '@/lib/auth-api';
import { api } from '@/lib/api';
import { rememberReturnPath, resolveAuthRedirect } from '@/lib/auth-redirect';
import { LoginForm } from '@ottabase/auth/components';
import { getLoginConfig, type LoginConfig } from '@ottabase/auth/config';
import { Alert, AlertTitle, Button, Skeleton } from '@ottabase/ui';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { Link, useNavigate } from '@tanstack/react-router';
import { CheckCircle2, ChevronDown, CircleAlert, Mail, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { readSignInRefusal } from './refusals';
import { VerifyAddress } from './VerifyAddress';

/** The page is one form, or one of the things that can stand in its way. */
type View = 'form' | 'forgot' | 'locked' | 'unverified';

export function LoginPage() {
    const { name: brandName } = useAppBrand();
    const navigate = useNavigate();
    const { login, isAuthenticated, isInitialized, sessionError } = useSession();
    /** What the last form said no to: shown beside its field. */
    const [error, setError] = useState<string>();
    /** What went wrong on the way here, or with a provider or a passkey: no field is to blame, so it stands on top. */
    const [trouble, setTrouble] = useState<string>();
    const [isLoading, setIsLoading] = useState(false);
    const [magicLinkSent, setMagicLinkSent] = useState(false);
    const [signedIn, setSignedIn] = useState(false);
    const [view, setView] = useState<View>('form');
    const [byLink, setByLink] = useState(false);
    /** The address of the last try, for the views that need it. */
    const [address, setAddress] = useState('');
    const hasNavigated = useRef(false);
    const redirectTarget = useRef(resolveAuthRedirect());
    // One widget for both sign-in methods.
    const human = useTurnstile(TURNSTILE_ACTIONS.signin);

    // What this deployment offers (providers, magic link, passkeys), from the Worker's env. The
    // form renders once it is known, so nothing in the card shifts when it arrives.
    const [loginConfig, setLoginConfig] = useState<LoginConfig | null>(null);
    // Redirects arrive as `?notice=<code>` (email-verified, password-changed, auth.* failures).
    // The page claims the inline codes and says them above the form.
    const notice = useNotice();
    const successNotice = notice && notice.type === 'success' ? notice : null;
    useEffect(() => {
        if (notice && notice.type === 'error') setTrouble(notice.message);
    }, [notice]);

    useEffect(() => {
        let mounted = true;

        const loadConfig = async () => {
            let config: LoginConfig;
            try {
                config = await api<LoginConfig>('/api/auth/config');
            } catch {
                // Unknown: offer what needs no configuration (email and password).
                config = getLoginConfig({} as Parameters<typeof getLoginConfig>[0]);
            }
            if (mounted) setLoginConfig(config);
        };

        loadConfig();
        return () => {
            mounted = false;
        };
    }, []);

    // Redirect if already authenticated
    useEffect(() => {
        if (hasNavigated.current || !isInitialized || sessionError || !isAuthenticated) return;

        hasNavigated.current = true;
        navigate({ to: redirectTarget.current, replace: true });
    }, [isAuthenticated, isInitialized, navigate, sessionError]);

    const start = () => {
        setIsLoading(true);
        setError(undefined);
        setTrouble(undefined);
    };

    const handleSocialLogin = async (providerId: string) => {
        start();

        try {
            const result = await signInWithProvider(providerId, {
                redirectTo: redirectTarget.current,
            });

            if (!result.success) {
                setTrouble(result.error || 'That provider did not answer. Try again or sign in another way.');
                setIsLoading(false);
            }
            // If successful, the page will redirect automatically
        } catch (err) {
            setTrouble(err instanceof Error ? err.message : 'You were not signed in. Try again.');
            setIsLoading(false);
        }
    };

    const handleCredentialsLogin = async ({
        email,
        password,
        rememberMe,
    }: {
        email: string;
        password: string;
        rememberMe: boolean;
    }) => {
        start();

        try {
            const result = await signInWithCredentials(
                { email, password },
                { redirect: false, headers: await human.headers() },
            );

            if (result.twoFactorRequired) {
                // Right password, and the account has two-factor sign-in on: the second step comes next.
                hasNavigated.current = true;
                navigate({
                    to: '/login/two-factor',
                    search: { callbackUrl: redirectTarget.current, remember: rememberMe ? undefined : false },
                });
                return;
            }

            if (!result.success) {
                const refusal = readSignInRefusal(result);
                setAddress(email.trim());
                setIsLoading(false);
                if (refusal.kind === 'said') setError(refusal.message);
                else setView(refusal.kind);
                return;
            }

            if (result.session) {
                login(result.session, { remember: rememberMe });
            }

            setIsLoading(false);
            setSignedIn(true);
            hasNavigated.current = true;
            navigate({ to: redirectTarget.current, replace: true });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'You were not signed in. Try again.');
            setIsLoading(false);
        }
    };

    const handlePasskeyLogin = async ({ rememberMe }: { rememberMe: boolean }) => {
        start();
        const result = await signInWithPasskey();
        setIsLoading(false);
        if (result.success && result.session) {
            login(result.session, { remember: rememberMe });
            setSignedIn(true);
            hasNavigated.current = true;
            navigate({ to: redirectTarget.current, replace: true });
        } else if (!result.cancelled) {
            // A closed passkey sheet shows nothing; anything else says what happened.
            setTrouble(result.error || 'Your passkey did not work. Try again or use another way to sign in.');
        }
    };

    const handleMagicLinkSend = async (email: string) => {
        start();

        try {
            const result = await sendMagicLink(email, {
                redirectTo: redirectTarget.current,
                headers: await human.headers(),
            });

            if (!result.success) {
                setError(result.error || 'The link was not sent. Try again.');
                setIsLoading(false);
                return;
            }

            setMagicLinkSent(true);
            setIsLoading(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'The link was not sent. Try again.');
            setIsLoading(false);
        }
    };

    const toForm = () => {
        setError(undefined);
        setTrouble(undefined);
        setView('form');
    };

    if (view === 'forgot') return <ForgotPasswordPage initialEmail={address} onBack={toForm} />;

    if (view === 'locked') {
        const canMailLink = loginConfig?.showMagicLink === true;
        return (
            <AuthFrame
                title="Too many tries"
                description="After ten wrong passwords in fifteen minutes we stop checking them. Wait about fifteen minutes, or get in another way."
                footer={<TextButton onClick={toForm}>Back to sign in</TextButton>}
            >
                <AuthLine shape="locked" />
                <div className="flex flex-col gap-2.5">
                    <Button size="lg" className="w-full text-[0.9375rem]" onClick={() => setView('forgot')}>
                        Choose a new password
                    </Button>
                    {canMailLink && (
                        <Button
                            variant="outline"
                            size="lg"
                            className="w-full text-[0.9375rem]"
                            onClick={() => {
                                setByLink(true);
                                toForm();
                            }}
                        >
                            <Mail className="draw-line" />
                            Get a sign-in link by email
                        </Button>
                    )}
                </div>
            </AuthFrame>
        );
    }

    if (view === 'unverified') {
        return (
            <AuthFrame
                title="Verify your email first"
                footer={<TextButton onClick={toForm}>Back to sign in</TextButton>}
            >
                <VerifyAddress email={address}>
                    <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
                        Your password is right, and{' '}
                        <strong className="break-words font-medium text-foreground">{address}</strong> still has to be
                        verified. Open the link we sent when you signed up, or get a new one.
                    </p>
                </VerifyAddress>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title={magicLinkSent ? 'Check your email' : 'Welcome back'}
            page={magicLinkSent ? undefined : 'Sign in'}
            description={magicLinkSent ? undefined : `Sign in to ${brandName}`}
            footer={
                <>
                    New here?{' '}
                    <Link
                        to="/register"
                        onClick={() => rememberReturnPath(redirectTarget.current)}
                        className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                    >
                        Create an account
                    </Link>
                    {import.meta.env.DEV && loginConfig && <SetupNotes config={loginConfig} />}
                </>
            }
        >
            {successNotice && !magicLinkSent && (
                <Alert variant="success">
                    <CheckCircle2 className="draw-in" />
                    <AlertTitle>{successNotice.message}</AlertTitle>
                </Alert>
            )}
            {trouble && !magicLinkSent && (
                <Alert variant="destructive">
                    <CircleAlert />
                    <AlertTitle>{trouble}</AlertTitle>
                </Alert>
            )}

            {/* The form waits for the config, so the passkey button never pops in */}
            {!loginConfig ? (
                <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading sign-in options">
                    <Skeleton className="h-[4.25rem]" />
                    <Skeleton className="h-[4.25rem]" />
                    <Skeleton className="h-11" />
                </div>
            ) : (
                <LoginForm
                    key={byLink ? 'link' : 'password'}
                    defaultTab={byLink ? 'magic-link' : 'credentials'}
                    socialProviders={loginConfig.socialProviders}
                    showCredentials={loginConfig.showCredentials}
                    showMagicLink={loginConfig.showMagicLink}
                    sentPicture={<AuthLine shape="mail" />}
                    showPasskey={loginConfig.passkeys === true && isPasskeySupported()}
                    onPasskeyLogin={(options) => void handlePasskeyLogin(options)}
                    otherWays={
                        PACKAGE_SIGN_IN_LINKS.length > 0
                            ? PACKAGE_SIGN_IN_LINKS.map(({ path, title, icon: Icon }) => (
                                  <Button
                                      key={path}
                                      asChild
                                      variant="outline"
                                      size="lg"
                                      className="w-full gap-2.5 text-[0.9375rem]"
                                  >
                                      <Link
                                          to={path}
                                          search={{ callbackUrl: redirectTarget.current }}
                                          // So that coming back here still leads where the person was going
                                          onClick={() => rememberReturnPath(redirectTarget.current)}
                                      >
                                          <Icon className="draw-line size-[1.125rem]" />
                                          {title}
                                      </Link>
                                  </Button>
                              ))
                            : undefined
                    }
                    onSocialLogin={handleSocialLogin}
                    onCredentialsLogin={handleCredentialsLogin}
                    onMagicLinkSend={handleMagicLinkSend}
                    onMagicLinkReset={() => {
                        setMagicLinkSent(false);
                        setError(undefined);
                    }}
                    onForgotPassword={(email) => {
                        setAddress(email);
                        setView('forgot');
                    }}
                    isLoading={isLoading}
                    isSuccess={signedIn}
                    error={error}
                    magicLinkSuccess={magicLinkSent}
                    botCheck={human.widget}
                    plain
                />
            )}
        </AuthFrame>
    );
}

function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            // Reaches past the words, so a line of text is still 32px to press
            className="link-line relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] rounded-sm font-medium text-foreground transition duration-fast ease-theme"
        >
            {children}
        </button>
    );
}

/** What this deployment leaves unset, folded to one line. Development only: a visitor never sees it. */
function SetupNotes({ config }: { config: LoginConfig }) {
    const notes = [
        !config.authSecretConfigured && {
            name: 'AUTH_SECRET',
            text: 'is not set, so sessions are signed with a built-in secret. Fine here, never in production.',
        },
        !config.showCredentials && {
            name: 'AUTH_DISABLE_CREDENTIALS',
            text: 'or features.authBehavior.disableCredentials in ottabase.config.ts turns passwords off.',
        },
        config.socialProviders.length === 0 && {
            name: 'GOOGLE_CLIENT_ID',
            text: 'and its secret show a Google button. GitHub, Discord, Microsoft and Auth0 work the same way.',
        },
        !config.showMagicLink && {
            name: 'DEV_EMAIL_TRAP_ENABLED',
            text: 'catches mail locally, for sign-in links. In production: the OBCF_EMAIL binding, EMAIL_RESEND_API_KEY, AWS SES or EMAIL_SERVER.',
        },
    ].filter((note) => note !== false);
    if (notes.length === 0) return null;
    return (
        <details data-login-warnings className="group mt-6 border-t pt-4 text-[0.8125rem]">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm [&::-webkit-details-marker]:hidden">
                <TriangleAlert className="size-3.5 text-warning-text" aria-hidden="true" />
                {notes.length} {notes.length === 1 ? 'thing is' : 'things are'} not set up yet
                <ChevronDown
                    className="ml-auto size-4 transition duration-fast ease-theme group-open:rotate-180"
                    aria-hidden="true"
                />
            </summary>
            <ul className="mt-3 flex flex-col gap-2.5 leading-relaxed">
                {notes.map((note) => (
                    <li key={note.name}>
                        <code className="break-words font-mono text-xs text-foreground">{note.name}</code> {note.text}
                    </li>
                ))}
                <li>Set them in wrangler.jsonc and .env.local. Only development shows this.</li>
            </ul>
        </details>
    );
}
