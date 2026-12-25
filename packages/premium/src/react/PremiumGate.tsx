'use client';

// ============================================================
// @ottabase/premium/react: the UI gate
// ============================================================
// Wrap any paid surface. Closed gates say so instead of rendering the children, and
// never render a half-working version of the feature: a disabled button that 402s on
// click is a worse experience than an honest "this needs a license".
//
// CALM ON PURPOSE. It says what is closed, why, and what opens it, once. No blurred
// preview of the feature, no countdown, no "you are missing out".
// ============================================================

import { Button, PremiumMark, Skeleton } from '@ottabase/ui';
import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePremiumEnabled, usePremiumFeature } from './hooks';
import type { PremiumGateAnswer } from '../types';

export interface PremiumGateProps {
    /** Which Premium Package this surface belongs to. */
    packageKey: string;
    /** Optional feature id. Omit to gate on the package's license alone. */
    feature?: string;
    children: ReactNode;
    /**
     * What to render when the gate is closed. Defaults to `PremiumUpsell`.
     * Pass `null` to render nothing (right for a nav item; wrong for a whole page).
     */
    fallback?: ReactNode | ((answer: PremiumGateAnswer) => ReactNode);
    /** What stands there while entitlements load. Defaults to a skeleton. */
    loading?: ReactNode;
    /** What is closed: "Delivery log". Heading of the default notice. */
    title?: string;
    /** What it does, for someone who has never seen it. */
    description?: string;
}

const REASON_COPY: Record<PremiumGateAnswer['reason'], string> = {
    OK: 'The license is good.',
    IN_GRACE: 'The license has run out, and still counts for a few days.',
    LICENSE_MISSING: 'No license key is installed for this package yet.',
    LICENSE_EXPIRED: 'The license for this package has run out.',
    LICENSE_SIGNATURE_INVALID: 'The installed license key is not valid for this package.',
    LICENSE_PACKAGE_MISMATCH: 'The installed license key belongs to a different package.',
    LICENSE_NOT_YET_VALID: 'The license has not started yet.',
    NO_PUBLIC_KEY: 'This package asks for no license.',
    LICENSE_APP_MISMATCH: 'The installed license key was made for a different app.',
    LICENSE_MALFORMED: 'The installed license key could not be read. It may have been cut short when it was pasted.',
    FEATURE_NOT_IN_PLAN: 'This is not included in the current plan.',
    LIMIT_REACHED: 'The current plan is used up.',
    PACKAGE_DISABLED: 'This package is switched off for this deployment.',
    PACKAGE_UNKNOWN: 'This package is not installed.',
};

/** Why a gate is closed or a license is not good, in a sentence. */
export const explainPremiumReason = (reason: PremiumGateAnswer['reason']): string =>
    REASON_COPY[reason] ?? 'This needs an active license.';

/** The default closed-gate surface. Exported so a host can reuse it in a custom fallback. */
export function PremiumUpsell({
    answer,
    title = 'Premium feature',
    description,
}: {
    answer: PremiumGateAnswer;
    title?: string;
    /** What the feature does. The reason it is closed is always said as well. */
    description?: string;
}) {
    const { reason, limit, upsell, purchaseUrl } = answer;
    return (
        // It stands where the feature would, never over the page: the lock sits on the line the
        // feature would have continued.
        <section
            data-slot="premium-gate"
            aria-label={title}
            className="flex flex-col items-start gap-4 rounded-xl border bg-card p-5 sm:p-6"
        >
            <span aria-hidden="true" className="flex w-full items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground shadow-xs">
                    <LockKeyhole className="size-4" />
                </span>
                <span className="h-px flex-1 border-t border-dashed" />
            </span>
            <div className="flex flex-col gap-1.5">
                <h3 className="font-heading text-base font-semibold tracking-[-0.02em] text-foreground">{title}</h3>
                {description && (
                    <p className="max-w-[62ch] text-pretty text-sm leading-relaxed text-foreground">{description}</p>
                )}
                <p className="max-w-[62ch] text-pretty text-sm leading-relaxed text-muted-foreground">
                    {explainPremiumReason(reason)}
                    {reason === 'LIMIT_REACHED' && limit !== undefined && ` It includes ${limit.toLocaleString()}.`}
                </p>
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
                {/* Only where paying is what opens it: a package that is switched off is not for sale here. */}
                {purchaseUrl && upsell ? (
                    <Button asChild size="sm" variant="outline">
                        <a href={purchaseUrl} target="_blank" rel="noreferrer noopener">
                            View plans
                        </a>
                    </Button>
                ) : (
                    <span />
                )}
                <span className="font-mono text-xs text-muted-foreground">{reason}</span>
            </div>
        </section>
    );
}

export function PremiumGate({
    packageKey,
    feature,
    children,
    fallback,
    loading,
    title,
    description,
}: PremiumGateProps) {
    // Both hooks run unconditionally: `feature` picks which ANSWER is used, never which
    // hook is called, so the hook order stays stable across renders.
    const packageAnswer = usePremiumEnabled(packageKey);
    const featureAnswer = usePremiumFeature(packageKey, feature ?? '');
    const answer = feature ? featureAnswer : packageAnswer;

    if (answer.isLoading) {
        return <>{loading ?? <Skeleton className="h-24 rounded-xl" aria-busy="true" />}</>;
    }

    if (answer.allowed) {
        return <>{children}</>;
    }

    if (fallback !== undefined) {
        return <>{typeof fallback === 'function' ? fallback(answer) : fallback}</>;
    }

    return <PremiumUpsell answer={answer} title={title} description={description} />;
}

/** Small inline marker for nav entries and list rows. Renders nothing when active. */
export function PremiumBadge({ packageKey }: { packageKey: string }) {
    const answer = usePremiumEnabled(packageKey);
    if (answer.isLoading || answer.allowed) return null;
    return <PremiumMark />;
}
