/**
 * ReferralTracker Component
 *
 * Picks up a referral link: when the address carries `?ref=name`, the browser remembers the name and the parameter
 * leaves the address, so nobody shares it on by accident. It shows nothing. The first link wins: while one name is
 * remembered, a later one changes nothing.
 *
 * Place this component at the root of your app to enable referral tracking.
 *
 * Configuration options (via ottabase.config.ts / REFERRALS_CONFIG):
 * - enabled: Enable/disable the entire referral system
 * - trackClicks: Enable/disable click tracking (still tracks conversions)
 * - expiryDays: How long stored referral codes are valid
 */

import {
    cleanReferralFromUrl,
    getReferralParamKey,
    getStoredReferralCode,
    storeReferralCode,
    trackReferralClick,
} from '@/lib/referrals';
import { REFERRALS_CONFIG } from '@/ottabase/config';
import { useEffect, useRef } from 'react';

export function ReferralTracker() {
    const hasTracked = useRef(false);

    useEffect(() => {
        if (!REFERRALS_CONFIG?.enabled || hasTracked.current) return;
        hasTracked.current = true;

        // The parameter's name is configurable, default ?ref=
        const referralCode = new URLSearchParams(window.location.search).get(getReferralParamKey());
        if (!referralCode) return;

        if (!getStoredReferralCode()) {
            storeReferralCode(referralCode);
            // It reads the UTM tags of the address, so before the address is cleaned. It reports its own failure.
            if (REFERRALS_CONFIG.trackClicks) void trackReferralClick(referralCode);
        }
        cleanReferralFromUrl();
    }, []);

    return null;
}
