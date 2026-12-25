import type { CommentType } from '@/hooks/commentHooks';
import { describe, expect, it } from 'vitest';
import { buildThread, canModerateIn, countReplies, mergeComments, toggledReaction, whoReacted } from '../thread';

const comment = (id: string, parentId: string | null = null, at = Number(id.replace(/\D/g, '')) || 0) =>
    ({ id, parentId, createdAt: at, status: 'active' }) as unknown as CommentType;

describe('canModerateIn', () => {
    const moderator = { permissions: ['comments:moderate'], organizationId: 'org-a' };

    it('lets a moderator decide inside their own organization only', () => {
        expect(canModerateIn(moderator, 'org-a')).toBe(true);
        expect(canModerateIn(moderator, 'org-b')).toBe(false);
        expect(canModerateIn(moderator, null)).toBe(false);
    });

    it('lets a platform admin decide anywhere, and needs the flag itself for that', () => {
        expect(canModerateIn({ platformAdmin: true }, null)).toBe(true);
        // A merged `*:*` may come from one organization: it is not the platform
        expect(canModerateIn({ permissions: ['*:*'], organizationId: 'org-a' }, 'org-b')).toBe(false);
    });

    it('is no for everyone else', () => {
        expect(canModerateIn(null, 'org-a')).toBe(false);
        expect(canModerateIn({ organizationId: 'org-a', permissions: ['*:read'] }, 'org-a')).toBe(false);
        expect(canModerateIn({ permissions: ['comments:moderate'] }, undefined)).toBe(false);
    });
});

describe('buildThread', () => {
    it('hangs replies from their parents and keeps list order', () => {
        const { roots, replies } = buildThread([
            comment('c1'),
            comment('c2'),
            comment('c3', 'c1'),
            comment('c4', 'c3'),
        ]);
        expect(roots.map((root) => (root.kind === 'comment' ? root.comment.id : root.parentId))).toEqual(['c1', 'c2']);
        expect(replies.get('c1')?.map((reply) => reply.id)).toEqual(['c3']);
        expect(countReplies(replies, 'c1')).toBe(2);
    });

    it('marks the place of a parent that is not there once, however many replies it has', () => {
        const { roots } = buildThread([comment('c2', 'gone'), comment('c3', 'gone'), comment('c4')]);
        expect(roots).toEqual([
            { kind: 'missing', parentId: 'gone' },
            { kind: 'comment', comment: comment('c4') },
        ]);
    });
});

describe('mergeComments', () => {
    it('puts held comments in their places in time, each once', () => {
        const merged = mergeComments([comment('c1'), comment('c5')], [comment('c3'), comment('c1')]);
        expect(merged.map((entry) => entry.id)).toEqual(['c1', 'c3', 'c5']);
    });
});

describe('reactions', () => {
    it('flip for one person and leave no empty entry', () => {
        const on = toggledReaction({ '👍': ['a'] }, '👍', 'me');
        expect(on).toEqual({ '👍': ['a', 'me'] });
        expect(toggledReaction(on, '👍', 'me')).toEqual({ '👍': ['a'] });
        expect(toggledReaction({ '👍': ['me'] }, '👍', 'me')).toEqual({});
    });

    it('say who, as far as the conversation knows them', () => {
        const names = new Map([
            ['a', 'Ada'],
            ['b', 'Bo'],
        ]);
        expect(whoReacted(['me', 'a', 'x', 'y'], names, 'me')).toBe('You, Ada and 2 others');
        expect(whoReacted(['a', 'b'], names, 'me')).toBe('Ada and Bo');
        expect(whoReacted(['x'], names, null)).toBe('1 person');
        expect(whoReacted(['me'], names, 'me')).toBe('You');
    });
});
