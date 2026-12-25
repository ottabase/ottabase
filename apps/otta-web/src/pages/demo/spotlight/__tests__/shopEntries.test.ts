import { rankSpotlightResults } from '@ottabase/spotlight';
import { describe, expect, it } from 'vitest';
import { SHOP, why } from '../shopEntries';

// The page explains the package's order in its own words, so the two have to agree
describe('why an entry is where it is', () => {
    const queries = ['o', 'pr', 'proof', 'order', 'cotton', 'press leela', 'fh-10', 'who may', 'run the press', 'zzz'];

    it.each(queries)('finds the same entries as the package for “%s”', (query) => {
        const found = rankSpotlightResults(SHOP, query).map((entry) => entry.id);
        const explained = SHOP.filter((entry) => why(entry, query)).map((entry) => entry.id);
        expect([...explained].sort()).toEqual([...found].sort());
    });

    it.each(queries)('never puts a weaker reason above a stronger one in a group for “%s”', (query) => {
        const last = new Map<string, number>();
        for (const entry of rankSpotlightResults(SHOP, query)) {
            const step = why(entry, query)?.step ?? 0;
            expect(step).toBeGreaterThanOrEqual(last.get(entry.group ?? '') ?? 0);
            last.set(entry.group ?? '', step);
        }
    });

    it('starts with the group that holds the best answer', () => {
        for (const query of queries) {
            const found = rankSpotlightResults(SHOP, query);
            const steps = found.map((entry) => why(entry, query)?.step ?? 0);
            if (steps.length > 0) expect(steps[0]).toBe(Math.min(...steps));
        }
    });
});
