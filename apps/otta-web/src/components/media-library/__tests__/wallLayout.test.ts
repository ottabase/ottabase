import { describe, expect, it } from 'vitest';
import { countKinds, neighbour, tileRatio } from '../wallLayout';

// Two rows: three tiles of different widths over two
const boxes = [
    { left: 0, top: 0, width: 100 },
    { left: 100, top: 0, width: 300 },
    { left: 400, top: 0, width: 100 },
    { left: 0, top: 200, width: 250 },
    { left: 250, top: 200, width: 250 },
];

describe('neighbour', () => {
    it('follows the order sideways and stops at the ends', () => {
        expect(neighbour(boxes, 2, 'ArrowRight')).toBe(3);
        expect(neighbour(boxes, 0, 'ArrowLeft')).toBe(0);
        expect(neighbour(boxes, 4, 'ArrowRight')).toBe(4);
    });
    it('goes to the nearest tile in the row above or below', () => {
        expect(neighbour(boxes, 0, 'ArrowDown')).toBe(3);
        expect(neighbour(boxes, 2, 'ArrowDown')).toBe(4);
        expect(neighbour(boxes, 4, 'ArrowUp')).toBe(2);
    });
    it('stays put where there is no row, and ignores other keys', () => {
        expect(neighbour(boxes, 1, 'ArrowUp')).toBe(1);
        expect(neighbour(boxes, 3, 'ArrowDown')).toBe(3);
        expect(neighbour(boxes, 3, 'a')).toBe(3);
    });
});

describe('tileRatio', () => {
    it('keeps a picture its shape, within reason', () => {
        expect(tileRatio({ width: 1600, height: 1000, mediaKind: 'image' })).toBe(1.6);
        expect(tileRatio({ width: 4000, height: 500, mediaKind: 'image' })).toBe(2.4);
        expect(tileRatio({ width: 500, height: 4000, mediaKind: 'image' })).toBe(0.6);
        expect(tileRatio({ width: null, height: null, mediaKind: 'document' })).toBe(1);
    });
});

describe('countKinds', () => {
    it('reads as a sentence', () => {
        expect(countKinds(['image', 'image', 'video'])).toBe('2 images and 1 video');
        expect(countKinds(['audio'])).toBe('1 audio file');
        expect(countKinds([])).toBe('');
    });
});
