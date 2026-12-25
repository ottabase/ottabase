import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({ enabled: true, trackClicks: true, expiryDays: 90, referralParam: 'ref' }));
const api = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true })));
vi.mock('@/ottabase/config', () => ({ REFERRALS_CONFIG: config }));
vi.mock('@/lib/api', () => ({ api }));

import { clearStoredReferralCode, getStoredReferralCode } from '@/lib/referrals';
import { ReferralTracker } from '@/components/ReferralTracker';

const visit = (address: string) => {
    window.history.replaceState({}, '', address);
    return render(
        <StrictMode>
            <ReferralTracker />
        </StrictMode>,
    );
};

describe('ReferralTracker', () => {
    beforeEach(() => {
        Object.assign(config, { enabled: true, trackClicks: true });
        clearStoredReferralCode();
        api.mockClear();
    });

    it('remembers the name, counts one click with its campaign, and cleans the address', () => {
        const { container } = visit('/blog?ref=ada&utm_source=poster');
        expect(getStoredReferralCode()).toBe('ada');
        expect(api).toHaveBeenCalledTimes(1);
        // The campaign is read from the address before the address is cleaned.
        const [endpoint, request] = api.mock.calls[0] as unknown as [string, { body: object }];
        expect(endpoint).toBe('/api/referrals/track');
        expect(request.body).toMatchObject({ referralCode: 'ada' });
        expect(JSON.stringify(request.body)).toContain('poster');
        expect(window.location.search).toBe('?utm_source=poster');
        expect(container).toBeEmptyDOMElement();
    });

    it('keeps the first link: a later one is neither remembered nor counted', () => {
        visit('/?ref=ada').unmount();
        api.mockClear();
        visit('/?ref=grace');
        expect(getStoredReferralCode()).toBe('ada');
        expect(api).not.toHaveBeenCalled();
        expect(window.location.search).toBe('');
    });

    it('remembers without counting when clicks are off', () => {
        config.trackClicks = false;
        visit('/?ref=ada');
        expect(getStoredReferralCode()).toBe('ada');
        expect(api).not.toHaveBeenCalled();
    });

    it('does nothing when referrals are off', () => {
        config.enabled = false;
        visit('/?ref=ada');
        expect(getStoredReferralCode()).toBeNull();
        expect(window.location.search).toBe('?ref=ada');
    });
});
