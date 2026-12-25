import { reasonOf, SAVE_NOTICE } from '@/components/editor/reasonOf';
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { NotSaved } from '@/components/editor/NotSaved';
import { UnsavedChangesDialog } from '@/components/editor/UnsavedChangesDialog';
import { useEditorLeaveGuard } from '@/hooks/useEditorLeaveGuard';
import { useBrand } from '@ottabase/brand-engine-react';
import { buildItemTree, type MenuWithItemsDto } from '@ottabase/ottamenu';
import {
    Button,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    PageSection,
    SaveBar,
    SkeletonRows,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@ottabase/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Ellipsis, ListTree, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { menuSlotsApi, type MenuSlotAssignmentItem } from './brand/brandApi';
import { PlaceList } from './menus/PlaceList';
import { menuApi } from './menus/menuApi';
import { placeOf, sayPlaces } from './menus/places';

const plain = (list: MenuSlotAssignmentItem[]) =>
    list
        .map(({ slotName, menuId, renderType, sortOrder }) => ({
            slotName,
            menuId,
            renderType,
            sortOrder: sortOrder ?? 0,
        }))
        .sort((a, b) => a.slotName.localeCompare(b.slotName) || a.sortOrder - b.sortOrder);

/** The places whose menu is not the one that was saved, by name. */
export function changedPlaces(saved: MenuSlotAssignmentItem[], now: MenuSlotAssignmentItem[]): string[] {
    const of = (list: MenuSlotAssignmentItem[], slot: string) =>
        JSON.stringify(plain(list).filter((item) => item.slotName === slot));
    const slots = [...new Set([...saved, ...now].map((item) => item.slotName))];
    return slots.filter((slot) => of(saved, slot) !== of(now, slot)).map((slot) => placeOf(slot).name);
}

export function AdminMenusListPage() {
    const queryClient = useQueryClient();
    const { refresh: refreshBrand } = useBrand();
    const menusQuery = useQuery({
        queryKey: ['menus', 'list'],
        queryFn: () => menuApi.list(),
        meta: { errorPresentation: 'inline' },
    });
    const slotsQuery = useQuery({
        queryKey: ['menu-slots', 'raw'],
        queryFn: () => menuSlotsApi.getRaw(),
        meta: { errorPresentation: 'inline' },
    });
    const menus = useMemo(() => menusQuery.data ?? [], [menusQuery.data]);

    const [saved, setSaved] = useState<MenuSlotAssignmentItem[]>([]);
    const [placed, setPlaced] = useState<MenuSlotAssignmentItem[]>([]);
    const changed = changedPlaces(saved, placed);
    const dirty = changed.length > 0;
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;
    useEffect(() => {
        if (!slotsQuery.data || dirtyRef.current) return;
        setSaved(slotsQuery.data);
        setPlaced(slotsQuery.data);
    }, [slotsQuery.data]);
    const { blocker } = useEditorLeaveGuard(dirty);

    const savePlaces = useMutation({
        meta: { entity: 'menu_slots' },
        // The server replaces the whole list, so the whole list goes
        mutationFn: (next: MenuSlotAssignmentItem[]) => menuSlotsApi.put(plain(next)),
        onSuccess: (_result, next) => {
            toast.success('Places saved', { ...SAVE_NOTICE, description: 'Every page shows them from its next load.' });
            setSaved(next);
            void queryClient.invalidateQueries({ queryKey: ['menu-slots'] });
            void refreshBrand();
        },
        onError: (error) =>
            toast.error('The places were not saved', {
                ...SAVE_NOTICE,
                description: reasonOf(error, 'The old ones still show.'),
            }),
    });

    const [removing, setRemoving] = useState<MenuWithItemsDto | null>(null);
    const remove = useMutation({
        meta: { entity: 'menus' },
        mutationFn: (id: string) => menuApi.delete(id),
        onSuccess: () => {
            toast.success('Menu deleted');
            void queryClient.invalidateQueries({ queryKey: ['menus'] });
            void queryClient.invalidateQueries({ queryKey: ['menu-slots'] });
            void refreshBrand();
        },
        onError: (error) => toast.error('The menu was not deleted', { description: reasonOf(error) }),
    });

    const newMenu = (
        <Button asChild>
            <Link to="/admin/appearance/menus/new">
                <Plus className="draw-line" />
                New menu
            </Link>
        </Button>
    );
    const loading = menusQuery.isLoading || slotsQuery.isLoading;
    const menusFailed = Boolean(menusQuery.error && !menusQuery.data);

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Menus"
                description="Write a menu once, then place it. Empty places show the app’s own links."
                actions={menus.length > 0 && newMenu}
            />

            {loading ? (
                <SkeletonRows label="Loading menus" rows={4} lines={2} />
            ) : menusFailed ? (
                <ApiErrorDisplay what="The menus" error={menusQuery.error} onRetry={() => void menusQuery.refetch()} />
            ) : menus.length === 0 ? (
                <Empty>
                    <EmptyIcon>
                        <ListTree />
                    </EmptyIcon>
                    <EmptyTitle>No menu yet</EmptyTitle>
                    <EmptyDescription>
                        The header, side and footer show the app’s own links until you make one.
                    </EmptyDescription>
                    <EmptyContent>{newMenu}</EmptyContent>
                </Empty>
            ) : (
                <>
                    <MenuTable menus={menus} assignments={slotsQuery.data ? placed : null} onDelete={setRemoving} />
                    <PageSection title="Places" description="Where a menu shows, and how it is drawn there.">
                        {slotsQuery.data ? (
                            <PlaceList assignments={placed} menus={menus} onChange={setPlaced} />
                        ) : (
                            // Saving replaces every place, so none can be edited until all of them are here
                            <ApiErrorDisplay
                                what="The places"
                                error={slotsQuery.error}
                                onRetry={() => void slotsQuery.refetch()}
                            />
                        )}
                    </PageSection>
                </>
            )}

            <SaveBar
                show={dirty}
                saving={savePlaces.isPending}
                onDiscard={() => setPlaced(saved)}
                onSave={() => savePlaces.mutate(placed)}
            >
                <NotSaved changes={changed.map((name) => name.toLowerCase())} />
            </SaveBar>

            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={`Delete ${removing?.name ?? 'this menu'}?`}
                description={
                    removing && sayPlaces(removing.id, saved)
                        ? 'It goes from every place it is in, and those show the app’s own links again.'
                        : 'It is gone for good, with everything in it. No page shows it.'
                }
                tone="destructive"
                primaryActionText="Delete"
                secondaryActionText="Cancel"
                onConfirm={() => {
                    if (removing) remove.mutate(removing.id);
                    setRemoving(null);
                }}
            />
            <UnsavedChangesDialog blocker={blocker} />
        </div>
    );
}

