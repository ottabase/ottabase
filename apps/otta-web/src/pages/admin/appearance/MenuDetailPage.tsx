import { reasonOf, SAVE_NOTICE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotSaved } from '@/components/editor/NotSaved';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { usePageName } from '@/hooks/usePageName';
import { useBrand } from '@ottabase/brand-engine-react';
import { isPlaceholderLink, type MenuItemDto, type MenuRenderType, type MenuWithItemsDto } from '@ottabase/ottamenu';
import {
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    Field,
    FieldDescription,
    FieldLabel,
    Input,
    PageHeader,
    PageSection,
    SaveBar,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Skeleton,
    SkeletonRows,
    ToggleGroup,
    ToggleGroupItem,
    ChoiceTile,
    ChoiceTiles,
} from '@ottabase/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Ellipsis, ListTree, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { menuSlotsApi } from './brand/brandApi';
import { MenuGlyph } from './menus/MenuGlyph';
import { MenuPreview, RENDER_TYPES } from './menus/MenuPreview';
import { MenuTree } from './menus/MenuTree';
import { menuApi } from './menus/menuApi';
import { sayPlaces } from './menus/places';
import { MAX_ITEMS, addItem, flatten, planSave, problemOf, sayMenuChanges, slugOf } from './menus/tree';

type Settings = Pick<MenuWithItemsDto, 'name' | 'slug' | 'type'>;

export function AdminMenuDetailPage() {
    const { menuId } = useParams({ strict: false }) as { menuId?: string };
    return menuId ? <MenuEditor key={menuId} menuId={menuId} /> : <NewMenu />;
}

function NewMenu() {
    usePageName('New menu');
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [name, setName] = useState('');
    const [type, setType] = useState<MenuRenderType>('navbar');

    const create = useMutation({
        meta: { entity: 'menus' },
        // A name in letters the address cannot use leaves nothing to make a slug of
        mutationFn: () => menuApi.create({ name: name.trim(), slug: slugOf(name) || 'sidebar', type }),
        onSuccess: (menu) => {
            toast.success('Menu created', { ...SAVE_NOTICE, description: 'Now write what is in it.' });
            void queryClient.invalidateQueries({ queryKey: ['menus'] });
            navigate({ to: '/admin/appearance/menus/$menuId', params: { menuId: menu.id } });
        },
        onError: (error) => toast.error('The menu was not created', { ...SAVE_NOTICE, description: reasonOf(error) }),
    });

    return (
        <form
            className="flex flex-col gap-8"
            onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) create.mutate();
            }}
        >
            <PageHeader
                title="New menu"
                description="Name it, then write what is in it. You place it when it is ready."
            />
            <PageSection split title="Name" description="Only your team sees it.">
                <Field className="max-w-md">
                    <FieldLabel htmlFor="menu-name" className="sr-only">
                        Name
                    </FieldLabel>
                    <Input
                        id="menu-name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Main menu"
                        autoFocus
                    />
                </Field>
            </PageSection>
            <PageSection
                split
                title="Drawn as"
                description="Every place can draw it its own way. This is where it starts."
            >
                <TypePicker value={type} onChange={setType} />
            </PageSection>
            <div className="flex justify-end gap-2 border-t pt-6">
                <Button asChild variant="ghost">
                    <Link to="/admin/appearance/menus">Cancel</Link>
                </Button>
                <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
                    Create menu
                </Button>
            </div>
        </form>
    );
}

function TypePicker({ value, onChange }: { value: MenuRenderType; onChange: (type: MenuRenderType) => void }) {
    return (
        <ChoiceTiles
            aria-label="Drawn as"
            className="grid-cols-2 gap-x-5 sm:grid-cols-3"
            value={value}
            onValueChange={(type) => onChange(type as MenuRenderType)}
        >
            {RENDER_TYPES.map((type) => (
                <ChoiceTile
                    key={type.id}
                    value={type.id}
                    picture={
                        <span className="block bg-card p-3">
                            <MenuGlyph type={type.id} />
                        </span>
                    }
                    title={type.name}
                    description={type.for}
                />
            ))}
        </ChoiceTiles>
    );
}

