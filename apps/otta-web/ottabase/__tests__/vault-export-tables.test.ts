// What a person may download of their own data is a list in the app. This keeps the list free of the columns that
// are kept back everywhere else.

import { describe, expect, it } from 'vitest';
import { vaultExportTables } from '../packages/vault';

const KEPT_BACK = /hash|secret|token|password|cipher|ip_address|user_agent|private|email|referred/;

describe('the tables of a personal export', () => {
    it('lists no column that holds a secret, an address or a note kept from readers', () => {
        const listed = Object.entries(vaultExportTables).flatMap(([table, entry]) =>
            entry.columns.map((column) => `${table}.${column}`),
        );
        expect(listed.length).toBeGreaterThan(0);
        expect(listed.filter((name) => KEPT_BACK.test(name.split('.')[1]!))).toEqual([]);
    });

    it('lists no table that holds sign-in secrets', () => {
        for (const table of ['accounts', 'authenticators', 'oauth_tokens', 'oauth_codes', 'verification_tokens']) {
            expect(Object.keys(vaultExportTables)).not.toContain(table);
        }
    });
});
