import { describe, expect, it } from 'vitest';
import { asValue, envDecides, layers } from '../ConfigDemoPage';

const names = (file: Record<string, string>, env: Record<string, string>) => {
    const { defaults, withFile, resolved } = layers(file, env);
    return [defaults.appName, withFile.appName, resolved.appName];
};

describe('the config demo', () => {
    it('lets the environment win over the file, and the file over the default', () => {
        expect(names({}, {})).toEqual(['My app', 'My app', 'My app']);
        expect(names({ appName: 'Fernhill' }, {})).toEqual(['My app', 'Fernhill', 'Fernhill']);
        expect(names({ appName: 'Fernhill' }, { appName: 'Staging' })).toEqual(['My app', 'Fernhill', 'Staging']);
    });

    it('ignores an environment value that is not of the kind, as the page says', () => {
        const typo = layers({ referrals: 'true', pageSize: '25' }, { referrals: 'ture', pageSize: 'many' }).resolved;
        expect(typo.features.referrals.enabled).toBe(true);
        expect(typo.features.pagination.defaultPageSize).toBe(25);
    });

    it('knows when the environment decided, by every word the resolver takes', () => {
        for (const yes of ['true', '1', 'yes', 'on', 'false', '0', 'no', 'off', 'NO']) {
            expect([yes, envDecides('referrals', yes)]).toEqual([yes, true]);
        }
        for (const not of ['', '  ', 'ture', 'maybe'])
            expect([not, envDecides('referrals', not)]).toEqual([not, false]);
        expect([
            envDecides('pageSize', '50'),
            envDecides('pageSize', 'many'),
            envDecides('appName', 'Staging'),
        ]).toEqual([true, false, true]);
    });

    it('reads what is typed as the value a file would hold', () => {
        expect([asValue('number', '25'), asValue('number', 'x'), asValue('boolean', 'false')]).toEqual([
            25,
            undefined,
            false,
        ]);
        expect(asValue('text', '  ')).toBeUndefined();
    });
});
