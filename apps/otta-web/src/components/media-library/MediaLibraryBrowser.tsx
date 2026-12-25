/**
 * The media library, as a page of its own or as a picker inside a dialog. The files are the page. On the page a file
 * opens its details beside the wall; in a picker what is chosen collects in a tray along the bottom.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { mediaLibraryHooks } from '@/hooks/mediaLibraryHooks';
import { api, isApiError } from '@/lib/api';
import { isOrgAdmin, useSession } from '@/lib/auth';
import type { MediaKind, MediaLibraryItemLike } from '@ottabase/medialibrary';
import {
    formatMediaFileSize,
    getMediaDisplayTitle,
    toMediaSelectionPayload,
    toMediaViewerItem,
} from '@ottabase/medialibrary';
import { MediaImmersiveLightbox, MediaPreview } from '@ottabase/medialibrary/react';
import {
    Button,
    cn,
    ConfirmDialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    PageHeader,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetTitle,
    ToggleGroup,
    ToggleGroupItem,
    useDebouncedValue,
    SearchField,
} from '@ottabase/ui';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { Grid2x2, Grid3x3, ImagePlus, ShieldOff, Square, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { MediaDetails, wordsOf, type MediaWords } from './MediaDetails';
import { MediaGrid, MediaGridSkeleton } from './MediaGrid';
import { countKinds } from './wallLayout';
import { useFileDrag, useFileDrop } from './useFileDrag';
import { useMediaUploads } from './useMediaUploads';

/** A media row as `/api/ottaorm/media` returns it: with the URLs the server computed. */
type MediaListItem = MediaLibraryItemLike;

interface MediaLibraryBrowserProps {
    title: string;
    description: string;
    emptyTitle: string;
    emptyDescription: string;
    /** What the search box says it searches. */
    searchLabel?: string;
    defaultWhere?: Record<string, unknown>;
    acceptKinds?: MediaKind[];
    showUpload?: boolean;
    allowDelete?: boolean;
    mode?: 'page' | 'picker';
    confirmLabel?: string;
    /** Allow selecting multiple items at once. Only applies when mode='picker'. Default: false */
    allowMultiselect?: boolean;
    onSelectItem?: (item: ReturnType<typeof toMediaSelectionPayload>, rawItem: MediaListItem) => void;
    /** Called when the user confirms a multi-selection; receives payloads in selection order. */
    onSelectItems?: (items: ReturnType<typeof toMediaSelectionPayload>[]) => void;
}

const KINDS: Array<{ value: MediaKind; label: string }> = [
    { value: 'image', label: 'Images' },
    { value: 'video', label: 'Videos' },
    { value: 'audio', label: 'Audio' },
    { value: 'document', label: 'Documents' },
    { value: 'archive', label: 'Archives' },
    { value: 'other', label: 'Other' },
];

const SIZES = [
    { value: 's', label: 'Small', row: '7rem', icon: Grid3x3 },
    { value: 'm', label: 'Medium', row: '11rem', icon: Grid2x2 },
    { value: 'l', label: 'Large', row: '17rem', icon: Square },
] as const;
type Size = (typeof SIZES)[number]['value'];
const SIZE_KEY = 'ottabase.media.size';

function useTileSize() {
    const [size, setSize] = useState<Size>(() => {
        try {
            const stored = localStorage.getItem(SIZE_KEY);
            return SIZES.some((item) => item.value === stored) ? (stored as Size) : 'm';
        } catch {
            return 'm';
        }
    });
    const change = (next: Size) => {
        setSize(next);
        try {
            localStorage.setItem(SIZE_KEY, next);
        } catch {
            // Private windows refuse storage; the size still changes
        }
    };
    return [size, change] as const;
}

/** Room for the details beside the wall. Below it they come over it instead. */
function useRoomBeside() {
    const query = '(min-width: 1024px)';
    const [room, setRoom] = useState(() => window.matchMedia?.(query).matches ?? true);
    useEffect(() => {
        const media = window.matchMedia?.(query);
        if (!media) return;
        const change = () => setRoom(media.matches);
        media.addEventListener('change', change);
        return () => media.removeEventListener('change', change);
    }, []);
    return room;
}

