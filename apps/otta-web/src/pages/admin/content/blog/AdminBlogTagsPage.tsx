/**
 * Every tag, set like the index at the back of a book: by letter, with how often each is used. One field finds a tag
 * and, when there is none by that name, makes it: a word and Enter. A tag opens in the same sheet as a category.
 */
import { reasonOf, SAID_HERE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { blogTagHooks } from '@/hooks/blogHooks';
import { generateSlug } from '@ottabase/ottablog';
import { createModelHooks } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    Button,
    cn,
    ColorInput,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    Input,
    SearchField,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    ToggleGroup,
    ToggleGroupItem,
} from '@ottabase/ui';
import { CornerDownLeft, Plus, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BlogHeader } from './BlogAdminNav';
import { SHARED_VOCABULARY_NOTE, useCanEditBlogVocabulary } from './blogVocabulary';
import { groupByLetter } from './groupByLetter';
import { useEveryRow } from './useEveryRow';
import { LoadingRows, SlugField } from './vocabulary';

interface BlogTag {
    id: string;
    name: string;
    slug: string;
    color?: string | null;
    type?: string | null;
}

const tagLinkHooks = createModelHooks<{ id: string; tagId: string }>({ entityName: 'post_tag_links' });

export function AdminBlogTagsPage() {
    const canEdit = useCanEditBlogVocabulary();
    const { rows: tags, isLoading, error, refetch } = useEveryRow<BlogTag>(blogTagHooks as never);
    const links = useEveryRow(tagLinkHooks);
    const [term, setTerm] = useState('');
    const [order, setOrder] = useState<'name' | 'use'>('name');
    const [editing, setEditing] = useState<BlogTag | 'new' | null>(null);
    const [addError, setAddError] = useState<string | null>(null);
    const [added, setAdded] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<BlogTag | null>(null);
    // Said in the sheet, where Delete was pressed; it goes when the sheet does
    const [notDeleted, setNotDeleted] = useState<string | null>(null);
    useEffect(() => {
        if (!editing) setNotDeleted(null);
    }, [editing]);
    const createTag = blogTagHooks.useCreate(SAID_HERE);
    const deleteTag = blogTagHooks.useDelete(SAID_HERE);

    const uses = useMemo(() => {
        const counts = new Map<string, number>();
        for (const link of links.rows) counts.set(link.tagId, (counts.get(link.tagId) ?? 0) + 1);
        return counts;
    }, [links.rows]);

    const words = term.trim().toLowerCase();
    const found = useMemo(
        () => (words ? tags.filter((tag) => `${tag.name} ${tag.slug}`.toLowerCase().includes(words)) : tags),
        [tags, words],
    );
    const exists = tags.some((tag) => tag.name.toLowerCase() === words);
    const canAdd = canEdit && words !== '' && !exists;
    const most = Math.max(1, ...found.map((tag) => uses.get(tag.id) ?? 0));

    const add = async () => {
        const name = term.trim();
        if (!canAdd || createTag.isPending) return;
        setAddError(null);
        try {
            const tag = (await createTag.mutateAsync({ name, slug: generateSlug(name), type: 'post' } as never)) as {
                id?: string;
            };
            setAdded(tag?.id ?? null);
            setTerm('');
        } catch (cause) {
            setAddError(reasonOf(cause));
        }
    };

    const confirmDelete = async () => {
        if (!deleting) return;
        setNotDeleted(null);
        try {
            await deleteTag.mutateAsync(deleting.id);
            setEditing(null);
        } catch (cause) {
            setNotDeleted(`It was not deleted. ${reasonOf(cause)}`);
        } finally {
            setDeleting(null);
        }
    };

    const row = (tag: BlogTag) => (
        <TagRow
            key={tag.id}
            tag={tag}
            uses={links.loaded ? (uses.get(tag.id) ?? 0) : null}
            share={order === 'use' ? (uses.get(tag.id) ?? 0) / most : null}
            fresh={added === tag.id}
            canEdit={canEdit}
            onOpen={() => setEditing(tag)}
        />
    );

    return (
        <div className="flex flex-col gap-8">
            <BlogHeader
                title="Tags"
                description={
                    canEdit
                        ? 'What a post touches on. Readers follow them from one post to the next.'
                        : SHARED_VOCABULARY_NOTE
                }
                actions={
                    canEdit &&
                    tags.length > 0 && (
                        <Button onClick={() => setEditing('new')}>
                            <Plus className="draw-line" />
                            New tag
                        </Button>
                    )
                }
            />

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <form
                        className="contents"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void add();
                        }}
                    >
                        <SearchField
                            label={canEdit ? 'Find or create a tag' : 'Find a tag'}
                            value={term}
                            onChange={(next) => {
                                setTerm(next);
                                setAddError(null);
                            }}
                        />
                        {canAdd && found.length > 0 && (
                            <Button
                                type="submit"
                                variant="outline"
                                loading={createTag.isPending}
                                className="min-w-0 max-w-72"
                            >
                                <CornerDownLeft className="draw-line" />
                                <span className="truncate">Create “{term.trim()}”</span>
                            </Button>
                        )}
                    </form>
                    <ToggleGroup
                        type="single"
                        aria-label="Order"
                        value={order}
                        onValueChange={(next) => next && setOrder(next as typeof order)}
                    >
                        <ToggleGroupItem value="name">A to Z</ToggleGroupItem>
                        <ToggleGroupItem value="use">Most used</ToggleGroupItem>
                    </ToggleGroup>
                    {tags.length > 0 && (
                        <p role="status" className="ml-auto text-sm tabular-nums text-muted-foreground">
                            {words
                                ? `${found.length} of ${tags.length}`
                                : `${tags.length} ${tags.length === 1 ? 'tag' : 'tags'}`}
                        </p>
                    )}
                </div>
                {addError && (
                    <p role="alert" className="text-sm text-destructive-text">
                        {addError}
                    </p>
                )}
            </div>

            {error ? (
                <ApiErrorDisplay what="The tags" error={error} onRetry={() => void refetch()} />
            ) : isLoading ? (
                <LoadingRows what="tags" />
            ) : found.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <TagIcon />
                    </EmptyIcon>
                    <EmptyTitle>{tags.length === 0 ? 'No tags yet' : 'No tag by that name'}</EmptyTitle>
                    <EmptyDescription>
                        {canAdd
                            ? 'Press Enter to create it. It is ready for the next post.'
                            : canEdit
                              ? 'A tag is a word or two that several posts share.'
                              : 'Try another word.'}
                    </EmptyDescription>
                    {canAdd ? (
                        <EmptyContent>
                            <Button onClick={() => void add()} loading={createTag.isPending} className="max-w-full">
                                <CornerDownLeft className="draw-line" />
                                <span className="truncate">Create “{term.trim()}”</span>
                            </Button>
                        </EmptyContent>
                    ) : (
                        canEdit &&
                        tags.length === 0 && (
                            <EmptyContent>
                                <Button onClick={() => setEditing('new')}>
                                    <Plus className="draw-line" />
                                    New tag
                                </Button>
                            </EmptyContent>
                        )
                    )}
                </Empty>
            ) : order === 'use' ? (
                <ul className="flex max-w-2xl flex-col">
                    {[...found]
                        .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name))
                        .map(row)}
                </ul>
            ) : (
                <div className="gap-x-12 sm:columns-2 lg:columns-3">
                    {groupByLetter(found, (tag) => tag.name).map(({ letter, items }) => (
                        <section key={letter} aria-label={letter} className="mb-7 break-inside-avoid">
                            <h2 className="border-b pb-1.5 font-heading text-lg font-semibold tracking-[-0.03em]">
                                {letter}
                            </h2>
                            <ul>{items.map(row)}</ul>
                        </section>
                    ))}
                </div>
            )}

            <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
                <SheetContent>
                    {editing && (
                        <TagForm
                            key={editing === 'new' ? 'new' : editing.id}
                            tag={editing === 'new' ? null : editing}
                            onDone={(id) => {
                                if (editing === 'new') setAdded(id ?? null);
                                setEditing(null);
                            }}
                            onDelete={() => editing !== 'new' && setDeleting(editing)}
                            notDeleted={notDeleted}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete “${deleting?.name}”?`}
                description={
                    deleting && uses.get(deleting.id)
                        ? `${uses.get(deleting.id)} ${uses.get(deleting.id) === 1 ? 'post loses' : 'posts lose'} this tag. The posts stay. This cannot be undone.`
                        : 'No post uses it. This cannot be undone.'
                }
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={confirmDelete}
            />
        </div>
    );
}

interface TagRowProps {
    tag: BlogTag;
    /** How many posts carry it. Null while that is being counted. */
    uses: number | null;
    /** Against the most used one, 0 to 1, when the list is in that order. */
    share: number | null;
    fresh: boolean;
    canEdit: boolean;
    onOpen: () => void;
}

function TagRow({ tag, uses, share, fresh, canEdit, onOpen }: TagRowProps) {
    const inside = (
        <>
            {tag.color && (
                <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.12)]"
                    style={{ backgroundColor: tag.color }}
                />
            )}
            <span
                className={cn(
                    'truncate',
                    share !== null && 'w-36 shrink-0',
                    canEdit && share === null && 'link-line',
                    fresh && 'text-accent-foreground',
                )}
            >
                {tag.name}
            </span>
            {share !== null && (
                <span aria-hidden="true" className="ml-2 h-0.5 flex-1">
                    <span className="block h-full rounded-full bg-input" style={{ width: `${share * 100}%` }} />
                </span>
            )}
            {uses !== null && (
                <span
                    title={uses === 1 ? '1 post' : `${uses} posts`}
                    className="ml-auto min-w-6 shrink-0 text-right text-[0.8125rem] tabular-nums text-muted-foreground"
                >
                    {uses === 0 ? '' : uses}
                </span>
            )}
        </>
    );
    const line = 'flex min-h-9 w-full items-center gap-2 py-1 text-left text-[0.9375rem]';
    if (!canEdit) return <li className={line}>{inside}</li>;
    return (
        <li>
            <button
                type="button"
                onClick={onOpen}
                className={cn(line, 'transition-colors duration-fast ease-theme hover:text-accent-foreground')}
            >
                {inside}
            </button>
        </li>
    );
}

function TagForm({
    tag,
    onDone,
    onDelete,
    notDeleted,
}: {
    /** Null for a new one. */
    tag: BlogTag | null;
    /** With the id of the tag that was made, when one was. */
    onDone: (id?: string) => void;
    onDelete: () => void;
    /** Why the last delete did not go through. */
    notDeleted: string | null;
}) {
    const [name, setName] = useState(tag?.name ?? '');
    const [slug, setSlug] = useState(tag?.slug ?? '');
    const [color, setColor] = useState<string | null>(tag?.color ?? null);
    const [type, setType] = useState(tag?.type ?? 'post');
    const [problem, setProblem] = useState<string | null>(null);
    const createTag = blogTagHooks.useCreate(SAID_HERE);
    const updateTag = blogTagHooks.useUpdate(SAID_HERE);
    const nextSlug = slug.trim() || generateSlug(name.trim());

    const save = async () => {
        if (!name.trim()) return;
        setProblem(null);
        // Null, not undefined: a colour that was taken away has to be sent to be forgotten
        const data = { name: name.trim(), slug: nextSlug, color, type: type.trim() || 'post' } as never;
        try {
            if (tag) {
                await updateTag.mutateAsync({ id: tag.id, data });
                onDone();
            } else {
                onDone(((await createTag.mutateAsync(data)) as { id?: string } | null)?.id);
            }
        } catch (cause) {
            setProblem(reasonOf(cause));
        }
    };

    return (
        <form
            className="flex min-h-full flex-col gap-6"
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <SheetHeader>
                <SheetTitle>{tag ? tag.name : 'New tag'}</SheetTitle>
                <SheetDescription>
                    {tag ? 'Changes show on the blog as soon as you save.' : 'A word or two that several posts share.'}
                </SheetDescription>
            </SheetHeader>
            <FieldGroup>
                <Field>
                    <FieldLabel htmlFor="tag-name">Name</FieldLabel>
                    <Input
                        id="tag-name"
                        autoFocus={!tag}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Sourdough"
                    />
                </Field>
                <SlugField
                    id="tag-slug"
                    value={slug}
                    onChange={setSlug}
                    prefix="/blog/tag/"
                    suggestion={generateSlug(name.trim())}
                    changes={tag !== null && nextSlug !== tag.slug}
                />
                <Field>
                    <FieldLabel htmlFor="tag-color">Colour</FieldLabel>
                    <ColorInput id="tag-color" value={color} onChange={setColor} clearable placeholder="None" />
                </Field>
                <Field>
                    <FieldLabel htmlFor="tag-type">Kind</FieldLabel>
                    <Input
                        id="tag-type"
                        value={type}
                        onChange={(event) => setType(event.target.value)}
                        placeholder="post"
                    />
                    <FieldDescription>Leave it on post unless your app tags other things.</FieldDescription>
                </Field>
            </FieldGroup>
            {(problem ?? notDeleted) && (
                <Alert variant="destructive">
                    <AlertDescription>{problem ?? notDeleted}</AlertDescription>
                </Alert>
            )}
            <SheetFooter>
                {tag && (
                    <Button
                        type="button"
                        variant="ghost"
                        className="mr-auto text-destructive-text hover:text-destructive-text"
                        onClick={onDelete}
                    >
                        <Trash2 className="draw-line" />
                        Delete
                    </Button>
                )}
                <Button type="button" variant="ghost" onClick={() => onDone()}>
                    Cancel
                </Button>
                <Button type="submit" disabled={!name.trim()} loading={createTag.isPending || updateTag.isPending}>
                    {tag ? 'Save changes' : 'Create tag'}
                </Button>
            </SheetFooter>
        </form>
    );
}
