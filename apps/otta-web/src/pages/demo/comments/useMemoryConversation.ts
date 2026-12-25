/**
 * A conversation that lives in this tab: the same `ConversationSource` the database feeds, over a list in memory. The
 * same rules too, so switching who you are shows what each of them really sees: a guest's comment waits, a reader never
 * sees one that is held back, a moderator decides.
 */
import {
    canModerateIn,
    toggledReaction,
    type ConversationSource,
    type ConversationViewer,
} from '@/components/comments';
import type { CommentType, CommentUser } from '@/hooks/commentHooks';
import { useCallback, useMemo, useState } from 'react';

export type Role = 'reader' | 'guest' | 'moderator';

const MINUTE = 60_000;
const ORG = 'demo-org';

const PEOPLE = {
    linnaeus: 'Carl Linnaeus',
    darwin: 'Charles Darwin',
    florence: 'Florence Nightingale',
    socrates: 'Socrates',
} as const;
type Person = keyof typeof PEOPLE;

const person = (id: Person): CommentUser => ({
    id,
    name: PEOPLE[id],
    image: null,
    createdAt: Date.now() - 120 * 24 * 60 * MINUTE,
});

/** Who each role is. A reader and a moderator are signed in; a guest is not. */
const VIEWERS: Record<Role, { id: Person | null; permissions: string[] }> = {
    reader: { id: 'linnaeus', permissions: [] },
    guest: { id: null, permissions: [] },
    moderator: { id: 'florence', permissions: ['comments:moderate'] },
};

function said(
    id: string,
    who: Person | null,
    minutesAgo: number,
    body: string,
    more: Partial<CommentType> = {},
): CommentType {
    const at = Date.now() - minutesAgo * MINUTE;
    return {
        id,
        body,
        targetType: 'demo',
        targetId: 'comments-demo-page',
        parentId: null,
        userId: who,
        authorName: null,
        status: 'active',
        depth: 0,
        appId: null,
        organizationId: ORG,
        createdAt: at,
        updatedAt: at,
        reactions: {},
        _user: who ? person(who) : null,
        ...more,
    } as CommentType;
}

const firstWords = (): CommentType[] => [
    said('m1', 'darwin', 190, 'Gerald. It looks like a Gerald.', {
        reactions: { '😂': ['florence', 'socrates'] },
    }),
    said('m2', 'linnaeus', 176, 'We cannot call a fern Gerald. It needs two names, and both of them in Latin.', {
        parentId: 'm1',
        depth: 1,
        reactions: { '😢': ['darwin'] },
    }),
    said('m3', 'darwin', 171, 'Gerald is a survivor.', {
        parentId: 'm2',
        depth: 2,
        reactions: { '❤️': ['socrates'] },
    }),
    said(
        'm4',
        'socrates',
        140,
        'I watered it on Friday. So did Florence. So did the cleaner. Can we agree on one person?',
    ),
    said('m5', 'florence', 133, 'Me, Mondays. I do the rounds anyway.', {
        parentId: 'm4',
        depth: 1,
        reactions: { '👍': ['socrates', 'linnaeus', 'darwin'] },
    }),
    said('m6', 'socrates', 131, 'Then I will ask it questions on Thursdays.', { parentId: 'm4', depth: 1 }),
    said('m7', 'linnaeus', 128, 'About what?', { parentId: 'm4', depth: 1 }),
    said('m8', 'socrates', 126, 'Mostly the roadmap.', {
        parentId: 'm4',
        depth: 1,
        reactions: { '😂': ['linnaeus', 'darwin', 'florence'] },
    }),
    said('m9', null, 24, 'Long-time reader. Mine never got a name. It is alive, though.', {
        authorName: 'Mary Shelley',
        status: 'pending',
    }),
];

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let made = 0;

export function useMemoryConversation(role: Role): { source: ConversationSource; viewer: ConversationViewer } {
    const [all, setAll] = useState(firstWords);
    // The guest comments written here, so a guest still finds their own while it waits
    const [mine, setMine] = useState<string[]>([]);

    const viewer = useMemo<ConversationViewer>(() => {
        const { id, permissions } = VIEWERS[role];
        const user = { permissions, organizationId: ORG };
        return {
            id,
            name: id ? PEOPLE[id] : null,
            canModerate: (comment) => canModerateIn(user, comment.organizationId),
        };
    }, [role]);

    const change = useCallback((id: string, how: (comment: CommentType) => Partial<CommentType>) => {
        setAll((list) => list.map((comment) => (comment.id === id ? { ...comment, ...how(comment) } : comment)));
    }, []);

    const source = useMemo<ConversationSource>(() => {
        const seen = (comment: CommentType) =>
            comment.status === 'active' ||
            comment.status === 'deleted' ||
            viewer.canModerate(comment) ||
            (role === 'guest' && comment.status === 'pending' && mine.includes(comment.id));
        return {
            comments: all.filter(seen),
            total: all.filter((comment) => comment.status === 'active').length,
            isLoading: false,
            post: async ({ body, parentId, guest }) => {
                await pause(350);
                const parent = all.find((comment) => comment.id === parentId);
                const created = said(`mine-${++made}`, viewer.id as Person | null, 0, body, {
                    parentId: parentId ?? null,
                    depth: parent ? (parent.depth ?? 0) + 1 : 0,
                    authorName: guest?.name ?? null,
                    status: viewer.id ? 'active' : 'pending',
                });
                setAll((list) => [...list, created]);
                if (!viewer.id) setMine((ids) => [...ids, created.id]);
                return created;
            },
            edit: async (id, body) => {
                await pause(250);
                change(id, () => ({ body, updatedAt: Date.now() }));
            },
            react: async (id, emoji) => {
                if (viewer.id) {
                    const who = viewer.id;
                    change(id, (comment) => ({ reactions: toggledReaction(comment.reactions, emoji, who) }));
                }
            },
            setStatus: async (id, status) => {
                await pause(250);
                change(id, () => (status === 'deleted' ? { status, body: '[deleted]', reactions: {} } : { status }));
            },
        };
    }, [all, change, mine, role, viewer]);

    return { source, viewer };
}
