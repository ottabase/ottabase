// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    session: null as null | { user: { id: string } },
    forUser: vi.fn(),
    count: vi.fn(),
    stats: vi.fn(),
}));
vi.mock('@ottabase/ottaorm/models', () => ({
    User: { find: async () => ({ get: (key: string) => ({ id: 'ada', name: 'Ada', referralUsername: 'ada' })[key] }) },
}));
vi.mock('@ottabase/db/drizzle-d1', () => ({ createD1Driver: vi.fn(() => ({})) }));
vi.mock('@ottabase/ottaorm', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@ottabase/ottaorm')>()),
    registerConnection: vi.fn(),
}));
vi.mock('@ottabase/auth/backend', () => ({ getSession: async () => h.session }));
vi.mock('../../lib/auth-utils', () => ({ getAuthOptions: () => ({}) }));
vi.mock('../../lib/admin-guard', () => ({ requireAdminAccess: vi.fn() }));
vi.mock('../../lib/rate-limiting', () => ({ enforceRateLimit: vi.fn() }));
vi.mock('@ottabase/referrals', () => ({
    ReferralTracking: { forUser: h.forUser, count: h.count, getStats: h.stats },
    generateReferralUsername: vi.fn(),
    validateReferralUsername: vi.fn(),
}));

import { handleReferralTrackingList, handleReferralUser } from '../referrals';

const list = (search = '') => {
    const url = new URL(`https://app.test/api/referrals/tracking${search}`);
    return handleReferralTrackingList({ request: new Request(url), env: { OBCF_D1: {} } as never, url });
};

describe('GET /api/referrals/tracking', () => {
    beforeEach(() => {
        h.session = { user: { id: 'ada' } };
        h.count.mockReset().mockResolvedValue(41);
        h.forUser.mockReset().mockResolvedValue([
            {
                toJson: () => ({
                    id: 't1',
                    userId: 'ada',
                    referralCode: 'ada',
                    referredUserId: 'grace-id',
                    status: 'completed',
                    ipAddress: '203.0.113.7',
                    userAgent: 'Firefox on Linux',
                    referer: 'https://private.test/page',
                    meta: { headers: { 'cf-ipcountry': 'IN' } },
                    createdAt: 1,
                    conversionAt: 2,
                }),
            },
        ]);
    });

    it('tells the referrer that someone signed up, and nothing about who or from where', async () => {
        const response = await list();
        const text = await response.text();
        expect(JSON.parse(text).data).toEqual([
            { id: 't1', referralCode: 'ada', status: 'completed', createdAt: 1, conversionAt: 2 },
        ]);
        for (const secret of ['203.0.113.7', 'Firefox', 'private.test', 'cf-ipcountry', 'grace-id']) {
            expect(text).not.toContain(secret);
        }
    });

    it('nor does the other route of the same page, which gives the totals', async () => {
        h.stats.mockResolvedValue({ total: 41, completed: 40, pending: 1 });
        const url = new URL('https://app.test/api/referrals/user');
        const response = await handleReferralUser({ request: new Request(url), env: { OBCF_D1: {} } as never, url });
        const body = (await response.json()) as Record<string, unknown>;
        expect(Object.keys(body).sort()).toEqual(['stats', 'user']);
        expect(h.forUser).not.toHaveBeenCalled();
    });

    it('counts in the database, for this person and state', async () => {
        const body = (await (await list('?status=pending&per_page=20')).json()) as any;
        expect(h.count).toHaveBeenCalledWith({ userId: 'ada', status: 'pending' });
        expect(body.pagination).toMatchObject({ total: 41, totalPages: 3 });
    });

    it('is for signed-in people', async () => {
        h.session = null;
        expect((await list()).status).toBe(401);
    });
});
