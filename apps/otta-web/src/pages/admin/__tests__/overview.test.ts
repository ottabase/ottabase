import { describe, expect, it } from 'vitest';
import { verdict } from '../AdminIndexPage';
import { readinessProblems } from '../useReadiness';

describe('Admin overview', () => {
    it('answers in the headline', () => {
        expect(verdict(0)).toBe('Nothing needs you');
        expect(verdict(1)).toBe('One thing needs you');
        expect(verdict(3)).toBe('Three things need you');
        expect(verdict(9)).toBe('Nine things need you');
    });

    it('names each problem once, and leaves optional settings out of it', () => {
        const report = {
            settings: [
                { key: 'AUTH_SECRET', required: true, set: false },
                { key: 'AUTH_SECRET', required: true, set: false },
                { key: 'SENTRY_DSN', required: false, set: false },
                { key: 'AUTH_URL', required: true, set: true },
            ],
            checks: [
                { name: 'og:render', ok: false },
                { name: 'db', ok: true },
            ],
        } as unknown as Parameters<typeof readinessProblems>[0];
        expect(readinessProblems(report)).toEqual({ missing: ['AUTH_SECRET'], failing: ['og:render'] });
    });
});
