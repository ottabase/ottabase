import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ottabase/ui';
import { KeyRound, LockKeyhole, Mail } from 'lucide-react';
import React, { useState } from 'react';
import type { SocialProvider } from './helpers';
import { SocialLoginButtons, SocialLoginDivider } from './SocialLoginButtons';
import { CredentialsForm } from './CredentialsForm';
import { MagicLinkForm } from './MagicLinkForm';

export interface LoginFormProps {
    // Title and description
    title?: string;
    description?: string;

    // Provider configurations
    socialProviders?: SocialProvider[];
    showCredentials?: boolean;
    showMagicLink?: boolean;
    /**
     * Offer "Sign in with a passkey" first in the card, above the "or" divider. Pass it once
     * you know (the app can do passkeys and so can this browser), so the card does not shift.
     */
    showPasskey?: boolean;

    /** Which of the two forms shows first when both are on; the other is one press away under it. */
    defaultTab?: 'credentials' | 'magic-link';

    // Callbacks
    onSocialLogin?: (providerId: string) => void;
    onCredentialsLogin?: (credentials: { email: string; password: string; rememberMe: boolean }) => Promise<void>;
    onMagicLinkSend?: (email: string) => Promise<void>;
    /** The person went back from "link sent" to type another address: clear `magicLinkSuccess`. */
    onMagicLinkReset?: () => void;
    /** Gets the address typed so far, so nobody types it twice. */
    onForgotPassword?: (email: string) => void;
    /** The passkey button; gets the same "Remember me" choice as the password form. */
    onPasskeyLogin?: (options: { rememberMe: boolean }) => void;

    // State
    isLoading?: boolean;
    /** Signed in: the button says so while the next page loads. */
    isSuccess?: boolean;
    error?: string;
    magicLinkSuccess?: boolean;
    /** Your own drawing on the "link sent" screen. Default: an envelope. */
    sentPicture?: React.ReactNode;

    // Customization
    /** No card and no title: the form alone, for a page that brings its own frame. */
    plain?: boolean;
    className?: string;
    showSignUp?: boolean;
    onSignUpClick?: () => void;
    showRememberMe?: boolean;
    rememberMeLabel?: string;
    defaultRememberMe?: boolean;
    passkeyLabel?: string;
    /** Further ways in that take one press, under the passkey and the providers. */
    otherWays?: React.ReactNode;
    /**
     * A bot check (the `useTurnstile` widget) shared by the credentials and magic-link forms,
     * rendered above whichever submit button is showing. One widget covers both methods.
     */
    botCheck?: React.ReactNode;
}

