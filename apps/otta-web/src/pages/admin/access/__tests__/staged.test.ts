import { describe, expect, it } from 'vitest';
import { countStaged, toggle, withStaged } from '../rbac/staged';

const stored = ['*:read', 'posts:publish'];

describe('staged permission changes', () => {
    it('keeps only the difference from what is stored: a cell flipped twice is no change', () => {
        const once = toggle({}, 'r1', 'posts:delete', stored);
        expect(once).toEqual({ r1: { give: ['posts:delete'], take: [] } });
        expect(toggle(once, 'r1', 'posts:delete', stored)).toEqual({});

        const taken = toggle({}, 'r1', 'posts:publish', stored);
        expect(taken).toEqual({ r1: { give: [], take: ['posts:publish'] } });
        expect(toggle(taken, 'r1', 'posts:publish', stored)).toEqual({});
    });

    it('stages roles apart from each other and counts every change', () => {
        let staged = toggle({}, 'r1', 'posts:delete', stored);
        staged = toggle(staged, 'r1', '*:read', stored);
        staged = toggle(staged, 'r2', 'media:*', []);
        expect(countStaged(staged)).toBe(3);
        expect(withStaged(stored, staged.r1)).toEqual(['posts:publish', 'posts:delete']);
        expect(withStaged([], staged.r2)).toEqual(['media:*']);
        expect(withStaged(stored, staged.r3)).toBe(stored);
    });
});