function MenuEditor({ menuId }: { menuId: string }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { refresh: refreshBrand } = useBrand();
    const {
        data: menu,
        error,
        refetch,
    } = useQuery({
        queryKey: ['menus', menuId],
        queryFn: () => menuApi.get(menuId),
        meta: { errorPresentation: 'inline' },
    });
    const { data: assignments } = useQuery({ queryKey: ['menu-slots', 'raw'], queryFn: () => menuSlotsApi.getRaw() });
    usePageName(menu?.name);

    // What the server has, and what is on screen
    const [saved, setSaved] = useState<{ settings: Settings; items: MenuItemDto[] } | null>(null);
    const [settings, setSettings] = useState<Settings | null>(null);
    const [items, setItems] = useState<MenuItemDto[]>([]);
    const [asking, setAsking] = useState(false);

    const words = useMemo(() => {
        if (!saved || !settings) return [];
        const said = sayMenuChanges(saved.items, items);
        if (settings.name.trim() !== saved.settings.name) said.push('the name');
        if (settings.slug.trim() !== saved.settings.slug) said.push('the code name');
        if (settings.type !== saved.settings.type) said.push('how it is drawn');
        return said;
    }, [saved, settings, items]);
    const dirty = words.length > 0;
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;
    useEffect(() => {
        // Someone's unsaved work is worth more than a fresher copy
        if (!menu || dirtyRef.current) return;
        const next = { name: menu.name, slug: menu.slug, type: menu.type };
        setSaved({ settings: next, items: menu.items });
        setSettings(next);
        setItems(menu.items);
    }, [menu]);
    const { blocker, allowNavigateRef } = useEditorLeaveGuard(dirty);

    const save = useMutation({
        meta: { entity: 'menus' },
        mutationFn: async () => {
            if (!saved || !settings) return;
            // Each step that lands moves the saved copy along, so after a failure only the rest is still to do
            let done = saved;
            let now = items;
            const ids = new Map<string, string>();
            const real = (id: string | null | undefined) => (id ? (ids.get(id) ?? id) : null);
            try {
                const wanted = { name: settings.name.trim(), slug: settings.slug.trim(), type: settings.type };
                if (JSON.stringify(wanted) !== JSON.stringify(saved.settings)) {
                    await menuApi.update(menuId, wanted);
                    done = { ...done, settings: wanted };
                    setSettings(wanted);
                }
                for (const step of planSave(saved.items, items)) {
                    if (step.do === 'create') {
                        const { id, menuId: _menuId, ...body } = step.item;
                        const made = await menuApi.createItem(menuId, { ...body, parentId: real(body.parentId) });
                        ids.set(id, made.id);
                        done = { ...done, items: [...done.items, made] };
                        now = now.map((item) => ({
                            ...item,
                            id: item.id === id ? made.id : item.id,
                            parentId: item.parentId === id ? made.id : item.parentId,
                        }));
                    } else if (step.do === 'update') {
                        const change =
                            'parentId' in step.change
                                ? { ...step.change, parentId: real(step.change.parentId) }
                                : step.change;
                        const made = await menuApi.updateItem(menuId, step.id, change);
                        done = {
                            ...done,
                            items: done.items.map((item) =>
                                item.id === step.id ? { ...item, ...change, ...made } : item,
                            ),
                        };
                    } else {
                        await menuApi.deleteItem(menuId, step.id);
                        done = { ...done, items: done.items.filter((item) => item.id !== step.id) };
                    }
                }
            } finally {
                setSaved(done);
                setItems(now);
                // The header, side and footer read their menus from the brand config
                void queryClient.invalidateQueries({ queryKey: ['menus'] });
                void refreshBrand();
            }
        },
        onSuccess: () =>
            toast.success('Menu saved', {
                ...SAVE_NOTICE,
                description: assignments?.some((place) => place.menuId === menuId)
                    ? 'Every page shows it from its next load.'
                    : 'Nobody sees it until it has a place.',
            }),
        onError: (error) =>
            toast.error('Not everything was saved', {
                ...SAVE_NOTICE,
                description: `${reasonOf(error, 'Something went wrong.')} What is left is still here. Save again to finish.`,
            }),
    });

    const remove = useMutation({
        meta: { entity: 'menus' },
        mutationFn: () => menuApi.delete(menuId),
        onSuccess: () => {
            toast.success('Menu deleted');
            // This page is still up for a moment: asking for its own menu again would find nothing
            void queryClient.invalidateQueries({ queryKey: ['menus', menuId], refetchType: 'none' });
            void queryClient.invalidateQueries({ queryKey: ['menus', 'list'] });
            void queryClient.invalidateQueries({ queryKey: ['menu-slots'] });
            void refreshBrand();
            allowNavigateRef.current = true;
            navigate({ to: '/admin/appearance/menus' });
        },
        onError: (error) => toast.error('The menu was not deleted', { description: reasonOf(error) }),
    });

    const trySave = useCallback(() => {
        if (!dirty || save.isPending || !settings) return;
        const nameless = flatten(items).find((row) => problemOf(row.item, row.hasChildren)?.stops);
        if (nameless || !settings.name.trim() || !settings.slug.trim()) {
            toast.error(nameless ? 'An item has no name' : 'The menu needs a name and a code name', {
                ...SAVE_NOTICE,
                description: nameless ? 'Name it or delete it, then save.' : 'Fill them in, then save.',
            });
            return;
        }
        save.mutate();
    }, [dirty, items, save, settings]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                trySave();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [trySave]);

    if (error && !menu) {
        return <ApiErrorDisplay level={1} what="The menu" error={error} onRetry={() => void refetch()} />;
    }
    if (!menu || !settings || !saved) return <EditorSkeleton />;

    const placed = assignments ? sayPlaces(menuId, assignments) : null;
    // A menu with nothing in it starts at its first item, and the preview does not move above it while that is typed
    const startsEmpty = saved.items.length === 0;
    const preview = <PreviewStage key={settings.type} items={items} start={settings.type} />;
    const full = new Set([...saved.items, ...items].map((item) => item.id)).size >= MAX_ITEMS;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                className="flex-nowrap items-start sm:items-end"
                title={menu.name}
                description={
                    assignments && (
                        <>
                            {placed ?? 'It is not placed anywhere yet, so nobody sees it.'}{' '}
                            <Link to="/admin/appearance/menus" className="link-line text-foreground">
                                {placed ? 'Change where' : 'Place it'}
                            </Link>
                        </>
                    )
                }
                actions={
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="More about this menu">
                                <Ellipsis />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                                <Trash2 />
                                Delete menu
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                }
            />

            {!startsEmpty && preview}

            <PageSection
                title="Items"
                description="Enter starts the next one. Drag the handle, or use the arrow keys on it, to move an item or put it under another."
                actions={
                    <span className="text-[0.8125rem] tabular-nums text-muted-foreground">
                        {items.length} of {MAX_ITEMS}
                    </span>
                }
            >
                {items.length > 0 ? (
                    <MenuTree menuId={menuId} items={items} onChange={setItems} full={full} />
                ) : (
                    <Empty>
                        <EmptyIcon>
                            <ListTree />
                        </EmptyIcon>
                        <EmptyTitle>Nothing in it yet</EmptyTitle>
                        <EmptyDescription>Start with the page people look for first.</EmptyDescription>
                        <EmptyContent>
                            <Button
                                variant="outline"
                                onClick={() => setItems(addItem(items, menuId, { parentId: null }).items)}
                            >
                                <Plus className="draw-line" />
                                Add the first item
                            </Button>
                        </EmptyContent>
                    </Empty>
                )}
            </PageSection>

            {startsEmpty && preview}

            <PageSection split title="About this menu" description="Visitors never see the names.">
                <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
                    <Field>
                        <FieldLabel htmlFor="menu-name">Name</FieldLabel>
                        <Input
                            id="menu-name"
                            value={settings.name}
                            onChange={(event) => setSettings({ ...settings, name: event.target.value })}
                        />
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="menu-slug">Code name</FieldLabel>
                        <Input
                            id="menu-slug"
                            value={settings.slug}
                            onChange={(event) => setSettings({ ...settings, slug: event.target.value })}
                            spellCheck={false}
                            autoCapitalize="none"
                            className="font-mono"
                        />
                        <FieldDescription>For code that asks for this menu by name.</FieldDescription>
                    </Field>
                    <Field className="sm:col-span-2">
                        <FieldLabel htmlFor="menu-type">Drawn as</FieldLabel>
                        <Select
                            value={settings.type}
                            onValueChange={(type) => setSettings({ ...settings, type: type as MenuRenderType })}
                        >
                            <SelectTrigger id="menu-type">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {RENDER_TYPES.map((entry) => (
                                    <SelectItem key={entry.id} value={entry.id}>
                                        {entry.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FieldDescription>Where it starts. A place can draw it another way.</FieldDescription>
                    </Field>
                </div>
            </PageSection>

            <SaveBar
                show={dirty}
                saving={save.isPending}
                onDiscard={() => {
                    setItems(saved.items);
                    setSettings(saved.settings);
                }}
                onSave={trySave}
            >
                <NotSaved changes={words} />
            </SaveBar>

            <ConfirmDialog
                open={asking}
                onOpenChange={setAsking}
                title={`Delete ${menu.name}?`}
                description={
                    placed
                        ? 'It goes from every place it is in, and those show the app’s own links again.'
                        : 'It is gone for good. No page shows it.'
                }
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => remove.mutate()}
            />
            <UnsavedChangesDialog blocker={blocker} />
        </div>
    );
}

/** The menu as it will be, working: drawn any way, seen by either kind of person. */
function PreviewStage({ items, start }: { items: MenuItemDto[]; start: MenuRenderType }) {
    // Looking at it another way changes nothing about the menu
    const [type, setType] = useState(start);
    const named = useMemo(() => items.filter((item) => item.name.trim()), [items]);
    const [path, setPath] = useState(() => {
        const first = items.find((item) => item.link.startsWith('/') && !isPlaceholderLink(item.link));
        return first?.link ?? '/';
    });
    const [signedIn, setSignedIn] = useState(false);
    return (
        <section aria-label="Preview" className="overflow-hidden rounded-2xl border bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-2.5 py-2">
                <ToggleGroup
                    type="single"
                    size="sm"
                    value={type}
                    onValueChange={(value) => value && setType(value as MenuRenderType)}
                    aria-label="Drawn as"
                    className="max-sm:grid max-sm:w-full max-sm:grid-cols-3"
                >
                    {RENDER_TYPES.map((entry) => (
                        <ToggleGroupItem key={entry.id} value={entry.id}>
                            {entry.name}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <ToggleGroup
                    type="single"
                    size="sm"
                    value={signedIn ? 'member' : 'visitor'}
                    onValueChange={(value) => value && setSignedIn(value === 'member')}
                    aria-label="Seen by"
                >
                    <ToggleGroupItem value="visitor">Visitor</ToggleGroupItem>
                    <ToggleGroupItem value="member">Member</ToggleGroupItem>
                </ToggleGroup>
            </div>
            <div className="p-4 sm:p-6">
                <MenuPreview
                    items={named}
                    type={type}
                    path={path}
                    onGo={setPath}
                    signedIn={signedIn}
                    className="h-[23rem]"
                />
            </div>
        </section>
    );
}

function EditorSkeleton() {
    return (
        <div className="flex flex-col gap-8" aria-busy="true">
            <div className="flex flex-col gap-3">
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-4 w-80" />
            </div>
            <Skeleton className="h-[28rem] rounded-2xl" />
            <SkeletonRows label="Loading the menu" rows={5} />
        </div>
    );
}
