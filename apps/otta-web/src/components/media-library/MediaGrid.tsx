/**
 * The library's wall: rows of files at their own shape, edge to edge. The arrow keys walk it, and what is selected sits
 * down into the page.
 */
import { formatMediaFileSize, getMediaDisplayTitle, type MediaLibraryItemLike } from '@ottabase/medialibrary';
import { MediaPreview } from '@ottabase/medialibrary/react';
import { Button, cn, Progress, Skeleton } from '@ottabase/ui';
import { Check, RotateCw, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { neighbour, tileRatio } from './wallLayout';
import type { MediaUpload } from './useMediaUploads';

const cell = (ratio: number): CSSProperties => ({
    flexGrow: Math.round(ratio * 100),
    flexBasis: `calc(var(--row) * ${ratio})`,
});

const DOUBLE_PRESS_MS = 400;

/** Takes what is left of the last row, so its tiles keep the size of the rows above. */
const Rest = () => <span aria-hidden="true" className="h-0 grow-[100000]" />;

const WALL = 'flex flex-wrap gap-1.5';

export interface MediaGridProps {
    items: MediaLibraryItemLike[];
    uploads: MediaUpload[];
    label: string;
    /** Selected ids, in the order they were picked. */
    selected: string[];
    multiple: boolean;
    onPick: (item: MediaLibraryItemLike) => void;
    /** The second press on a file, or Enter on the selected one: open it, or use it. */
    onOpen: (item: MediaLibraryItemLike) => void;
    onRetry: (key: string) => void;
    onDismiss: (key: string) => void;
}

export function MediaGrid({
    items,
    uploads,
    label,
    selected,
    multiple,
    onPick,
    onOpen,
    onRetry,
    onDismiss,
}: MediaGridProps) {
    const wallRef = useRef<HTMLDivElement>(null);
    const [focused, setFocused] = useState<string | null>(null);
    // One stop for Tab: where the keyboard was, else what is selected, else the first
    const stop =
        items.find((item) => item.id === focused)?.id ??
        items.find((item) => selected.includes(item.id))?.id ??
        items[0]?.id;

    // Two presses in one place open the file. The first may bring its details, and then the wall moves under the pointer
    // before the second one lands, so that one is caught wherever it falls and given to the file pressed first.
    const openRef = useRef(onOpen);
    openRef.current = onOpen;
    const forgetPress = useRef(() => {});
    useEffect(() => () => forgetPress.current(), []);
    const press = (item: MediaLibraryItemLike, event: React.MouseEvent) => {
        onPick(item);
        // No detail: Enter or Space made this click
        if (multiple || event.detail === 0) return;
        const { clientX, clientY } = event;
        const again = (next: MouseEvent) => {
            forgetPress.current();
            if (Math.hypot(next.clientX - clientX, next.clientY - clientY) > 6) return;
            next.preventDefault();
            next.stopPropagation();
            openRef.current(item);
        };
        const timer = window.setTimeout(() => forgetPress.current(), DOUBLE_PRESS_MS);
        forgetPress.current = () => {
            window.clearTimeout(timer);
            window.removeEventListener('click', again, true);
        };
        window.addEventListener('click', again, true);
    };

    const walk = (event: React.KeyboardEvent, index: number) => {
        const tiles = [...(wallRef.current?.querySelectorAll<HTMLElement>('[data-media-tile]') ?? [])];
        const next = neighbour(
            tiles.map((tile) => ({ left: tile.offsetLeft, top: tile.offsetTop, width: tile.offsetWidth })),
            index,
            event.key,
        );
        if (next === index) return;
        event.preventDefault();
        tiles[next]?.focus();
        // Looking at one file already: the arrows look at the next
        if (!multiple && selected.length > 0) onPick(items[next]);
    };

    return (
        <div
            ref={wallRef}
            role="listbox"
            aria-label={label}
            aria-multiselectable={multiple}
            className={cn('relative', WALL)}
        >
            {uploads.map((upload) => (
                <UploadTile
                    key={upload.key}
                    upload={upload}
                    onRetry={() => onRetry(upload.key)}
                    onDismiss={() => onDismiss(upload.key)}
                />
            ))}
            {items.map((item, index) => {
                const place = selected.indexOf(item.id);
                const picked = place >= 0;
                const name = getMediaDisplayTitle(item);
                return (
                    <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={picked}
                        aria-label={`${name}, ${item.mediaKind}, ${formatMediaFileSize(item.fileSize)}`}
                        data-media-tile=""
                        data-media-id={item.id}
                        tabIndex={item.id === stop ? 0 : -1}
                        onFocus={() => setFocused(item.id)}
                        onClick={(event) => press(item, event)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && picked && !multiple) {
                                event.preventDefault();
                                onOpen(item);
                                return;
                            }
                            walk(event, index);
                        }}
                        style={cell(tileRatio(item))}
                        className={cn(
                            'group/tile relative h-[var(--row)] min-w-0 scroll-mb-24 scroll-mt-[calc(var(--header-h,0px)+1rem)] rounded-md outline-hidden transition-colors duration-normal ease-theme focus-visible:z-10 focus-visible:shadow-[0_0_0_2px_hsl(var(--card)),0_0_0_4px_hsl(var(--ring))]',
                            picked && 'bg-accent',
                        )}
                    >
                        <span
                            className={cn(
                                'absolute overflow-hidden transition-[inset,border-radius,box-shadow] duration-normal ease-theme',
                                picked
                                    ? 'inset-2 rounded-sm shadow-[0_0_0_2px_hsl(var(--primary))]'
                                    : 'inset-0 rounded-md',
                            )}
                        >
                            <MediaPreview
                                item={item}
                                mode="tile"
                                className="!rounded-none"
                                sizes="(min-width: 640px) 360px, 60vw"
                            />
                            {/* A picture says its name under the pointer; the tile of any other file has it already */}
                            {(item.mediaKind === 'image' || item.mediaKind === 'video') && (
                                <span className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex justify-end opacity-0 transition-opacity duration-normal ease-theme group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100">
                                    <span className="max-w-full truncate rounded-sm bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-sm">
                                        {name}
                                    </span>
                                </span>
                            )}
                        </span>
                        {(picked || multiple) && (
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'absolute left-3.5 top-3.5 grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums transition duration-normal ease-theme',
                                    picked
                                        ? 'bg-primary text-primary-foreground'
                                        : 'border-2 border-white bg-black/30 opacity-0 group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100 [@media(hover:none)]:opacity-100',
                                )}
                            >
                                {picked && multiple ? (
                                    place + 1
                                ) : picked ? (
                                    <Check className="draw-in size-3.5" strokeWidth={3} />
                                ) : null}
                            </span>
                        )}
                    </button>
                );
            })}
            <Rest />
        </div>
    );
}