export function MediaLibraryBrowser({
    title,
    description,
    emptyTitle,
    emptyDescription,
    searchLabel = 'Search the library',
    defaultWhere,
    acceptKinds,
    showUpload = true,
    allowDelete = true,
    mode = 'page',
    confirmLabel = 'Use this file',
    allowMultiselect = false,
    onSelectItem,
    onSelectItems,
}: MediaLibraryBrowserProps) {
    const picker = mode === 'picker';
    const multiple = picker && allowMultiselect;
    const inputRef = useRef<HTMLInputElement>(null);
    const [searchValue, setSearchValue] = useState('');
    // Settled search text, so we don't fire a request on every keystroke
    const debouncedSearch = useDebouncedValue(searchValue.trim(), 300);
    const [activeKind, setActiveKind] = useState<MediaKind | 'all'>('all');
    const [size, setSize] = useTileSize();
    /** Selected ids, in the order they were picked. */
    const [selected, setSelected] = useState<string[]>([]);
    const [words, setWords] = useState<Record<string, MediaWords>>({});
    const [viewing, setViewing] = useState<number | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<MediaListItem | null>(null);
    // Moderation is for admins (org admins, `media:manage`, platform admins); the server enforces it.
    const { user } = useSession();
    const canModerate = isOrgAdmin(user) || hasGrantedPermission(user?.permissions, 'media:manage');
    const [showQuarantined, setShowQuarantined] = useState(false);
    const [quarantineTarget, setQuarantineTarget] = useState<MediaListItem | null>(null);
    const [isModerating, setIsModerating] = useState(false);
    const beside = useRoomBeside();

    const whereClause = useMemo(() => {
        // The library is the `media` purpose: avatars, brand assets and attachments live elsewhere.
        const clause: Record<string, unknown> = {
            purpose: 'media',
            status: showQuarantined ? 'quarantined' : 'ready',
            ...(defaultWhere || {}),
        };
        // Push kind filter to the server when a specific tab is active
        if (activeKind !== 'all') clause.mediaKind = activeKind;
        else if (acceptKinds?.length === 1) clause.mediaKind = acceptKinds[0];
        return clause;
    }, [activeKind, acceptKinds, defaultWhere, showQuarantined]);

    const list = mediaLibraryHooks.useInfiniteList(
        {
            where: whereClause,
            search: debouncedSearch || undefined,
            orderBy: 'createdAt',
            orderDirection: 'desc',
        },
        36,
        // The wall says it when the files do not come
        { meta: { errorPresentation: 'inline' } },
    );
    const { refetch } = list;
    const items = useMemo(() => {
        const rows = (list.data?.pages?.flatMap((page) => page.data) ?? []) as MediaListItem[];
        return acceptKinds ? rows.filter((item) => acceptKinds.includes(item.mediaKind)) : rows;
    }, [list.data, acceptKinds]);
    const total = list.data?.pages?.[0]?.total ?? items.length;

    // What was picked stays picked while the wall under it is searched or filtered
    const seen = useRef(new Map<string, MediaListItem>());
    for (const item of items) seen.current.set(item.id, item);
    const selectedItems = selected.flatMap((id) => seen.current.get(id) ?? []);
    const current = picker ? null : (items.find((item) => item.id === selected[0]) ?? null);
    // Kept on screen while the panel slides away
    const [shown, setShown] = useState<MediaListItem | null>(null);
    useEffect(() => {
        if (current) setShown(current);
    }, [current]);

    const refresh = useCallback(async () => {
        await refetch();
    }, [refetch]);

    const { uploads, add, retry, dismiss } = useMediaUploads(async (ids) => {
        await refresh();
        // A fresh upload is nearly always the one that is wanted
        if (ids.length > 0) setSelected((before) => (multiple ? [...before, ...ids] : [ids[ids.length - 1]]));
    });
    const rootRef = useRef<HTMLDivElement>(null);
    const takesFiles = showUpload && !showQuarantined;
    const held = useFileDrag(takesFiles);
    useFileDrop(add, takesFiles, picker ? rootRef : undefined);

    /** The tile of a file on the wall, once React has drawn it. */
    const tileOf = (id: string) => rootRef.current?.querySelector<HTMLElement>(`[data-media-id="${CSS.escape(id)}"]`);
    // The wall makes room for the details and its rows change: what was pressed stays in sight
    const currentId = current?.id;
    useEffect(() => {
        if (!currentId || !beside) return;
        const timer = window.setTimeout(() => tileOf(currentId)?.scrollIntoView({ block: 'nearest' }), 360);
        return () => window.clearTimeout(timer);
    }, [currentId, beside]);
    const closeDetails = () => {
        // The panel goes inert with the focus still in it: hand it back to the file it was about
        if (currentId) tileOf(currentId)?.focus({ preventScroll: true });
        setSelected([]);
    };

    const pick = (item: MediaListItem) =>
        setSelected((before) =>
            multiple
                ? before.includes(item.id)
                    ? before.filter((id) => id !== item.id)
                    : [...before, item.id]
                : [item.id],
        );
    const use = (chosen: MediaListItem[]) => {
        if (chosen.length === 0) return;
        if (multiple) onSelectItems?.(chosen.map(toMediaSelectionPayload));
        else onSelectItem?.(toMediaSelectionPayload(chosen[0]), chosen[0]);
    };
    const viewable = items.filter((item) => item.mediaKind === 'image' || item.mediaKind === 'video');
    const view = (item: MediaListItem) => {
        const index = viewable.findIndex((other) => other.id === item.id);
        if (index >= 0) setViewing(index);
        else window.open(item.url, '_blank', 'noopener,noreferrer');
    };

    /** Quarantine (stop serving) or restore the selected file. Admins only. */
    const moderate = async (item: MediaListItem, action: 'quarantine' | 'restore') => {
        setIsModerating(true);
        try {
            const result = await api<{ purge?: 'purged' | 'manual' | 'none'; urls?: string[] }>(
                `/api/files/${encodeURIComponent(item.id)}/quarantine`,
                { method: action === 'quarantine' ? 'POST' : 'DELETE' },
            );
            await refresh();
            setSelected([]);
            if (action === 'restore') {
                toast.success('Restored. It is served again.');
            } else if (result?.purge === 'manual') {
                // Public files are cached as immutable: until purged, the edge keeps serving them.
                toast.warning('Quarantined, but its addresses are still cached. Purge them in Cloudflare:', {
                    description: (result.urls ?? []).join('\n'),
                    duration: 20000,
                });
            } else {
                toast.success('Quarantined. It is no longer served.');
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Nothing changed. Try again in a moment.');
        } finally {
            setIsModerating(false);
            setQuarantineTarget(null);
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            await api(`/api/files/${encodeURIComponent(deleteTarget.id)}`, { method: 'DELETE' });
            setSelected((before) => before.filter((id) => id !== deleteTarget.id));
            await refresh();
        } catch (error) {
            toast.error(
                isApiError(error) || error instanceof Error
                    ? error.message
                    : 'It was not deleted. Try again in a moment.',
            );
        } finally {
            setDeleteTarget(null);
        }
    };

    const filtered = activeKind !== 'all' || debouncedSearch !== '';
    const kinds = KINDS.filter((kind) => !acceptKinds || acceptKinds.includes(kind.value));
    const row = SIZES.find((item) => item.value === size)?.row ?? '11rem';

    const uploadButton = (variant: 'default' | 'outline') =>
        showUpload && (
            <Button type="button" variant={variant} onClick={() => inputRef.current?.click()}>
                <Upload className="draw-line" />
                Upload
            </Button>
        );

    const detailsOf = (item: MediaListItem, onClose?: () => void) => (
        <MediaDetails
            key={item.id}
            item={item}
            words={words[item.id] ?? wordsOf(item)}
            onWordsChange={(next) => setWords((before) => ({ ...before, [item.id]: next }))}
            onSaved={async () => {
                await refresh();
                setWords(({ [item.id]: _saved, ...rest }) => rest);
            }}
            onOpen={() => view(item)}
            onClose={onClose}
            canModerate={canModerate}
            moderating={isModerating}
            onQuarantine={() => setQuarantineTarget(item)}
            onRestore={() => void moderate(item, 'restore')}
            onDelete={allowDelete ? () => setDeleteTarget(item) : undefined}
        />
    );

    return (
        <div
            ref={rootRef}
            data-slot="media-library"
            className={cn('relative flex flex-col', picker ? 'min-h-full gap-4' : 'gap-8')}
            style={{ '--row': `min(${row}, 32vw)` } as React.CSSProperties}
        >
            <input
                ref={inputRef}
                type="file"
                multiple
                className="hidden"
                aria-label="Upload files"
                accept={
                    acceptKinds?.every((kind) => kind === 'image' || kind === 'video' || kind === 'audio')
                        ? acceptKinds.map((kind) => `${kind}/*`).join(',')
                        : undefined
                }
                onChange={(event) => {
                    if (event.target.files) add(event.target.files);
                    event.target.value = '';
                }}
            />

            {picker ? (
                <div className="flex flex-wrap items-end justify-between gap-3 pr-10">
                    <div className="min-w-0">
                        <h2 className="font-heading text-lg font-semibold tracking-[-0.025em]">{title}</h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
                    </div>
                    {uploadButton('outline')}
                </div>
            ) : (
                <PageHeader
                    title={title}
                    description={description}
                    actions={items.length > 0 || filtered || list.isLoading ? uploadButton('default') : undefined}
                />
            )}

            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-3">
                    <SearchField label={searchLabel} value={searchValue} onChange={setSearchValue} />
                    {kinds.length > 1 && (
                        <div className="min-w-0 max-w-full overflow-x-auto rounded-md [scrollbar-width:none]">
                            <ToggleGroup
                                type="single"
                                aria-label="Filter by kind"
                                value={activeKind}
                                onValueChange={(next) => next && setActiveKind(next as MediaKind | 'all')}
                            >
                                {[{ value: 'all' as const, label: 'All' }, ...kinds].map(({ value, label }) => (
                                    <ToggleGroupItem key={value} value={value} className="shrink-0">
                                        {label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </div>
                    )}
                    {canModerate && !picker && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-pressed={showQuarantined}
                            aria-label="Quarantined files"
                            className={cn(
                                'text-muted-foreground',
                                showQuarantined &&
                                    'bg-warning-soft text-warning-text hover:bg-warning-soft hover:text-warning-text',
                            )}
                            onClick={() => {
                                setShowQuarantined((value) => !value);
                                setSelected([]);
                            }}
                        >
                            <ShieldOff className="draw-line" />
                        </Button>
                    )}
                    <div className="ml-auto flex items-center gap-4">
                        {items.length > 0 && (
                            <p role="status" className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                                {items.length < total
                                    ? `${items.length} of ${total} files`
                                    : `${total} ${total === 1 ? 'file' : 'files'}`}
                            </p>
                        )}
                        <ToggleGroup
                            type="single"
                            aria-label="Size of the pictures"
                            value={size}
                            onValueChange={(next) => next && setSize(next as Size)}
                            className="max-sm:hidden"
                        >
                            {SIZES.map(({ value, label, icon: Icon }) => (
                                <ToggleGroupItem key={value} value={value} aria-label={label} data-icon-tip="">
                                    <Icon className="size-4" />
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </div>
                </div>

                {list.error && (
                    <ApiErrorDisplay
                        what={picker ? 'The library' : 'The files'}
                        error={list.error}
                        onRetry={() => void refresh()}
                    />
                )}

                <div
                    className="flex items-start"
                    onKeyDown={(event) => {
                        if (event.key !== 'Escape' || picker || selected.length === 0 || event.defaultPrevented) return;
                        closeDetails();
                    }}
                >
                    <div className="min-w-0 flex-1">
                        {list.isLoading ? (
                            <MediaGridSkeleton />
                        ) : items.length === 0 && uploads.length === 0 ? (
                            !list.error && (
                                <Empty>
                                    <EmptyIcon>{showQuarantined ? <ShieldOff /> : <ImagePlus />}</EmptyIcon>
                                    <EmptyTitle>
                                        {filtered
                                            ? 'Nothing matches'
                                            : showQuarantined
                                              ? 'Nothing is quarantined'
                                              : emptyTitle}
                                    </EmptyTitle>
                                    <EmptyDescription>
                                        {filtered
                                            ? 'Try another word, or look at every kind of file.'
                                            : showQuarantined
                                              ? 'Files that are stopped from being served wait here.'
                                              : emptyDescription}
                                    </EmptyDescription>
                                    {filtered ? (
                                        <EmptyContent>
                                            <Button
                                                variant="outline"
                                                onClick={() => {
                                                    setSearchValue('');
                                                    setActiveKind('all');
                                                }}
                                            >
                                                Show everything
                                            </Button>
                                        </EmptyContent>
                                    ) : (
                                        !showQuarantined &&
                                        showUpload && <EmptyContent>{uploadButton('default')}</EmptyContent>
                                    )}
                                </Empty>
                            )
                        ) : (
                            <MediaGrid
                                items={items}
                                uploads={uploads}
                                label={title}
                                selected={selected}
                                multiple={multiple}
                                onPick={pick}
                                onOpen={(item) => (picker ? !multiple && use([item]) : view(item))}
                                onRetry={retry}
                                onDismiss={dismiss}
                            />
                        )}
                        {list.hasNextPage && (
                            <div className="mt-6 flex justify-center">
                                <Button
                                    variant="outline"
                                    onClick={() => list.fetchNextPage()}
                                    loading={list.isFetchingNextPage}
                                >
                                    Show more
                                </Button>
                            </div>
                        )}
                    </div>

                    {!picker && beside && (
                        <aside
                            aria-label="File details"
                            inert={!current}
                            className={cn(
                                'sticky top-[calc(var(--header-h)+1.5rem)] max-h-[calc(100dvh-var(--header-h)-3rem)] shrink-0 overflow-hidden transition-[width,opacity] duration-slow ease-theme',
                                current ? 'w-[23rem] opacity-100' : 'w-0 opacity-0',
                            )}
                            onTransitionEnd={(event) => {
                                if (event.target === event.currentTarget && !current) setShown(null);
                            }}
                        >
                            <div className="ml-8 max-h-[inherit] w-[21rem] overflow-y-auto border-l pb-6 pl-8 pr-1">
                                {shown && detailsOf(current ?? shown, closeDetails)}
                            </div>
                        </aside>
                    )}
                </div>
            </div>

            {!picker && !beside && (
                <Sheet open={current !== null} onOpenChange={(open) => !open && setSelected([])}>
                    <SheetContent className="pt-14">
                        <SheetTitle className="sr-only">File details</SheetTitle>
                        <SheetDescription className="sr-only">
                            What the file is and what can be done to it.
                        </SheetDescription>
                        {(current ?? shown) && detailsOf((current ?? shown) as MediaListItem)}
                    </SheetContent>
                </Sheet>
            )}

            {picker && (
                <div
                    data-slot="media-tray"
                    className="sticky -bottom-6 z-10 -mx-6 -mb-6 mt-auto flex min-h-[4.5rem] items-center gap-4 border-t bg-card px-6 py-3"
                >
                    {selectedItems.length === 0 ? (
                        <p className="mr-auto text-sm text-muted-foreground">
                            {multiple
                                ? 'Pick as many as you like, in the order you want them.'
                                : 'Pick a file, or drop one here.'}
                        </p>
                    ) : (
                        <>
                            <div aria-hidden="true" className="flex shrink-0 -space-x-5 max-sm:hidden">
                                {selectedItems.slice(-4).map((item) => (
                                    <span
                                        key={item.id}
                                        className="size-12 animate-in fade-in-0 zoom-in-90 overflow-hidden rounded-md shadow-[0_0_0_2px_hsl(var(--card))] duration-normal"
                                    >
                                        <MediaPreview item={item} mode="thumb" className="!rounded-none" />
                                    </span>
                                ))}
                            </div>
                            <div role="status" className="mr-auto min-w-0">
                                <p className="truncate text-sm font-medium">
                                    {selectedItems.length === 1
                                        ? getMediaDisplayTitle(selectedItems[0])
                                        : countKinds(selectedItems.map((item) => item.mediaKind))}
                                </p>
                                <p className="truncate text-[0.8125rem] tabular-nums text-muted-foreground">
                                    {formatMediaFileSize(
                                        selectedItems.reduce((sum, item) => sum + (item.fileSize || 0), 0),
                                    )}
                                    {selectedItems.length === 1 && selectedItems[0].width && selectedItems[0].height
                                        ? `, ${selectedItems[0].width} by ${selectedItems[0].height}`
                                        : ''}
                                </p>
                            </div>
                            <Button variant="ghost" onClick={() => setSelected([])} className="max-sm:hidden">
                                Clear
                            </Button>
                        </>
                    )}
                    <Button disabled={selectedItems.length === 0} onClick={() => use(selectedItems)}>
                        {multiple && selectedItems.length > 1
                            ? `${confirmLabel} (${selectedItems.length})`
                            : confirmLabel}
                    </Button>
                </div>
            )}

            {/* Wakes while files are held over the window, and takes them wherever they are let go */}
            <div
                aria-hidden="true"
                className={cn(
                    'pointer-events-none absolute z-20 grid place-items-center rounded-xl bg-card/90 transition-opacity duration-normal ease-theme',
                    picker ? '-inset-3' : '-inset-4',
                    held > 0 ? 'opacity-100' : 'opacity-0',
                )}
            >
                <div
                    className={cn(
                        'absolute inset-0 rounded-xl border-2 border-dashed border-primary transition-transform duration-slow ease-theme',
                        held > 0 ? 'scale-100' : 'scale-[0.98]',
                    )}
                />
                <p className="sticky top-1/2 flex flex-col items-center gap-3 font-heading text-xl font-semibold tracking-[-0.03em]">
                    <Upload className={cn('size-8 text-primary', held > 0 && 'draw-in')} strokeWidth={1.5} />
                    {held > 1 ? `Drop ${held} files to add them` : 'Drop it to add it'}
                </p>
            </div>

            <MediaImmersiveLightbox
                items={viewable.map(toMediaViewerItem)}
                activeIndex={viewing ?? 0}
                isOpen={viewing !== null}
                canGoPrevious={viewable.length > 1}
                canGoNext={viewable.length > 1}
                onClose={() => {
                    // Back on the wall, the last file looked at is the one that is selected
                    if (viewing !== null && viewable[viewing]) setSelected([viewable[viewing].id]);
                    setViewing(null);
                }}
                onPrevious={() => setViewing((at) => ((at ?? 0) - 1 + viewable.length) % viewable.length)}
                onNext={() => setViewing((at) => ((at ?? 0) + 1) % viewable.length)}
                onSelectIndex={setViewing}
            />

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
                title="Delete this file?"
                description={`“${deleteTarget ? getMediaDisplayTitle(deleteTarget) : ''}” goes from the library and from storage. Posts that show it will have a gap. This cannot be undone.`}
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Delete"
                onConfirm={confirmDelete}
            />

            <ConfirmDialog
                open={Boolean(quarantineTarget)}
                onOpenChange={(open) => !open && setQuarantineTarget(null)}
                title="Quarantine this file?"
                description="It stops being served everywhere, and its addresses are cleared from the cache where that is set up. It stays in storage, and you can restore it."
                tone="destructive"
                secondaryActionText="Cancel"
                primaryActionText="Quarantine"
                onConfirm={() => quarantineTarget && void moderate(quarantineTarget, 'quarantine')}
            />
        </div>
    );
}
