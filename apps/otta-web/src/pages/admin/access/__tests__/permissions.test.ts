import { describe, expect, it } from 'vitest';
import { cellState, grantFor, isPermission, permissionCatalog, permissionWords } from '../permissions';

describe('permission words', () => {
    it('says a permission the way a person would', () => {
        expect(permissionWords('*:*')).toBe('Do anything');
        expect(permissionWords('*:read')).toBe('Read anything');
        expect(permissionWords('posts:update')).toBe('Change posts');
        expect(permissionWords('media:*')).toBe('Do anything with media');
        expect(permissionWords('org:admin')).toBe('Administer the organization');
        expect(permissionWords('ai:manage')).toBe('Manage AI');
    });

    it('shows a malformed value as it is', () => {
        expect(permissionWords('everything')).toBe('everything');
    });
});

describe('grants', () => {
    const editor = ['*:read', 'posts:publish'];

    it('tells a permission held by name from one a wildcard covers', () => {
        expect(cellState(editor, 'posts:publish')).toBe('held');
        expect(cellState(editor, 'posts:read')).toBe('covered');
        expect(cellState(editor, 'posts:delete')).toBe('none');
        expect(grantFor(editor, 'comments:read')).toBe('*:read');
        expect(grantFor(editor, 'comments:delete')).toBeUndefined();
    });

    it('lists what any role holds once, wildcards first', () => {
        expect(
            permissionCatalog([
                { permissions: ['posts:publish', '*:read'] },
                { permissions: ['*:read', 'media:*'] },
                {},
            ]),
        ).toEqual(['*:read', 'media:*', 'posts:publish']);
    });

    it('accepts only two filled-in segments', () => {
        expect(isPermission('posts:read')).toBe(true);
        expect(isPermission('*:*')).toBe(true);
        expect(isPermission('posts')).toBe(false);
        expect(isPermission('posts:')).toBe(false);
        expect(isPermission('a:b:c')).toBe(false);
    });
});
