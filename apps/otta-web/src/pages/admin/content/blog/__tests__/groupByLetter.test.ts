import { describe, expect, it } from 'vitest';
import { groupByLetter } from '../groupByLetter';

const index = (names: string[]) => groupByLetter(names, (name) => name).map((g) => [g.letter, ...g.items]);

describe('groupByLetter', () => {
    it('sorts without minding case and groups by first letter', () => {
        expect(index(['paper', 'Oslo', 'Photography', 'ovens'])).toEqual([
            ['O', 'Oslo', 'ovens'],
            ['P', 'paper', 'Photography'],
        ]);
    });
    it('puts an accented letter with its plain one, and digits together', () => {
        expect(index(['Émile', 'editor', '35mm', '2003'])).toEqual([
            ['#', '35mm', '2003'],
            ['E', 'editor', 'Émile'],
        ]);
    });
    it('keeps scripts that are not Latin under their own letters', () => {
        expect(index(['മലയാളം'])).toEqual([['മ', 'മലയാളം']]);
    });
});
