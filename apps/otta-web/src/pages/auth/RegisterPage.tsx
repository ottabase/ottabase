import { AuthFrame } from '@/components/auth/AuthFrame';
import { useAppBrand } from '@/hooks/useAppBrand';
import { useSession } from '@/lib/auth';
import { registerWithCredentials } from '@/lib/auth-api';
import { rememberReturnPath, resolveAuthRedirect } from '@/lib/auth-redirect';
import {
    clearStoredReferralCode,
    extractUtmParams,
    getReferralExpiryInfo,
    getStoredReferralCode,
} from '@/lib/referrals';
import { RegisterForm, type RegisterFormData } from '@ottabase/auth/components';
import { useTurnstile } from '@ottabase/ui/turnstile';
import { Link, useNavigate } from '@tanstack/react-router';
import { Gift } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TURNSTILE_ACTIONS } from '../../../ottabase/turnstile';
import { isAddressTaken } from './refusals';
import { VerifyAddress } from './VerifyAddress';

const LINK =
    'rounded-sm font-medium text-foreground underline decoration-input underline-offset-4 transition duration-fast ease-theme hover:decoration-current';

export function RegisterPage() {
    const { name: brandName } = useAppBrand();
    const navigate = useNavigate();
    const { login } = useSession();
    const [error, setError] = useState<string>();
    const [addressTaken, setAddressTaken] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [referralCode, setReferralCode] = useState<string | null>(null);
    const [referralExpiry, setReferralExpiry] = useState<{ daysRemaining: number } | null>(null);
    const [verificationRequired, setVerificationRequired] = useState(false);
    const [verificationSent, setVerificationSent] = useState(false);
    const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
    const hasNavigated = useRef(false);
    const redirectTarget = useRef(resolveAuthRedirect());
    const human = useTurnstile(TURNSTILE_ACTIONS.register);

    // Check for stored referral code on mount
    useEffect(() => {
        const code = getStoredReferralCode();
        if (code) {
            setReferralCode(code);
            const expiry = getReferralExpiryInfo();
            setReferralExpiry({ daysRemaining: expiry.daysRemaining || 0 });
        }
    }, []);

    const handleRegister = async (data: RegisterFormData) => {
        setIsLoading(true);
        setError(undefined);
        setAddressTaken(false);

        try {
            const utm = extractUtmParams();
            const registerResult = await registerWithCredentials(
                {
                    name: data.name,
                    email: data.email,
                    password: data.password,
                    referralCode: referralCode || undefined,
                    ...utm,
                },
                { headers: await human.headers() },
            );

            if (!registerResult.success && isAddressTaken(registerResult)) {
                setAddressTaken(true);
                setIsLoading(false);
                return;
            }
            if (!registerResult.success) {
                throw new Error(registerResult.error || 'Your account was not created. Try again.');
            }

            if (registerResult.requiresEmailVerification) {
                setVerificationRequired(true);
                setVerificationSent(!!registerResult.verificationSent);
                setRegisteredEmail(data.email);
                clearStoredReferralCode();
                setSuccess(true);
                setIsLoading(false);
                return;
            }

            // Register already signed the account in (the cookie is set); adopt its session.
            if (registerResult.session) {
                login(registerResult.session);
            }

            clearStoredReferralCode();
            setSuccess(true);
            setIsLoading(false);

            // Redirect after brief delay to show success message
            setTimeout(() => {
                if (hasNavigated.current) return;
                hasNavigated.current = true;
                navigate({ to: redirectTarget.current, replace: true });
            }, 1000);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Your account was not created. Try again.');
            setIsLoading(false);
        }
    };

    // Beside the address, with the way on: they most likely forgot they had signed up
    const fieldErrors = useMemo(
        () =>
            addressTaken
                ? {
                      email: (
                          <>
                              This address already has an account.{' '}
                              <Link
                                  to="/login"
                                  onClick={() => rememberReturnPath(redirectTarget.current)}
                                  className="rounded-sm font-medium underline underline-offset-4"
                              >
                                  Sign in instead
                              </Link>
                          </>
                      ),
                  }
                : undefined,
        [addressTaken],
    );

    const footer = (
        <>
            Already have an account?{' '}
            <Link to="/login" onClick={() => rememberReturnPath(redirectTarget.current)} className={LINK}>
                Sign in
            </Link>
        </>
    );

    if (verificationRequired && registeredEmail) {
        return (
            <AuthFrame title={verificationSent ? 'Check your email' : 'One more step'} footer={footer}>
                <VerifyAddress email={registeredEmail} alreadySent={verificationSent}>
                    <p className="text-[0.9375rem] leading-relaxed text-muted-foreground">
                        Your account is made. Before you sign in, verify{' '}
                        <strong className="break-words font-medium text-foreground">{registeredEmail}</strong> with a
                        link we send there.
                    </p>
                </VerifyAddress>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            title="Create your account"
            description={`One account for everything in ${brandName}.`}
            footer={footer}
        >
            {referralCode && (
                <p className="flex items-start gap-2.5 rounded-lg border bg-card px-3.5 py-3 text-sm leading-relaxed">
                    <Gift className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                        You were referred by <strong className="font-medium">{referralCode}</strong>
                        {referralExpiry && referralExpiry.daysRemaining > 0 && (
                            <span className="block text-muted-foreground">
                                It counts for {referralExpiry.daysRemaining} more{' '}
                                {referralExpiry.daysRemaining === 1 ? 'day' : 'days'}.
                            </span>
                        )}
                    </span>
                </p>
            )}
            <RegisterForm
                onSubmit={handleRegister}
                botCheck={human.widget}
                isLoading={isLoading}
                error={error}
                fieldErrors={fieldErrors}
                success={success}
                successMessage="Your account is ready"
                showTermsCheckbox
                termsContent={
                    <span>
                        I agree to the{' '}
                        <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className={LINK}>
                            Terms of Service
                        </a>{' '}
                        and the{' '}
                        <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className={LINK}>
                            Privacy Policy
                        </a>
                    </span>
                }
            />
        </AuthFrame>
    );
}
