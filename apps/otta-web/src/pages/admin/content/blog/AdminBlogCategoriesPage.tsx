/**
 * The categories, as the tree readers browse. Drag one to change its place among its neighbours; open it to change
 * anything else.
 */
import { reasonOf, SAID_HERE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { MoveHandle } from '@/components/editor/MoveHandle';
import { moveItem, useReorder, useSlideOnReorder } from '@/components/editor/useReorder';
import { blogCategoryHooks } from '@/hooks/blogHooks';
import { generateSlug } from '@ottabase/ottablog';
import { createModelHooks } from '@ottabase/ottaorm/client';
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import {
    Alert,
    AlertDescription,
    Button,
    cn,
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
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
    Textarea,
    SearchField,
} from '@ottabase/ui';
import { FolderTree, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BlogHeader } from './BlogAdminNav';
import { SHARED_VOCABULARY_NOTE, useCanEditBlogVocabulary } from './blogVocabulary';
import { buildTree, pruneTree, withDescendants, type Branch } from './categoryTree';
import { useEveryRow } from './useEveryRow';
import { LoadingRows, SlugField } from './vocabulary';

interface BlogCategory {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    parentId: string | null;
    sortOrder: number | null;
    type: string | null;
}

/** What the sheet is open on: a category, or a new one under a parent (null for the top). */
type Editing = { category: BlogCategory } | { parentId: string | null };

const categoryLinkHooks = createModelHooks<{ id: string; categoryId: string }>({ entityName: 'post_category_links' });

export function AdminBlogCategoriesPage() {
    const canEdit = useCanEditBlogVocabulary();
    const { rows: categories, isLoading, error, refetch } = useEveryRow<BlogCategory>(blogCategoryHooks as never);
    const links = useEveryRow(categoryLinkHooks);
    const [term, setTerm] = useState('');
    const [editing, setEditing] = useState<Editing | null>(null);
    const [deleting, setDeleting] = useState<BlogCategory | null>(null);
    // Said in the sheet, where Delete was pressed; it goes when the sheet does
    const [notDeleted, setNotDeleted] = useState<string | null>(null);
    useEffect(() => {
        if (!editing) setNotDeleted(null);
    }, [editing]);
    const [problem, setProblem] = useState<string | null>(null);
    const updateCategory = blogCategoryHooks.useUpdate(SAID_HERE);
    const deleteCategory = blogCategoryHooks.useDelete(SAID_HERE);

    const uses = useMemo(() => {
        const counts = new Map<string, number>();
        for (const link of links.rows) counts.set(link.categoryId, (counts.get(link.categoryId) ?? 0) + 1);
        return counts;
    }, [links.rows]);

    const words = term.trim().toLowerCase();
    const tree = useMemo(() => buildTree(categories), [categories]);
    const shown = useMemo(
        () => (words ? pruneTree(tree, (node) => `${node.name} ${node.slug}`.toLowerCase().includes(words)) : tree),
        [tree, words],
    );

    /** Numbers the siblings in their new order and writes only the ones whose number changed. */
    const reorder = async (siblings: BlogCategory[]) => {
        setProblem(null);
        try {
            for (const [index, category] of siblings.entries()) {
                if (category.sortOrder === index) continue;
                await updateCategory.mutateAsync({ id: category.id, data: { sortOrder: index } as never });
            }
        } catch (cause) {
            setProblem(`The new order was not saved. ${reasonOf(cause)}`);
        }
        await refetch();
    };

    const confirmDelete = async () => {
        if (!deleting) return;
        setNotDeleted(null);
        try {
            await deleteCategory.mutateAsync(deleting.id);
            setEditing(null);
        } catch (cause) {
            setNotDeleted(`It was not deleted. ${reasonOf(cause)}`);
        } finally {
            setDeleting(null);
        }
    };

    const children = deleting ? categories.filter((category) => category.parentId === deleting.id).length : 0;
    const used = deleting ? (uses.get(deleting.id) ?? 0) : 0;

    return (
        <div className="flex flex-col gap-8">
            <BlogHeader
                title="Categories"
                description={
                    canEdit
                        ? 'The shelves of the blog. Few and steady, unlike tags; one can hold others.'
                        : SHARED_VOCABULARY_NOTE
                }
                actions={
                    canEdit &&
                    categories.length > 0 && (
                        <Button onClick={() => setEditing({ parentId: null })}>
                            <Plus className="draw-line" />
                            New category
                        </Button>
                    )
                }
            />

            <div className="flex flex-col gap-4">
                {categories.length > 7 && (
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                        <SearchField label="Find a category" value={term} onChange={setTerm} />
                        <p role="status" className="text-sm tabular-nums text-muted-foreground">
                            {words
                                ? `${categories.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(words)).length} of ${categories.length}`
                                : `${categories.length} categories`}
                        </p>
                    </div>
                )}
                {problem && (
                    <Alert variant="destructive">
                        <AlertDescription>{problem}</AlertDescription>
                    </Alert>
                )}
                {error ? (
                    <ApiErrorDisplay what="The categories" error={error} onRetry={() => void refetch()} />
                ) : isLoading ? (
                    <LoadingRows what="categories" />
                ) : shown.length === 0 ? (
                    <Empty>
                        <EmptyIcon>
                            <FolderTree />
                        </EmptyIcon>
                        <EmptyTitle>
                            {categories.length === 0 ? 'No categories yet' : 'No category by that name'}
                        </EmptyTitle>
                        <EmptyDescription>
                            {categories.length === 0
                                ? 'Start with the two or three things you write about most.'
                                : 'Try another word.'}
                        </EmptyDescription>
                        {canEdit && categories.length === 0 && (
                            <EmptyContent>
                                <Button onClick={() => setEditing({ parentId: null })}>
                                    <Plus className="draw-line" />
                                    New category
                                </Button>
                            </EmptyContent>
                        )}
                    </Empty>
                ) : (
                    <div className={cn(categories.length > 7 && 'border-t')}>
                        <Siblings
                            nodes={shown}
                            depth={0}
                            uses={links.loaded ? uses : null}
                            canEdit={canEdit}
                            sortable={canEdit && !words}
                            onReorder={reorder}
                            onOpen={(category) => setEditing({ category })}
                            onAddUnder={(parentId) => setEditing({ parentId })}
                        />
                    </div>
                )}
            </div>

            <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
                <SheetContent>
                    {editing && (
                        <CategoryForm
                            key={'category' in editing ? editing.category.id : `new-${editing.parentId}`}
                            editing={editing}
                            categories={categories}
                            onDone={() => setEditing(null)}
                            onDelete={() => 'category' in editing && setDeleting(editing.category)}
                            notDeleted={notDeleted}
                        />
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={`Delete “${deleting?.name}”?`}
                description={[
                    used > 0 ? `${used} ${used === 1 ? 'post leaves' : 'posts leave'} it and stay on the blog.` : '',
                    children > 0
                        ? `${children === 1 ? 'The category inside it moves' : `The ${children} categories inside it move`} to the top.`
                        : '',
                    'This cannot be undone.',
                ]
                    .filter(Boolean)
                    .join(' ')}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={confirmDelete}
            />
        </div>
    );
}

interface SiblingsProps {
    nodes: Branch<BlogCategory>[];
    depth: number;
    uses: Map<string, number> | null;
    canEdit: boolean;
    sortable: boolean;
    onReorder: (siblings: BlogCategory[]) => Promise<void>;
    onOpen: (category: BlogCategory) => void;
    onAddUnder: (parentId: string) => void;
}

/** One level of the tree. Each level sorts by itself: a category changes parent in its form, not by a slip of the hand. */
function Siblings({ nodes, depth, uses, canEdit, sortable, onReorder, onOpen, onAddUnder }: SiblingsProps) {
    const listRef = useRef<HTMLUListElement>(null);
    // The order in hand while dragging, and until the server has it
    const [held, setHeld] = useState<string[] | null>(null);
    const list = held ? held.flatMap((id) => nodes.find((node) => node.id === id) ?? []) : nodes;
    useSlideOnReorder(listRef, list.map((node) => node.id).join());

    const move = (from: string, to: string) => {
        const ids = list.map((node) => node.id);
        setHeld(moveItem(ids, ids.indexOf(from), ids.indexOf(to)));
    };
    const settle = async (ids: string[]) => {
        await onReorder(ids.flatMap((id) => nodes.find((node) => node.id === id) ?? []));
        setHeld(null);
    };
    const { dragging, itemProps } = useReorder(move, () => held && void settle(held));

    const step = (id: string, by: -1 | 1) => {
        const ids = list.map((node) => node.id);
        const next = moveItem(ids, ids.indexOf(id), ids.indexOf(id) + by);
        if (next === ids) return;
        setHeld(next);
        void settle(next);
    };

    return (
        <ul ref={listRef} className="relative">
            {list.map((node, index) => (
                <li
                    key={node.id}
                    {...(sortable && list.length > 1 ? itemProps(node.id) : undefined)}
                    className={cn('bg-card', dragging === node.id && 'opacity-50')}
                >
                    <div
                        className="group/row relative flex min-h-14 items-center gap-2 border-b py-1.5 transition-colors duration-fast ease-theme hover:bg-muted/60"
                        style={{ paddingLeft: `${depth * 1.75}rem` }}
                    >
                        {/* The line that says "inside the one above" */}
                        {depth > 0 && (
                            <span
                                aria-hidden="true"
                                className="absolute top-0 h-1/2 w-3 rounded-bl-md border-b-[1.5px] border-l-[1.5px] border-input"
                                style={{ left: `${(depth - 1) * 1.75 + 0.75}rem` }}
                            />
                        )}
                        {sortable && (
                            <MoveHandle
                                label={node.name}
                                first={index === 0}
                                last={index === list.length - 1}
                                onStep={(by) => step(node.id, by)}
                            />
                        )}
                        <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => onOpen(node)}
                            className="flex min-w-0 flex-1 flex-col items-start py-1 text-left disabled:cursor-default"
                        >
                            <span className={cn('max-w-full truncate font-medium', canEdit && 'link-line')}>
                                {node.name}
                            </span>
                            {node.description && (
                                <span className="max-w-full truncate text-[0.8125rem] text-muted-foreground">
                                    {node.description}
                                </span>
                            )}
                        </button>
                        <span className="hidden max-w-48 truncate font-mono text-xs text-muted-foreground md:block">
                            {node.slug}
                        </span>
                        <span
                            className="w-16 shrink-0 text-right text-sm tabular-nums text-muted-foreground"
                            title="Posts in it"
                        >
                            {uses
                                ? `${uses.get(node.id) ?? 0} ${(uses.get(node.id) ?? 0) === 1 ? 'post' : 'posts'}`
                                : ''}
                        </span>
                        {canEdit && (
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`New category inside ${node.name}`}
                                className="text-faint-foreground group-hover/row:text-muted-foreground"
                                onClick={() => onAddUnder(node.id)}
                            >
                                <Plus className="draw-line" />
                            </Button>
                        )}
                    </div>
                    {node.children.length > 0 && (
                        <Siblings
                            nodes={node.children}
                            depth={depth + 1}
                            uses={uses}
                            canEdit={canEdit}
                            sortable={sortable}
                            onReorder={onReorder}
                            onOpen={onOpen}
                            onAddUnder={onAddUnder}
                        />
                    )}
                </li>
            ))}
        </ul>
    );
}

function CategoryForm({
    editing,
    categories,
    onDone,
    onDelete,
    notDeleted,
}: {
    editing: Editing;
    categories: BlogCategory[];
    onDone: () => void;
    onDelete: () => void;
    /** Why the last delete did not go through. */
    notDeleted: string | null;
}) {
    const category = 'category' in editing ? editing.category : null;
    const [name, setName] = useState(category?.name ?? '');
    const [slug, setSlug] = useState(category?.slug ?? '');
    const [description, setDescription] = useState(category?.description ?? '');
    const [parentId, setParentId] = useState<string | null>(
        'category' in editing ? editing.category.parentId : editing.parentId,
    );
    const [type, setType] = useState(category?.type ?? 'post');
    const [problem, setProblem] = useState<string | null>(null);
    const createCategory = blogCategoryHooks.useCreate(SAID_HERE);
    const updateCategory = blogCategoryHooks.useUpdate(SAID_HERE);
    const saving = createCategory.isPending || updateCategory.isPending;
    const nextSlug = slug.trim() || generateSlug(name.trim());

    const pathOf = (item: BlogCategory): string => {
        const names = [item.name];
        const seen = new Set([item.id]);
        for (let at = item.parentId; at && !seen.has(at); ) {
            const parent = categories.find((other) => other.id === at);
            if (!parent) break;
            seen.add(parent.id);
            names.unshift(parent.name);
            at = parent.parentId;
        }
        return names.join(' / ');
    };
    const barred = category ? withDescendants(categories, category.id) : new Set<string>();
    const parents: OttaSelectItem[] = categories
        .filter((item) => !barred.has(item.id))
        .map((item) => ({ id: item.id, name: pathOf(item) }));

    const save = async () => {
        if (!name.trim()) return;
        setProblem(null);
        // Null, not undefined: what was taken away has to be sent to be forgotten
        const data = {
            name: name.trim(),
            slug: nextSlug,
            description: description.trim() || null,
            parentId,
            type: type.trim() || 'post',
            // A new one goes to the end of its shelf
            ...(category
                ? {}
                : { sortOrder: categories.filter((item) => (item.parentId ?? null) === parentId).length }),
        };
        try {
            if (category) await updateCategory.mutateAsync({ id: category.id, data: data as never });
            else await createCategory.mutateAsync(data as never);
            onDone();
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
                <SheetTitle>{category ? category.name : 'New category'}</SheetTitle>
                <SheetDescription>
                    {category
                        ? 'Changes show on the blog as soon as you save.'
                        : 'Give it a word readers would look under.'}
                </SheetDescription>
            </SheetHeader>
            <FieldGroup>
                <Field>
                    <FieldLabel htmlFor="category-name">Name</FieldLabel>
                    <Input
                        id="category-name"
                        autoFocus={!category}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Travel"
                    />
                </Field>
                <SlugField
                    id="category-slug"
                    value={slug}
                    onChange={setSlug}
                    prefix="/blog/category/"
                    suggestion={generateSlug(name.trim())}
                    changes={category !== null && nextSlug !== category.slug}
                />
                <Field>
                    <FieldLabel htmlFor="category-description">Description</FieldLabel>
                    <Textarea
                        id="category-description"
                        rows={3}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="Slow trips, mostly by train"
                    />
                </Field>
                <Field>
                    <FieldLabel>Inside</FieldLabel>
                    <OttaSelect
                        mode="single"
                        items={parents}
                        value={parents.find((item) => item.id === parentId) ?? null}
                        onChange={(value) => setParentId((value as OttaSelectItem | null)?.id ?? null)}
                        searchable
                        clearable
                        placeholder="The top"
                        emptyMessage="No category by that name"
                    />
                </Field>
                <Field>
                    <FieldLabel htmlFor="category-type">Kind</FieldLabel>
                    <Input
                        id="category-type"
                        value={type}
                        onChange={(event) => setType(event.target.value)}
                        placeholder="post"
                    />
                    <FieldDescription>Leave it on post unless your app files other things here.</FieldDescription>
                </Field>
            </FieldGroup>
            {(problem ?? notDeleted) && (
                <Alert variant="destructive">
                    <AlertDescription>{problem ?? notDeleted}</AlertDescription>
                </Alert>
            )}
            <SheetFooter>
                {category && (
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
                <Button type="button" variant="ghost" onClick={onDone}>
                    Cancel
                </Button>
                <Button type="submit" disabled={!name.trim()} loading={saving}>
                    {category ? 'Save changes' : 'Create category'}
                </Button>
            </SheetFooter>
        </form>
    );
}
