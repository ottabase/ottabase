import {
    IconArrowBarToDown,
    IconChevronLeft,
    IconChevronRight,
    IconExternalLink,
    IconMaximize,
    IconMinimize,
    IconX,
} from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { LightboxDialog, LightboxTitle } from './LightboxDialog';
import type { MediaViewerItem } from '../types';
import { formatMediaFileSize, getMediaDisplayTitle } from '../utils';
import { MediaPreview } from './MediaPreview';
import { useViewerFullscreen } from './useViewerFullscreen';
import type { ZoomStartGesture } from './ZoomableImage';

export interface MediaLightboxProps {
    items: MediaViewerItem[];
    activeIndex: number;
    isOpen: boolean;
    showMetadata?: boolean;
    /** Whether previous/next navigation wraps around the item collection. */
    loop?: boolean;
    canGoPrevious?: boolean;
    canGoNext?: boolean;
    zIndex?: number;
    /** Mouse gesture that toggles image zoom. Touch always uses double-tap. Defaults to 'single'. */
    zoomStart?: ZoomStartGesture;
    onClose: () => void;
    onPrevious: () => void;
    onNext: () => void;
    onSelectIndex: (index: number) => void;
}

function formatDimensions(item: MediaViewerItem | null): string | null {
    if (!item?.width || !item?.height) {
        return null;
    }

    return `${item.width} by ${item.height}`;
}

