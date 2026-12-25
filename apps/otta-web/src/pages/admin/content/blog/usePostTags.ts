/**
 * A post's tags in an editor: the list to choose from, what is chosen, and writing the difference. The links are rows of
 * their own, so they are written after the post and counted when they fail.
 */
import { blogTagHooks } from '@/hooks/blogHooks';
import { createModelHooks } from '@ottabase/ottaorm/client';
import type { OttaSelectItem } from '@ottabase/ottaselect';
import { useEffect, useMemo, useState } from 'react';
import { useEveryRow } from './useEveryRow';

interface PostTag {
    id: string;
    name: string;
}

interface PostTagLink {
    id: string;
    postId: string;
    tagId: string;
}

const tagLinkHooks = createModelHooks<PostTagLink>({ entityName: 'post_tag_links' });

export function usePostTags(postId: string | undefined) {
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const { rows: tags } = useEveryRow<PostTag>(blogTagHooks as never);
    const {
        rows: links,
        loaded,
        refetch,
    } = useEveryRow(tagLinkHooks, { where: { postId } }, { enabled: Boolean(postId) });
    const createTag = blogTagHooks.useCreate();
    const createLink = tagLinkHooks.useCreate();
    const deleteLink = tagLinkHooks.useDelete();

    useEffect(() => {
        if (loaded) setSelectedIds(links.map((link) => link.tagId));
    }, [links, loaded]);

    const selected = useMemo<OttaSelectItem[]>(
        () =>
            selectedIds
                .map((id) => tags.find((tag) => tag.id === id))
                .filter((tag): tag is PostTag => Boolean(tag))
                .map((tag) => ({ id: tag.id, name: tag.name })),
        [tags, selectedIds],
    );

    /** Writes what changed for `id`. Every link is tried; the answer is how many did not stick. */
    const sync = async (id: string): Promise<number> => {
        const existing = links.map((link) => link.tagId);
        const results = await Promise.allSettled([
            ...selectedIds
                .filter((tagId) => !existing.includes(tagId))
                .map((tagId) => createLink.mutateAsync({ postId: id, tagId })),
            ...links.filter((link) => !selectedIds.includes(link.tagId)).map((link) => deleteLink.mutateAsync(link.id)),
        ]);
        if (postId) await refetch();
        return results.filter((result) => result.status === 'rejected').length;
    };

    return {
        tags,
        selected,
        selectedIds,
        setSelectedIds,
        dirty:
            [...selectedIds].sort().join() !==
            links
                .map((link) => link.tagId)
                .sort()
                .join(),
        create: async (input: { name: string; slug: string }) =>
            (await createTag.mutateAsync(input as never)) as { id?: string },
        sync,
    };
}

/** What to tell someone when a post was saved and some of its tags were not. */
export function tagsMissedMessage(noun: string, failures: number): string {
    return `The ${noun} was saved. ${failures} tag ${failures === 1 ? 'change' : 'changes'} could not be applied. The tags now show what is stored: adjust them and save again.`;
}