export function LoginForm({
    title = 'Welcome back',
    description = 'Sign in to your account',
    socialProviders = [],
    showCredentials = true,
    showMagicLink = false,
    showPasskey = false,
    defaultTab = 'credentials',
    onSocialLogin,
    onCredentialsLogin,
    onMagicLinkSend,
    onMagicLinkReset,
    onForgotPassword,
    onPasskeyLogin,
    isLoading = false,
    isSuccess = false,
    error,
    magicLinkSuccess = false,
    sentPicture,
    plain = false,
    className = '',
    showSignUp = false,
    onSignUpClick,
    showRememberMe = true,
    rememberMeLabel = 'Remember me',
    defaultRememberMe = true,
    passkeyLabel = 'Sign in with a passkey',
    otherWays,
    botCheck,
}: LoginFormProps) {
    const [method, setMethod] = useState(defaultTab);
    // Held here, not in the forms: the passkey button honours "Remember me" too, and changing the method keeps the address.
    const [rememberMe, setRememberMe] = useState(defaultRememberMe);
    const [email, setEmail] = useState('');
    // A refused password says nothing about the other form: an error stays with the method it answered.
    const [tried, setTried] = useState<typeof method | null>(null);

    const hasSocial = socialProviders.length > 0 && !!onSocialLogin;
    const hasPasskey = showPasskey && !!onPasskeyLogin;
    const hasPassword = showCredentials && !!onCredentialsLogin;
    const hasLink = showMagicLink && !!onMagicLinkSend;
    const hasForms = hasPassword || hasLink;
    const hasOnePress = hasPasskey || hasSocial || !!otherWays;
    const byLink = hasLink && (method === 'magic-link' || !hasPassword);
    const linkSent = byLink && magicLinkSuccess;
    const current = byLink ? 'magic-link' : 'credentials';
    const formError = tried === null || tried === current ? error : undefined;

    const body = (
        <>
            {/* One press each, the passkey first: the quickest way in when the device has one. Gone once a link is on its way. */}
            {hasOnePress && !linkSent && (
                <div className="flex flex-col gap-2.5">
                    {hasPasskey && (
                        <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            className="w-full gap-2.5 text-[0.9375rem]"
                            disabled={isLoading || isSuccess}
                            onClick={() => onPasskeyLogin?.({ rememberMe })}
                        >
                            <KeyRound className="draw-line size-[1.125rem]" />
                            {passkeyLabel}
                        </Button>
                    )}
                    {hasSocial && onSocialLogin && (
                        <SocialLoginButtons
                            providers={socialProviders}
                            onProviderClick={onSocialLogin}
                            isLoading={isLoading}
                            disabled={isSuccess}
                        />
                    )}
                    {otherWays}
                </div>
            )}
            {hasOnePress && hasForms && !linkSent && <SocialLoginDivider text="or" />}

            {/* One form at a time, with the other way as a quiet line under it: nobody has to choose before they start */}
            {hasPassword && !byLink && (
                <CredentialsForm
                    onSubmit={(credentials) => {
                        setTried('credentials');
                        return onCredentialsLogin(credentials);
                    }}
                    isLoading={isLoading}
                    isSuccess={isSuccess}
                    error={formError}
                    showForgotPassword={!!onForgotPassword}
                    onForgotPassword={onForgotPassword}
                    showRememberMe={showRememberMe}
                    rememberMeLabel={rememberMeLabel}
                    rememberMe={rememberMe}
                    onRememberMeChange={setRememberMe}
                    email={email}
                    onEmailChange={setEmail}
                    botCheck={botCheck}
                />
            )}
            {byLink && (
                <MagicLinkForm
                    onSubmit={(address) => {
                        setTried('magic-link');
                        return onMagicLinkSend(address);
                    }}
                    isLoading={isLoading}
                    error={formError}
                    success={magicLinkSuccess}
                    sentPicture={sentPicture}
                    onReset={onMagicLinkReset}
                    email={email}
                    onEmailChange={setEmail}
                    botCheck={botCheck}
                />
            )}
            {hasPassword && hasLink && !linkSent && (
                <Button
                    type="button"
                    variant="ghost"
                    className="-mt-3 w-full text-muted-foreground"
                    disabled={isLoading || isSuccess}
                    onClick={() => setMethod(byLink ? 'credentials' : 'magic-link')}
                >
                    {byLink ? <LockKeyhole className="draw-line" /> : <Mail className="draw-line" />}
                    {byLink ? 'Use my password instead' : 'Email me a sign-in link instead'}
                </Button>
            )}

            {/* Sign up link */}
            {showSignUp && onSignUpClick && (
                <p className="text-center text-sm text-muted-foreground">
                    New here?{' '}
                    <button
                        type="button"
                        onClick={onSignUpClick}
                        className="rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                    >
                        Create an account
                    </button>
                </p>
            )}
        </>
    );

    if (plain) return <div className={`flex w-full flex-col gap-6 ${className}`}>{body}</div>;
    return (
        <Card className={`w-full max-w-md ${className}`}>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
                {description && <CardDescription>{description}</CardDescription>}
            </CardHeader>
            <CardContent className="flex flex-col gap-6">{body}</CardContent>
        </Card>
    );
}
