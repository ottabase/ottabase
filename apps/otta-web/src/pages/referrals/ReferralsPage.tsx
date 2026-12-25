/**
 * Referrals Page
 *
 * The referral dashboard for the signed-in user. The route requires a session (see the referrals
 * entry in `src/ottabase/config/packages.ts`).
 */

import { ReferralDashboard } from '@/components/ReferralDashboard';
import { useSession } from '@/lib/auth';
import { PageHeader, Skeleton } from '@ottabase/ui';

export function ReferralsPage() {
    const { user } = useSession();
    if (user?.id) return <ReferralDashboard userId={user.id} />;

    // While the session resolves: the head stands, the link is on its way.
    return (
        <div className="flex flex-col gap-10" aria-busy="true">
            <PageHeader
                title="Referrals"
                description="Send someone your link. When they sign up through it, it counts for you."
            />
            <span className="sr-only">Loading your link</span>
            <Skeleton className="h-[4.5rem] w-full rounded-xl" />
        </div>
    );
}