function MenuTable({
    menus,
    assignments,
    onDelete,
}: {
    menus: MenuWithItemsDto[];
    /** Null while nobody knows: then nothing is said about it. */
    assignments: MenuSlotAssignmentItem[] | null;
    onDelete: (menu: MenuWithItemsDto) => void;
}) {
    const navigate = useNavigate();
    return (
        <div className="overflow-hidden rounded-xl border">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Menu</TableHead>
                        <TableHead className="max-md:hidden">Where it is</TableHead>
                        <TableHead className="text-right">Items</TableHead>
                        <TableHead className="w-12">
                            <span className="sr-only">Actions</span>
                        </TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {menus.map((menu) => {
                        const where = assignments && sayPlaces(menu.id, assignments);
                        const top = buildItemTree(menu.items).map((node) => node.item.name);
                        const go = () =>
                            navigate({ to: '/admin/appearance/menus/$menuId', params: { menuId: menu.id } });
                        return (
                            <TableRow key={menu.id} interactive onClick={go}>
                                <TableCell className="max-w-0 py-3">
                                    <Link
                                        to="/admin/appearance/menus/$menuId"
                                        params={{ menuId: menu.id }}
                                        onClick={(event) => event.stopPropagation()}
                                        className="block truncate font-medium"
                                    >
                                        {menu.name}
                                    </Link>
                                    <span className="block truncate text-[0.8125rem] text-muted-foreground">
                                        {top.length ? top.join(', ') : 'Nothing in it yet'}
                                    </span>
                                </TableCell>
                                <TableCell className="max-w-0 truncate max-md:hidden">
                                    {assignments &&
                                        (where ?? <span className="text-muted-foreground">Not placed yet</span>)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{menu.items.length}</TableCell>
                                <TableCell onClick={(event) => event.stopPropagation()}>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                aria-label={`Actions for ${menu.name}`}
                                            >
                                                <Ellipsis />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={go}>
                                                <Pencil />
                                                Edit
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem variant="destructive" onClick={() => onDelete(menu)}>
                                                <Trash2 />
                                                Delete
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}
