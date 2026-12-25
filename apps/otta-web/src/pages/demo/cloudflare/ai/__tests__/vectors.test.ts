import { expect, it } from 'vitest';
import { SAMPLE_VECTORS } from '../sampleVectors';
import { likeness, outline, toyVector } from '../vectors';

it('measures how alike two vectors point', () => {
    expect(likeness([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(likeness([1, 0], [0, 1])).toBe(0);
    expect(likeness([1, 0], [-1, 0])).toBe(0);
    expect(likeness([], [1])).toBe(0);
});

it('the toy vectors follow shared letters', () => {
    const question = toyVector('fresh bread today');
    expect(likeness(question, toyVector('Fresh bread, today!'))).toBeCloseTo(1);
    expect(likeness(question, toyVector('fresh bread tomorrow'))).toBeGreaterThan(
        likeness(question, toyVector('oven repairs')),
    );
});

it('draws any length of vector within its height', () => {
    expect(outline([0.5, -1, 0.25])).toEqual([0.5, -1, 0.25]);
    const long = outline(Array.from({ length: 1536 }, (_, i) => Math.sin(i)));
    expect(long).toHaveLength(96);
    expect(Math.max(...long.map(Math.abs))).toBeCloseTo(1);
    expect(outline([])).toEqual([]);
});

it('the stored vectors find the refund for somebody who wants their money back', () => {
    const [question, ...others] = Object.keys(SAMPLE_VECTORS);
    const likes = others.map((line) => likeness(SAMPLE_VECTORS[question!]!, SAMPLE_VECTORS[line]!));
    expect(others[likes.indexOf(Math.max(...likes))]).toBe('Refunds take five working days');
    // Not one word in common, and the one that has nothing to do with it is far off
    expect(likes[0]).toBeGreaterThan(0.4);
    expect(likes.at(-1)).toBeLessThan(0.1);
});
