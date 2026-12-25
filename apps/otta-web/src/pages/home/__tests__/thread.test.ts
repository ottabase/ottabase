import { describe, expect, it } from 'vitest';
import { rowsPath, threadPath, type Word } from '../thread';

describe('threadPath', () => {
    it('is one stroke, however many places it visits', () => {
        const path = threadPath([
            { left: 0, right: 40, y: 10 },
            { left: 100, right: 150, y: 10 },
            { left: 20, right: 60, y: 60 },
        ]);
        expect(path.match(/M/g)).toHaveLength(1);
        expect(path.match(/C/g)).toHaveLength(2);
    });

    it('enters each place at its nearer end, so it never doubles back over it', () => {
        // From x = 150 the next place is to the left: it is entered at 60 and left at 20
        const path = threadPath([
            { left: 100, right: 150, y: 10 },
            { left: 20, right: 60, y: 60 },
        ]);
        expect(path.endsWith('60 60H20')).toBe(true);
    });

    it('draws nothing for nothing', () => {
        expect(threadPath([])).toBe('');
    });
});

describe('rowsPath', () => {
    /** Four rows of words, 40 apart: the text of a row is 30 high and ends at its `y`. */
    const word = (row: number, left: number, right: number, on = false): Word => ({
        left,
        right,
        y: 30 + row * 40,
        on,
    });
    const FIELD = [
        [word(0, 0, 80, true), word(0, 100, 180), word(0, 200, 280, true), word(0, 300, 340)],
        [word(1, 0, 120), word(1, 140, 380)],
        [word(2, 0, 60), word(2, 80, 200, true)],
        [word(3, 0, 90), word(3, 110, 160, true), word(3, 180, 320)],
    ].flat();
    /** The path as points, close enough together that none could jump a word. */
    const points = (d: string) => {
        const at = { x: 0, y: 0 };
        const out: { x: number; y: number }[] = [];
        for (const [, letter, rest] of d.matchAll(/([MHVCQ])([^MHVCQ]*)/g)) {
            const v = rest.trim().split(' ').map(Number);
            const to =
                letter === 'H'
                    ? { x: v[0], y: at.y }
                    : letter === 'V'
                      ? { x: at.x, y: v[0] }
                      : { x: v.at(-2)!, y: v.at(-1)! };
            // A curve here never leaves the box between its ends
            for (let i = letter === 'M' ? 20 : 0; i <= 20; i++) {
                out.push({ x: at.x + ((to.x - at.x) * i) / 20, y: at.y + ((to.y - at.y) * i) / 20 });
            }
            Object.assign(at, to);
        }
        return out;
    };

    it('is one stroke that touches every word it is for', () => {
        const d = rowsPath(FIELD);
        expect(d.match(/M/g)).toHaveLength(1);
        for (const stop of FIELD.filter((one) => one.on)) {
            expect(points(d).some((p) => p.y === stop.y && p.x > stop.left && p.x < stop.right)).toBe(true);
        }
    });

    it('never runs over a word', () => {
        for (const { x, y } of points(rowsPath(FIELD))) {
            const crossed = FIELD.find((one) => x > one.left && x < one.right && y > one.y - 30 && y < one.y);
            expect(crossed, `at ${x}, ${y}`).toBeUndefined();
        }
    });

    it('has no step too steep to be drawn by hand, also where a word stands at the turn', () => {
        const drop = 5;
        const d = rowsPath([...FIELD, word(4, 0, 70, true)], { drop });
        let [x, y] = [0, 0];
        for (const [, letter, rest] of d.matchAll(/([MHVCQ])([^MHVCQ]*)/g)) {
            const v = rest.trim().split(' ').map(Number);
            const [toX, toY] = letter === 'H' ? [v[0], y] : letter === 'V' ? [x, v[0]] : [v.at(-2)!, v.at(-1)!];
            // A change of height along a row takes more than twice as long as it is high
            if (letter === 'C') expect(Math.abs(toX - x)).toBeGreaterThanOrEqual(2 * Math.abs(toY - y));
            [x, y] = [toX, toY];
        }
    });

    it('draws nothing for nothing', () => {
        expect(rowsPath([word(0, 0, 40)])).toBe('');
    });
});
