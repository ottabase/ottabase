// @vitest-environment node
// `revokeAllForUser` is one UPDATE over the table, so it runs here as real SQL (node:sqlite, in memory). So does the
// list of the organization keys a person made, which a reset leaves alone.

import { autoInit, clearConnection, registerConnection, registerModels } from '@ottabase/ottaorm';
import { drizzle } from 'drizzle-orm/d1';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ApiKey, apiKeysTable, createApiKeys } from '../index';

type Param = string | number | null;

/** The slice of the D1 binding Drizzle's D1 driver uses. */
function sqliteD1() {
    const db = new DatabaseSync(':memory:');
    const prepare = (sql: string) => {
        let params: Param[] = [];
        const all = () => db.prepare(sql).all(...params) as Record<string, unknown>[];
        const statement = {
            bind(...values: unknown[]) {
                params = values.map((v) => (typeof v === 'boolean' ? Number(v) : ((v ?? null) as Param)));
                return statement;
            },
            all: async () => ({ results: all(), success: true, meta: {} }),
            raw: async () => all().map((row) => Object.values(row)),
            run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
        };
        return statement;
    };
    return { prepare };
}

const clock = { now: Date.UTC(2026, 11, 1) };
const keys = createApiKeys<object>({ now: () => clock.now });
const issue = async (appId: string, organizationId: string, userId: string | null) =>
    (await keys.issue({}, { appId, organizationId, userId }, { name: 'k', scopes: ['read'] })).key;
const works = async (key: string) => (await keys.verify({}, key)).ok;

beforeEach(async () => {
    const d1 = sqliteD1();
    const db = drizzle(d1 as never);
    const driver = {
        getDb: () => db,
        execute: (query: never) => db.all(query),
        executeRaw: (sql: string, params: unknown[] = []) =>
            d1
                .prepare(sql)
                .bind(...params)
                .all(),
    };
    const result = await autoInit({ driver: driver as never, schema: { apiKeysTable }, verbose: false });
    expect(result.details.errors).toEqual([]);
    registerConnection('default', driver as never);
    registerModels([ApiKey]);
});
afterEach(() => clearConnection('default'));

it("revokes one person's keys in every organization, and nobody else's", async () => {
    const mine = [await issue('app', 'org-1', 'u-1'), await issue('app', 'org-2', 'u-1')];
    const others = [
        await issue('app', 'org-1', 'u-2'),
        await issue('app', 'org-1', null), // the organization's own
        await issue('other-app', 'org-1', 'u-1'),
    ];
    expect(await keys.revokeAllForUser({}, { appId: 'app', userId: 'u-1' })).toBe(2);
    expect(await Promise.all(mine.map(works))).toEqual([false, false]);
    expect(await Promise.all(others.map(works))).toEqual([true, true, true]);
    // '' is how the organization's own key is stored: never a person
    expect(await keys.revokeAllForUser({}, { appId: 'app', userId: '' })).toBe(0);
    expect(await works(others[1])).toBe(true);
});

it('leaves the date of a key that was revoked before', async () => {
    const subject = { appId: 'app', organizationId: 'org-1', userId: 'u-1' };
    const { record } = await keys.issue({}, subject, { name: 'old' });
    await keys.revoke({}, subject, record.id);
    const before = clock.now;
    clock.now += 60_000;
    expect(await keys.revokeAllForUser({}, { appId: 'app', userId: 'u-1' })).toBe(0);
    expect((await keys.list({}, subject))[0].revokedAt).toBe(before);
});

it('lists the organization keys a person made that still work, newest first', async () => {
    const organization = { appId: 'app', organizationId: 'org-1', userId: null };
    const make = (name: string, createdBy: string | null, expiresAt?: number) =>
        keys.issue({}, organization, { name, createdBy, expiresAt });
    await make('first', 'u-1');
    clock.now += 1000;
    await make('second', 'u-1');
    const revoked = await make('revoked', 'u-1');
    await keys.revoke({}, organization, revoked.record.id);
    await make('expired', 'u-1', clock.now + 500);
    await make('theirs', 'u-2');
    await make('nobody', null);
    // A person's own key is theirs, whoever is named as its maker
    await keys.issue({}, { ...organization, userId: 'u-1' }, { name: 'personal', createdBy: 'u-2' });
    await keys.issue({}, { ...organization, appId: 'other-app' }, { name: 'elsewhere', createdBy: 'u-1' });
    clock.now += 1000;

    // Fifty newer keys that were revoked again do not push the two that work out of the list
    for (let round = 0; round < 50; round += 1) {
        clock.now += 1;
        const { record } = await keys.issue(
            {},
            { ...organization, organizationId: `org-${round}` },
            { name: 'gone', createdBy: 'u-1' },
        );
        await keys.revoke({}, { ...organization, organizationId: `org-${round}` }, record.id);
    }

    const made = await keys.listOrganizationKeysMadeBy({}, { appId: 'app', userId: 'u-1' });
    expect(made.map((key) => key.name)).toEqual(['second', 'first']);
    expect(made.every((key) => key.userId === null && key.createdBy === 'u-1')).toBe(true);
    expect(await keys.listOrganizationKeysMadeBy({}, { appId: 'app', userId: '' })).toEqual([]);
    const personal = (await keys.list({}, { ...organization, userId: 'u-1' }))[0];
    expect(personal.createdBy).toBe('u-1');
});
