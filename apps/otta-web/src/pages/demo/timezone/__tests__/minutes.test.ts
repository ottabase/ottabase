import { describe, expect, it } from 'vitest';
import { angleOf, dayApart, minutesTo, span, wallMinutes } from '../minutes';

const at = Date.UTC(2026, 0, 15, 20, 30); // 15 January, 20:30 in UTC

describe('the wall', () => {
    it('reads the time in a zone, past midnight and with half hours', () => {
        expect(wallMinutes(at, 'UTC')).toBe(20 * 60 + 30);
        expect(wallMinutes(at, 'Asia/Kolkata')).toBe(2 * 60);
        expect(wallMinutes(at, 'America/New_York')).toBe(15 * 60 + 30);
    });

    it('follows summer time', () => {
        const july = Date.UTC(2026, 6, 15, 12);
        expect(wallMinutes(july, 'Europe/Lisbon') - wallMinutes(at, 'Europe/Lisbon')).toBe(13 * 60 - (20 * 60 + 30));
    });

    it('knows whose day is whose', () => {
        expect(dayApart(at, 'Asia/Kolkata', 'America/New_York')).toBe(1);
        expect(dayApart(at, 'America/New_York', 'Asia/Kolkata')).toBe(-1);
        expect(dayApart(at, 'Europe/Lisbon', 'UTC')).toBe(0);
    });
});

describe('a hand', () => {
    it('points clockwise from twelve', () => {
        expect(angleOf(0, -10)).toBe(0);
        expect(angleOf(10, 0)).toBe(90);
        expect(angleOf(-10, 0)).toBe(270);
    });

    it('goes the short way, on into the next hour and back into the last', () => {
        expect(minutesTo(30, 14 * 60 + 55, 60)).toBe(10); // from :55 to :05
        expect(minutesTo(330, 14 * 60 + 5, 60)).toBe(-10); // from :05 to :55
        expect(minutesTo(90, 14 * 60, 720)).toBe(60); // from two to three
    });
});

it('writes a difference', () => {
    expect([span(630), span(-60), span(45), span(0)]).toEqual(['10 h 30 min', '1 h', '45 min', '']);
});
