// Two caches over one KV namespace stand for two copies of the Worker.
import type { KVClient } from '@ottabase/cf';
import { describe, expect, it } from 'vitest';
import { RBACCache } from '../cache';

function kv() {
    const stored = new Map<string, string>();
    const get = (key: string) => stored.get(key) ?? null;
    return {
        getText: async (key: string) => ({ success: true, data: get(key) }),
        getJSON: async (key: string) => ({ success: true, data: JSON.parse(get(key) ?? 'null') }),
        put: async (key: string, value: string) => ({ success: true, data: void stored.set(key, value) }),
        putJSON: async (key: string, value: unknown) => ({
            success: true,
            data: void stored.set(key, JSON.stringify(value)),
        }),
    } as unknown as KVClient;
}

describe('RBACCache invalidation', () => {
    it('makes what KV holds for the organization old, for every copy of the Worker', async () => {
        const shared = kv();
        const [one, two] = [new RBACCache({ kv: shared }), new RBACCache({ kv: shared })];
        await one.setUserRoles('u1', ['admin'], 'org-1');
        await one.setUserRoles('u1', ['admin'], 'org-1', 'web');
        await one.setUserRoles('u1', ['admin'], 'org-2');
        expect(await two.getUserRoles('u1', 'org-1')).toEqual(['admin']);

        await one.invalidateOrganization('org-1');

        for (const cache of [one, two]) {
            expect(await cache.getUserRoles('u1', 'org-1')).toBeNull();
            expect(await cache.getUserRoles('u1', 'org-1', 'web')).toBeNull();
            expect(await cache.getUserRoles('u1', 'org-2')).toEqual(['admin']);
        }
    });

    it('has no other way to invalidate, which would leave a removed role in KV', () => {
        const methods = Object.getOwnPropertyNames(RBACCache.prototype);
        expect(methods.filter((name) => name.startsWith('invalidate'))).toEqual(['invalidateOrganization']);
    });
});
