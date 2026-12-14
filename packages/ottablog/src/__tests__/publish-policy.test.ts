import type { SecurityContext } from '@ottabase/ottaorm';
import { describe, expect, it } from 'vitest';
import { mayPublishInMode } from '../publish-policy';

const ctx = (over: Partial<SecurityContext>): SecurityContext =>
    ({ userId: 'u1', organizationId: 'org-1', appId: 'app', permissions: [], ...over }) as SecurityContext;

describe('mayPublishInMode', () => {
    it('lets a platform administrator publish in either mode', () => {
        expect(mayPublishInMode(ctx({ platformAdmin: true }), 'platform')).toBe(true);
        expect(mayPublishInMode(ctx({ platformAdmin: true }), 'org')).toBe(true);
    });

    it('in platform mode, posts:publish inside an organization is not enough', () => {
        expect(mayPublishInMode(ctx({ permissions: ['posts:publish'] }), 'platform')).toBe(false);
    });

    it('in org mode, posts:publish is enough', () => {
        expect(mayPublishInMode(ctx({ permissions: ['posts:publish'] }), 'org')).toBe(true);
    });

    it('without posts:publish and without platform admin, never publishes', () => {
        expect(mayPublishInMode(ctx({ permissions: ['posts:update'] }), 'org')).toBe(false);
        expect(mayPublishInMode(ctx({ permissions: ['posts:update'] }), 'platform')).toBe(false);
    });
});
