import { describe, expect, it } from 'vitest';
import { readinessVerdict, versionLabel, wranglerCommand } from '../SystemReadiness';

describe('System readiness helpers', () => {
    it('names the running build by its tag (the commit) and its age, else a short version id', () => {
        const now = Date.parse('2026-10-29T12:00:00Z');
        expect(versionLabel({ id: 'a1b2c3d4-e5f6', tag: 'abc1234', createdAt: '2026-10-29T10:00:00Z' }, now)).toBe(
            'abc1234, deployed 2 hours ago',
        );
        expect(versionLabel({ id: 'a1b2c3d4-e5f6', tag: null, createdAt: null }, now)).toBe('a1b2c3d4');
    });

    it('offers wrangler secret put for missing secrets only', () => {
        expect(wranglerCommand({ key: 'AUTH_SECRET', kind: 'secret', secret: true })).toBe(
            'pnpm wrangler secret put AUTH_SECRET',
        );
        expect(wranglerCommand({ key: 'AUTH_URL', kind: 'var', secret: false })).toBeNull();
        expect(wranglerCommand({ key: 'OBCF_KV', kind: 'binding', secret: true })).toBeNull();
    });

    it('says the verdict in one sentence', () => {
        expect(readinessVerdict({ missing: [], failing: [] })).toBe('Everything it needs is in place');
        expect(readinessVerdict({ missing: ['A'], failing: [] })).toBe('One required setting is missing');
        expect(readinessVerdict({ missing: [], failing: ['a', 'b'] })).toBe('Two checks fail');
        expect(readinessVerdict({ missing: ['A'], failing: ['a', 'b', 'c'] })).toBe(
            'One setting is missing and three checks fail',
        );
        expect(readinessVerdict({ missing: Array.from({ length: 12 }, String), failing: ['a'] })).toBe(
            '12 settings are missing and one check fails',
        );
    });
});
