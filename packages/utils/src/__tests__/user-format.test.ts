import { afterEach, describe, expect, it } from 'vitest';
import {
    canonicalLocale,
    canonicalTimezone,
    formatDateForUser,
    formatNumberForUser,
    getUserLocale,
    isValidLocale,
    relativeTime,
    setLocaleConfig,
    setTimezoneConfig,
} from '../timezone';

describe('user locale + timezone formatting', () => {
    afterEach(() => {
        setLocaleConfig({ userLocale: null });
        setTimezoneConfig({ userTimezone: undefined });
    });

    it('validates and canonicalises locales and zones', () => {
        expect(isValidLocale('en-us')).toBe(true);
        expect(canonicalLocale('en-us')).toBe('en-US');
        expect(isValidLocale('not a locale')).toBe(false);
        expect(canonicalTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
        expect(canonicalTimezone('Asia/Mumbai')).toBeNull();
    });

    it('formats with the configured user locale and timezone', () => {
        setLocaleConfig({ userLocale: 'de-DE' });
        setTimezoneConfig({ userTimezone: 'Asia/Kolkata' });
        expect(getUserLocale()).toBe('de-DE');
        // 2025-02-10T12:04:00Z is 17:34 in Kolkata
        const out = formatDateForUser('2025-02-10T12:04:00Z');
        expect(out).toContain('10.02.2025');
        expect(out).toContain('17:34');
        expect(formatDateForUser('2025-02-10T12:04:00Z', 'date')).toBe('10.02.2025');
        expect(formatNumberForUser(1234.5)).toBe('1.234,5');
    });

    it('says how long ago in the words of the locale', () => {
        const now = Date.parse('2026-03-10T12:00:00Z');
        const ago = (ms: number) => relativeTime(now - ms, now);
        const hour = 3_600_000;
        setLocaleConfig({ userLocale: 'en-US' });
        expect(ago(20_000)).toBe('now');
        // A clock that is a little ahead is not the future
        expect(ago(-20_000)).toBe('now');
        expect(ago(5 * 60_000)).toBe('5 minutes ago');
        expect(ago(3 * hour)).toBe('3 hours ago');
        expect(ago(26 * hour)).toBe('yesterday');
        expect(ago(-49 * hour)).toBe('in 2 days');
        expect(ago(40 * 24 * hour)).toBe('last month');
        setLocaleConfig({ userLocale: 'de-DE' });
        expect(ago(3 * hour)).toBe('vor 3 Stunden');
        expect(relativeTime('nope')).toBe('');
        expect(relativeTime(null)).toBe('');
    });

    it('never renders an invalid date', () => {
        expect(formatDateForUser('nope')).toBe('');
        expect(formatDateForUser(null)).toBe('');
    });
});
