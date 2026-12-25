import { describe, expect, it } from 'vitest';
import { rankSpotlightResults } from '../rank';
import type { SpotlightResult } from '../types';

const RESULTS: SpotlightResult[] = [
    { id: 'home', label: 'Home', group: 'Pages', suggested: true },
    { id: 'docs', label: 'Docs', group: 'Pages', suggested: true, keywords: ['help', 'guide'] },
    { id: 'users', label: 'Users', group: 'Admin', description: 'Accounts and roles' },
    { id: 'user-roles', label: 'Roles for users', group: 'Admin' },
    { id: 'cron', label: 'Cron jobs', group: 'Admin', description: 'What runs on a schedule' },
];
const ids = (query: string, max?: number) => rankSpotlightResults(RESULTS, query, max).map((r) => r.id);

describe('rankSpotlightResults', () => {
    it('lists the suggested entries before anything is typed, or everything when none is marked', () => {
        expect(ids('')).toEqual(['home', 'docs']);
        const plain = RESULTS.map(({ suggested: _suggested, ...rest }) => rest);
        expect(rankSpotlightResults(plain, '  ')).toHaveLength(5);
    });

    it('puts a label that starts with the query before one that only contains it', () => {
        expect(ids('user')).toEqual(['users', 'user-roles']);
    });

    it('finds entries by keyword and by description', () => {
        expect(ids('help')).toEqual(['docs']);
        expect(ids('schedule')).toEqual(['cron']);
    });

    it('needs every word to match', () => {
        expect(ids('roles accounts')).toEqual(['users']);
        expect(ids('cron nothing')).toEqual([]);
    });

    it('keeps the entries of one group together, the best match leading', () => {
        const mixed: SpotlightResult[] = [
            { id: 'a1', label: 'My theme', group: 'A' },
            { id: 'b1', label: 'Theme', group: 'B' },
            { id: 'a2', label: 'Themes', group: 'A' },
        ];
        expect(rankSpotlightResults(mixed, 'theme').map((r) => r.id)).toEqual(['b1', 'a2', 'a1']);
    });

    it('stops at the maximum', () => {
        expect(ids('', 1)).toEqual(['home']);
    });
});