export function MediaLightbox({
    items,
    activeIndex,
    isOpen,
    showMetadata = true,
    canGoPrevious = true,
    canGoNext = true,
    zIndex = 100,
    zoomStart = 'single',
    onClose,
    onPrevious,
    onNext,
    onSelectIndex,
}: MediaLightboxProps) {
    const currentItem = items[activeIndex] ?? null;
    const mediaContainerRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);

    // Pause any <video> inside the media container when navigating or closing.
    useEffect(() => {
        if (!mediaContainerRef.current) return;
        mediaContainerRef.current.querySelectorAll('video').forEach((video) => {
            try {
                video.pause();
            } catch {
                // ignore — browser may block for detached elements
            }
        });
    }, [activeIndex, isOpen]);

    const { isFullscreen, toggleFullscreen } = useViewerFullscreen(isOpen);

    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }

        // Escape, focus and the scroll lock belong to LightboxDialog.
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'ArrowLeft' && canGoPrevious) {
                onPrevious();
                return;
            }

            if (event.key === 'ArrowRight' && canGoNext) {
                onNext();
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [canGoNext, canGoPrevious, isOpen, onNext, onPrevious]);

    if (!isOpen || typeof document === 'undefined' || !currentItem) {
        return null;
    }

    const title = getMediaDisplayTitle({
        title: currentItem.title ?? null,
        originalName: currentItem.originalName ?? '',
        storageKey: currentItem.url,
    });
    const facts = [
        ['File', currentItem.originalName],
        ['Size', currentItem.fileSize ? formatMediaFileSize(currentItem.fileSize) : null],
        ['Dimensions', formatDimensions(currentItem)],
        ['Type', currentItem.mimeType ?? currentItem.mediaKind],
    ].filter((fact): fact is [string, string] => Boolean(fact[1]));

    return (
        <LightboxDialog
            className="pointer-events-auto fixed inset-0 animate-in fade-in-0 duration-normal"
            zIndex={zIndex}
            initialFocusRef={closeButtonRef}
            onClose={onClose}
        >
            {/* A click target for the mouse only: keyboard users close with Escape or the Close button. */}
            <button
                type="button"
                className="absolute inset-0 bg-card"
                onClick={onClose}
                tabIndex={-1}
                aria-hidden="true"
            />

            <div className="relative flex h-full flex-col text-foreground">
                <div className="flex items-center justify-between gap-4 border-b border-border py-3 pl-4 pr-3 md:pl-6 md:pr-4">
                    <div className="min-w-0">
                        <LightboxTitle asChild>
                            <p className="truncate font-heading text-base font-semibold tracking-[-0.02em] text-foreground">
                                {title}
                            </p>
                        </LightboxTitle>
                        <p className="text-[0.8125rem] tabular-nums text-muted-foreground">
                            {activeIndex + 1} of {items.length}
                        </p>
                    </div>

                    <div className="flex items-center gap-1">
                        <a
                            href={currentItem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-normal hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Open media in new tab"
                        >
                            <IconExternalLink className="h-5 w-5" />
                        </a>
                        <a
                            href={currentItem.url}
                            download={currentItem.originalName ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-normal hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Download media"
                        >
                            <IconArrowBarToDown className="h-5 w-5" />
                        </a>
                        <button
                            type="button"
                            onClick={toggleFullscreen}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-normal hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                        >
                            {isFullscreen ? <IconMinimize className="h-5 w-5" /> : <IconMaximize className="h-5 w-5" />}
                        </button>
                        <button
                            ref={closeButtonRef}
                            type="button"
                            onClick={onClose}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-normal hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Close media viewer"
                        >
                            <IconX className="h-5 w-5" />
                        </button>
                    </div>
                </div>

                {/* The second column belongs to the details panel: without it the media takes the full width. */}
                <div
                    className={`relative grid min-h-0 flex-1 grid-cols-1 gap-4 px-4 py-4 md:px-6 ${
                        showMetadata ? 'md:grid-cols-[minmax(0,1fr)_22rem]' : ''
                    }`}
                >
                    <div
                        ref={mediaContainerRef}
                        className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-muted p-4 md:p-6"
                    >
                        {items.length > 1 && (
                            <>
                                <button
                                    type="button"
                                    onClick={onPrevious}
                                    disabled={!canGoPrevious}
                                    className="absolute left-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-card text-foreground shadow-md transition duration-normal hover:bg-foreground hover:text-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0"
                                    aria-label="Previous media item"
                                >
                                    <IconChevronLeft className="h-6 w-6" />
                                </button>
                                <button
                                    type="button"
                                    onClick={onNext}
                                    disabled={!canGoNext}
                                    className="absolute right-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-card text-foreground shadow-md transition duration-normal hover:bg-foreground hover:text-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0"
                                    aria-label="Next media item"
                                >
                                    <IconChevronRight className="h-6 w-6" />
                                </button>
                            </>
                        )}

                        <div className="h-full w-full max-w-6xl">
                            <MediaPreview
                                item={currentItem}
                                mode="lightbox"
                                fit="contain"
                                controls
                                zoomStart={zoomStart}
                            />
                        </div>
                    </div>

                    {showMetadata && (
                        <aside className="overflow-y-auto py-1 md:pl-2">
                            <h3 className="font-heading text-lg font-semibold leading-snug tracking-[-0.025em] text-foreground">
                                {title}
                            </h3>
                            {currentItem.caption && (
                                <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                                    {currentItem.caption}
                                </p>
                            )}
                            <dl className="mt-6 border-t border-border text-sm">
                                {facts.map(([label, value]) => (
                                    <div key={label} className="flex gap-4 border-b border-border py-2.5">
                                        <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
                                        <dd className="min-w-0 break-words text-foreground">{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </aside>
                    )}
                </div>

                {items.length > 1 && (
                    <div className="border-t border-border px-4 py-3 md:px-6">
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {items.map((item, index) => {
                                const itemTitle = getMediaDisplayTitle({
                                    title: item.title ?? null,
                                    originalName: item.originalName ?? '',
                                    storageKey: item.url,
                                });

                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => onSelectIndex(index)}
                                        className={`h-16 w-16 shrink-0 overflow-hidden rounded-md bg-muted transition duration-normal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                                            index === activeIndex
                                                ? 'outline-2 -outline-offset-2 outline-primary'
                                                : 'opacity-60 hover:opacity-100'
                                        }`}
                                        aria-label={`View ${itemTitle}`}
                                        aria-current={index === activeIndex ? 'true' : undefined}
                                    >
                                        <MediaPreview item={item} mode="thumb" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </LightboxDialog>
    );
}
