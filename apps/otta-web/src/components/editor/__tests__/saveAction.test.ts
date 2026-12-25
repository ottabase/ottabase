import { describe, expect, it } from 'vitest';
import { saveAction } from '../SaveActions';
import { moveItem } from '../useReorder';

const label = (status: string, storedStatus?: string, schedules = false) =>
    saveAction({ status, storedStatus, schedules } as Parameters<typeof saveAction>[0]).label;

describe('saveAction says what a save will do', () => {
    it('keeps a draft a draft', () => {
        expect(label('draft')).toBe('Save draft');
        expect(label('draft', 'draft')).toBe('Save draft');
    });
    it('names a schedule before it is made, and an edit to one after', () => {
        expect(label('draft', undefined, true)).toBe('Schedule');
        expect(label('scheduled', 'scheduled', true)).toBe('Save changes');
    });
    it('does not call taking a live post down "Save draft"', () => {
        expect(label('draft', 'published')).toBe('Unpublish');
        expect(label('archived', 'published')).toBe('Archive');
        expect(label('published', 'published')).toBe('Save changes');
    });
});

describe('moveItem', () => {
    it('moves one item and leaves the rest in order', () => {
        expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
        expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    });
    it('returns the same list when there is nowhere to go', () => {
        const list = ['a', 'b'];
        expect(moveItem(list, 0, 0)).toBe(list);
        expect(moveItem(list, 1, 2)).toBe(list);
        expect(moveItem(list, -1, 0)).toBe(list);
    });
});