function UploadTile({
    upload,
    onRetry,
    onDismiss,
}: {
    upload: MediaUpload;
    onRetry: () => void;
    onDismiss: () => void;
}) {
    const failed = upload.state === 'failed';
    let foot: ReactNode = upload.state === 'waiting' ? 'Next' : upload.state === 'landed' ? 'Stored' : 'Sending';
    if (failed) foot = upload.error;
    return (
        <div
            role="group"
            aria-label={`${upload.file.name}, ${failed ? 'not uploaded' : 'uploading'}`}
            style={cell(1.2)}
            className="relative flex h-[var(--row)] min-w-0 flex-col justify-end overflow-hidden rounded-md bg-muted"
        >
            {upload.preview && (
                <img
                    src={upload.preview}
                    alt=""
                    className={cn('absolute inset-0 size-full object-cover', failed ? 'opacity-[0.07]' : 'opacity-30')}
                />
            )}
            <div className="relative flex flex-col gap-1 p-3 text-left">
                <span className="truncate text-xs font-medium">{upload.file.name}</span>
                <span
                    role={failed ? 'alert' : 'status'}
                    className={cn('line-clamp-3 text-xs', failed ? 'text-destructive-text' : 'text-muted-foreground')}
                >
                    {foot}
                </span>
                {failed && (
                    <span className="mt-1 flex gap-1">
                        <Button size="sm" variant="outline" className="h-8" onClick={onRetry}>
                            <RotateCw className="draw-line" />
                            Try again
                        </Button>
                        <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`Forget ${upload.file.name}`}
                            onClick={onDismiss}
                        >
                            <X />
                        </Button>
                    </span>
                )}
            </div>
            {upload.state === 'sending' && (
                <Progress aria-label={`Uploading ${upload.file.name}`} className="absolute inset-x-0 bottom-0 h-0.5" />
            )}
        </div>
    );
}

export function MediaGridSkeleton() {
    return (
        <div aria-busy="true" className={WALL}>
            <span className="sr-only">Loading the library</span>
            {[1.5, 0.75, 1.8, 1, 1.33, 0.66, 2.2, 1.5, 1, 1.6, 0.8, 1.4].map((ratio, index) => (
                <span key={index} style={cell(ratio)}>
                    <Skeleton className="h-[var(--row)] w-full rounded-md" />
                </span>
            ))}
            <Rest />
        </div>
    );
}
