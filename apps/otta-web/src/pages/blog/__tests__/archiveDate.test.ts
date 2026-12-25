import { describe, expect, it } from 'vitest';
import { parseArchiveParams } from '../archiveDate';

describe('parseArchiveParams', () => {
    it('reads a year and a month', () => {
        expect(parseArchiveParams({ year: '2026' })).toEqual({ year: 2026, month: null, invalidMonth: false });
        expect(parseArchiveParams({ year: '2026', month: '12' })).toEqual({
            year: 2026,
            month: 12,
            invalidMonth: false,
        });
    });

    it('says when a month was given that is no month, rather than showing the whole year', () => {
        for (const month of ['0', '13', '1.5', 'august', '']) {
            expect(parseArchiveParams({ year: '2026', month }).invalidMonth, month).toBe(true);
        }
    });

    it('refuses a year out of range or unreadable', () => {
        for (const year of ['1969', '2101', 'soon', undefined]) expect(parseArchiveParams({ year }).year).toBeNull();
    });
});
