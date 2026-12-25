import {
    IconArrowBarToDown,
    IconChevronLeft,
    IconChevronRight,
    IconMaximize,
    IconMinimize,
    IconX,
} from '@tabler/icons-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getMediaDisplayTitle } from '../utils';
import { LightboxDialog, LightboxTitle } from './LightboxDialog';
import type { MediaLightboxProps } from './MediaLightbox';
import { MediaPreview } from './MediaPreview';
import { prefersReducedMotion } from './motion';
import { useViewerFullscreen } from './useViewerFullscreen';

/** Horizontal travel (px) before a press becomes a gallery drag. Below it, the press stays a click/tap. */
const DRAG_START_SLOP = 8;
const DRAG_COMMIT_DISTANCE = 90;
const DRAG_FLING_DISTANCE = 36;
/** Release velocity (px/ms) over the last ~{@link VELOCITY_WINDOW_MS} that commits a short fling. */
const DRAG_FLING_VELOCITY = 0.45;
const VELOCITY_WINDOW_MS = 80;
const EDGE_DRAG_RESISTANCE = 0.24;
const NAVIGATION_SLIDE_DURATION = 220;
/**
 * Height (px) above a video's bottom edge reserved for its native controls. A press there scrubs
 * or adjusts volume and must never become a gallery drag.
 * ponytail: browsers don't expose their control-bar height; 64px covers Chrome, Safari and Firefox.
 */
const VIDEO_CONTROLS_GUARD = 64;
const SLIDE_POSITIONS = ['-100%', '0%', '100%'] as const;
const SLOT_IDS = ['a', 'b', 'c'] as const;

/** The room is dark in both themes, so its controls carry their own colours: solid, so they read over any picture. */
const CONTROL =
    'inline-flex items-center justify-center rounded-full bg-black/75 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)] transition duration-normal hover:bg-white hover:text-black focus-visible:outline-hidden focus-visible:shadow-[0_0_0_2px_black,0_0_0_4px_white]';

type SlotId = (typeof SLOT_IDS)[number];

interface DragState {
    pointerId: number;
    startX: number;
    startY: number;
    /** Set once horizontal intent passes the slop; the gallery then owns the pointer. */
    dragging: boolean;
    lastX: number;
    lastT: number;
    /** An older sample, ~VELOCITY_WINDOW_MS behind `last*`, for release velocity. */
    sampleX: number;
    sampleT: number;
}

function getAdjacentIndex(index: number, total: number, direction: 'previous' | 'next', loop: boolean): number | null {
    if (total <= 1) return null;

    const candidate = direction === 'next' ? index + 1 : index - 1;
    if (loop) {
        return (candidate + total) % total;
    }
    return candidate >= 0 && candidate < total ? candidate : null;
}

/** The DOM slot sitting at a physical position (0 = previous, 1 = active, 2 = next) for a rotation. */
function slotAt(position: number, rotation: number): SlotId {
    return SLOT_IDS[(position + rotation) % SLOT_IDS.length]!;
}

/** Item index shown at a physical position, derived from the visual active index every render. */
function itemIndexAt(position: number, visualIndex: number, total: number, loop: boolean): number | null {
    if (position === 1) return total > 0 ? visualIndex : null;
    return getAdjacentIndex(visualIndex, total, position === 0 ? 'previous' : 'next', loop);
}

/** True when the press lands on a video's native control bar (scrubber, volume, fullscreen). */
function isOnVideoControls(target: EventTarget | null, clientY: number): boolean {
    const video = target instanceof Element ? target.closest('video') : null;
    if (!video) return false;
    return clientY >= video.getBoundingClientRect().bottom - VIDEO_CONTROLS_GUARD;
}

/**
 * Immersive lightbox for end-user / public-facing content.
 * Designed to feel like a native gallery — minimal chrome, cinematic backdrop,
 * auto-hiding controls, and smooth caption overlays.
 *
 * SLIDE MODEL. Three DOM slots sit at three physical positions (previous / active / next).
 * Only two things are stored: the `rotation` mapping slots to positions, and the
 * `visualIndex` the active position shows. Every slot's item is DERIVED from those each
 * render, so a change of `items`, `loop` or `activeIndex` can never leave a stale neighbour.
 *
 *  • Buttons, keyboard, thumbnails, URL changes: `visualIndex` follows `activeIndex` IN PLACE.
 *    No slot moves, so nothing animates — content swaps where it stands.
 *  • A committed drag: the slides finish travelling, then `rotation` turns by one so the slot
 *    that was dragged into view BECOMES the active one (its DOM node, image and decode are
 *    kept) and the offset returns to zero in the SAME commit, with transitions suppressed
 *    until the browser has applied it (see `snap`).
 */
export function MediaImmersiveLightbox({
    items,
    activeIndex,
    isOpen,
    loop = false,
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
    const [controlsVisible, setControlsVisible] = useState(true);
    const [counterPulse, setCounterPulse] = useState(false);
    const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const thumbnailStripRef = useRef<HTMLDivElement>(null);
    const mediaContainerRef = useRef<HTMLDivElement>(null);
    const viewportRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);

    const dragRef = useRef<DragState | null>(null);
    /** Every pointer currently down on the media area — a second one means pinch, not swipe. */
    const pointersRef = useRef(new Set<number>());
    const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    /** The index a committed drag has already shown, until the parent's `activeIndex` catches up. */
    const pendingIndexRef = useRef<number | null>(null);

    const [phase, setPhase] = useState<'idle' | 'dragging' | 'settling'>('idle');
    const [rotation, setRotation] = useState(0);
    const [visualIndex, setVisualIndex] = useState(activeIndex);
    /** Non-zero while a commit must apply WITHOUT transitions; cleared a frame after it lands. */
    const [snap, setSnap] = useState(0);
    const isSettling = phase === 'settling';
    /** Buttons, keys and thumbnails wait while a drag is in progress or settling. */
    const isBusy = phase !== 'idle';

    // Read once per open: reduced motion makes slides, springs and the counter pulse instant
    // (the drag itself still follows the pointer — that's direct manipulation, not animation).
    const reducedMotion = useMemo(() => isOpen && prefersReducedMotion(), [isOpen]);
    const slideDuration = reducedMotion ? 0 : NAVIGATION_SLIDE_DURATION;

    const setDragOffset = useCallback((px: number) => {
        mediaContainerRef.current?.style.setProperty('--media-drag-offset', `${px}px`);
    }, []);

    /**
     * Apply an instant change. The commit carrying it renders with `transition: none`; this
     * effect then zeroes the drag offset in that SAME commit, forces a style flush so the browser
     * records the no-transition state, and only re-enables transitions on the next frame. Without
     * the flush, re-enabling could land in the same style recalculation and animate the jump.
     */
    useLayoutEffect(() => {
        if (snap === 0) return undefined;
        setDragOffset(0);
        void viewportRef.current?.getBoundingClientRect();
        const frame = requestAnimationFrame(() => setSnap(0));
        return () => cancelAnimationFrame(frame);
    }, [setDragOffset, snap]);

    const stopSettling = useCallback(() => {
        if (settleTimerRef.current) {
            clearTimeout(settleTimerRef.current);
            settleTimerRef.current = null;
        }
    }, []);

    /** Abandon any drag or settle and put the slides back where they belong, instantly. */
    const cancelDragNavigation = useCallback(() => {
        stopSettling();
        dragRef.current = null;
        pendingIndexRef.current = null;
        setPhase('idle');
        setSnap((n) => n + 1);
    }, [stopSettling]);

    // Follow the parent IN PLACE. A drag that already showed this index is a no-op; anything
    // else (buttons, keyboard, thumbnails, the URL, a parent that refused the drag) wins and
    // cancels a settle in flight.
    useEffect(() => {
        if (pendingIndexRef.current === activeIndex) {
            pendingIndexRef.current = null;
            return;
        }
        pendingIndexRef.current = null;
        if (settleTimerRef.current || dragRef.current) cancelDragNavigation();
        setVisualIndex(activeIndex);
    }, [activeIndex, cancelDragNavigation]);

    const handleClose = useCallback(() => {
        cancelDragNavigation();
        onClose();
    }, [cancelDragNavigation, onClose]);

    // Pause any <video> in the media container when navigating or closing to prevent
    // audio bleed between items / after the lightbox has closed.
    useEffect(() => {
        if (!mediaContainerRef.current) return;
        mediaContainerRef.current.querySelectorAll('video').forEach((video) => {
            try {
                video.pause();
            } catch {
                // ignore — browser may block for detached elements
            }
        });
    }, [visualIndex, isOpen]);

    // Auto-hide controls after inactivity
    const resetHideTimer = useCallback(() => {
        setControlsVisible(true);
        if (hideTimerRef.current) {
            clearTimeout(hideTimerRef.current);
        }
        hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
    }, []);

    const { isFullscreen, toggleFullscreen } = useViewerFullscreen(isOpen);

    // Counter pulse animation when activeIndex changes
    useEffect(() => {
        if (!isOpen) return;
        setCounterPulse(true);
        const timer = setTimeout(() => setCounterPulse(false), 300);
        return () => clearTimeout(timer);
    }, [activeIndex, isOpen]);

    useEffect(() => stopSettling, [stopSettling]);

    useEffect(() => {
        if (!isOpen) {
            pointersRef.current.clear();
            cancelDragNavigation();
        }
    }, [cancelDragNavigation, isOpen]);

    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }

        resetHideTimer();

        // Escape, focus and the scroll lock belong to LightboxDialog.
        const handleKeyDown = (event: KeyboardEvent) => {
            resetHideTimer();
            if (isBusy) return;
            if (event.key === 'ArrowLeft' && canGoPrevious) {
                onPrevious();
                return;
            }
            if (event.key === 'ArrowRight' && canGoNext) {
                onNext();
            }
        };

        const handlePointerMove = () => resetHideTimer();

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('pointermove', handlePointerMove);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('pointermove', handlePointerMove);
            if (hideTimerRef.current) {
                clearTimeout(hideTimerRef.current);
            }
        };
    }, [canGoNext, canGoPrevious, isBusy, isOpen, onNext, onPrevious, resetHideTimer]);

    /** Spring an uncommitted drag back to rest (animated, unlike {@link cancelDragNavigation}). */
    const springBack = useCallback(
        (target?: HTMLElement, pointerId?: number) => {
            if (target && pointerId !== undefined && target.hasPointerCapture?.(pointerId)) {
                target.releasePointerCapture(pointerId);
            }
            dragRef.current = null;
            setPhase('idle');
            setDragOffset(0);
        },
        [setDragOffset],
    );

    // Pointer Events make the gallery draggable with both mouse and touch. ZoomableImage stops
    // propagation while zoomed, so its pan gesture keeps priority; a second pointer (pinch)
    // aborts the swipe here, and presses on a video's control bar never start one.
    const handleMediaPointerDown = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            pointersRef.current.add(event.pointerId);
            if (pointersRef.current.size > 1) {
                if (dragRef.current) springBack(event.currentTarget, dragRef.current.pointerId);
                return;
            }
            if (
                items.length < 2 ||
                isSettling ||
                (event.pointerType === 'mouse' && event.button !== 0) ||
                isOnVideoControls(event.target, event.clientY)
            ) {
                return;
            }

            const now = performance.now();
            dragRef.current = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                dragging: false,
                lastX: event.clientX,
                lastT: now,
                sampleX: event.clientX,
                sampleT: now,
            };
            resetHideTimer();
        },
        [isSettling, items.length, resetHideTimer, springBack],
    );

    const handleMediaPointerMove = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            const drag = dragRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            // A mouse released outside the window before the drag took capture never sends
            // pointerup here; a later hover must not resume it.
            if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
                springBack(event.currentTarget, drag.pointerId);
                return;
            }

            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.dragging) {
                // Intent is decided ONCE. Vertical first → never a swipe; horizontal past the slop
                // → a swipe for the rest of the gesture, however diagonal it later gets.
                if (Math.abs(dy) > DRAG_START_SLOP && Math.abs(dy) >= Math.abs(dx)) {
                    dragRef.current = null;
                    return;
                }
                if (Math.abs(dx) <= DRAG_START_SLOP || Math.abs(dx) <= Math.abs(dy)) return;
                drag.dragging = true;
                // Capture only now: capturing on pointer-down would retarget ordinary clicks to
                // this container and stop ZoomableImage toggling zoom.
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setPhase('dragging');
            }

            event.preventDefault();
            const now = performance.now();
            if (now - drag.sampleT > VELOCITY_WINDOW_MS) {
                drag.sampleX = drag.lastX;
                drag.sampleT = drag.lastT;
            }
            drag.lastX = event.clientX;
            drag.lastT = now;

            const canMove = dx > 0 ? canGoPrevious : canGoNext;
            setDragOffset(canMove ? dx : dx * EDGE_DRAG_RESISTANCE);
        },
        [canGoNext, canGoPrevious, setDragOffset, springBack],
    );

    const handleMediaPointerEnd = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            pointersRef.current.delete(event.pointerId);
            const drag = dragRef.current;
            if (!drag || event.pointerId !== drag.pointerId) return;
            dragRef.current = null;
            if (!drag.dragging) return;

            const dx = event.clientX - drag.startX;
            const now = performance.now();
            const elapsed = Math.max(now - drag.sampleT, 1);
            const velocity = (event.clientX - drag.sampleX) / elapsed;
            // The SLIDE's width — slides sit at ±100% of the viewport, not of the padded container.
            const slideWidth = viewportRef.current?.clientWidth || window.innerWidth;
            const commitDistance = Math.min(DRAG_COMMIT_DISTANCE, slideWidth * 0.2);
            const flung = Math.abs(dx) >= DRAG_FLING_DISTANCE && Math.abs(velocity) >= DRAG_FLING_VELOCITY;
            const shouldNavigate =
                event.type !== 'pointercancel' &&
                (Math.abs(dx) >= commitDistance || (flung && Math.sign(velocity) === Math.sign(dx)));

            const direction = dx < 0 ? 'next' : 'previous';
            const allowed = direction === 'next' ? canGoNext : canGoPrevious;
            const target = getAdjacentIndex(visualIndex, items.length, direction, loop);
            if (!shouldNavigate || !allowed || target === null) {
                setPhase('idle');
                setDragOffset(0);
                return;
            }

            // Finish the visible slide into the neighbour before changing anything, so the gesture
            // stays connected to its result.
            setPhase('settling');
            setDragOffset(direction === 'next' ? -slideWidth : slideWidth);
            settleTimerRef.current = setTimeout(() => {
                settleTimerRef.current = null;
                pendingIndexRef.current = target;
                // One commit: rotate so the incoming slot is active, show the target, and snap
                // the offset to zero (the snap effect does that inside this same commit).
                setRotation((r) => (r + (direction === 'next' ? 1 : SLOT_IDS.length - 1)) % SLOT_IDS.length);
                setVisualIndex(target);
                setSnap((n) => n + 1);
                setPhase('idle');
                if (direction === 'next') onNext();
                else onPrevious();
            }, slideDuration);
        },
        [canGoNext, canGoPrevious, items.length, loop, onNext, onPrevious, setDragOffset, slideDuration, visualIndex],
    );

    // Scroll active thumbnail into view
    useEffect(() => {
        if (!isOpen || !thumbnailStripRef.current) {
            return;
        }
        const activeThumb = thumbnailStripRef.current.children[activeIndex] as HTMLElement | undefined;
        if (typeof activeThumb?.scrollIntoView === 'function') {
            activeThumb.scrollIntoView({
                behavior: reducedMotion ? 'auto' : 'smooth',
                block: 'nearest',
                inline: 'center',
            });
        }
    }, [activeIndex, isOpen, reducedMotion]);

    const counterStyle = useMemo(
        () => ({
            transform: counterPulse && !reducedMotion ? 'scale(1.15)' : 'scale(1)',
            transition: reducedMotion ? 'none' : 'transform 0.2s ease',
        }),
        [counterPulse, reducedMotion],
    );

    if (!isOpen || typeof document === 'undefined' || !currentItem) {
        return null;
    }

    const controlsClass = controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none';
    const hasMultiple = items.length > 1;
    // The words and the strip have room of their own under the picture, never on top of it
    const stripHeight = hasMultiple ? 84 : 0;
    const captionHeight = currentItem.caption || currentItem.title ? 56 : 0;
    const bottomInset = stripHeight + captionHeight || 16;
    const slideTransition =
        reducedMotion || phase === 'dragging' || snap !== 0
            ? 'none'
            : isSettling
              ? `transform ${NAVIGATION_SLIDE_DURATION}ms cubic-bezier(0.22, 1, 0.36, 1)`
              : // Spring-back after a drag released short of the threshold.
                'transform 360ms cubic-bezier(0.22, 1.25, 0.36, 1)';
    const mediaSlides = SLIDE_POSITIONS.flatMap((position, positionIndex) => {
        const itemIndex = itemIndexAt(positionIndex, visualIndex, items.length, loop);
        const item = itemIndex === null ? null : items[itemIndex];
        if (!item) return [];
        return [
            {
                item,
                slotId: slotAt(positionIndex, rotation),
                position,
                active: positionIndex === 1,
                name: positionIndex === 0 ? 'previous' : positionIndex === 1 ? 'active' : 'next',
            },
        ];
    });

    const title = getMediaDisplayTitle({
        title: currentItem.title ?? null,
        originalName: currentItem.originalName ?? '',
        storageKey: currentItem.url,
    });

    return (
        <LightboxDialog
            className={`pointer-events-auto fixed inset-0 animate-in fade-in-0 overflow-hidden bg-black duration-normal ${
                controlsVisible ? '' : 'cursor-none'
            }`}
            zIndex={zIndex}
            initialFocusRef={closeButtonRef}
            onClose={handleClose}
            onPointerMove={resetHideTimer}
            onClick={resetHideTimer}
            onFocus={resetHideTimer}
        >
            <LightboxTitle className="sr-only">{title}</LightboxTitle>

            {/* Backdrop: a click target for the mouse only. Keyboard users close with Escape or the Close button. */}
            <button
                type="button"
                className="absolute inset-0 h-full w-full"
                onClick={handleClose}
                tabIndex={-1}
                aria-hidden="true"
            />

            {/* ── Top bar ────────────────────────────────────────────── */}
            <div
                className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex h-14 items-center justify-between px-4 transition-opacity duration-normal md:px-6 ${controlsClass}`}
            >
                {hasMultiple && (
                    <span className="select-none text-sm tabular-nums text-white/70" style={counterStyle}>
                        <span className="font-medium text-white">{activeIndex + 1}</span> of {items.length}
                    </span>
                )}
                {!hasMultiple && <span />}
                <div className="pointer-events-auto flex items-center gap-2">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleFullscreen();
                        }}
                        className={`h-10 w-10 ${CONTROL}`}
                        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    >
                        {isFullscreen ? <IconMinimize className="h-5 w-5" /> : <IconMaximize className="h-5 w-5" />}
                    </button>
                    <a
                        href={currentItem.url}
                        download={currentItem.originalName ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className={`h-10 w-10 ${CONTROL}`}
                        aria-label="Download"
                    >
                        <IconArrowBarToDown className="h-5 w-5" />
                    </a>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleClose();
                        }}
                        className={`h-10 w-10 ${CONTROL}`}
                        aria-label="Close gallery"
                    >
                        <IconX className="h-5 w-5" />
                    </button>
                </div>
            </div>

            {/* ── Main media area — constrained between top bar and bottom controls ── */}
            <div className="relative flex h-full w-full items-center justify-center">
                {/* Navigation arrows */}
                {hasMultiple && (
                    <>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (isBusy) return;
                                onPrevious();
                            }}
                            disabled={!canGoPrevious || isBusy}
                            className={`absolute left-3 top-1/2 z-20 h-11 w-11 -translate-y-1/2 disabled:cursor-default disabled:opacity-0 md:left-6 md:h-12 md:w-12 ${CONTROL} ${controlsClass}`}
                            aria-label="Previous"
                        >
                            <IconChevronLeft className="h-5 w-5 md:h-6 md:w-6" />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (isBusy) return;
                                onNext();
                            }}
                            disabled={!canGoNext || isBusy}
                            className={`absolute right-3 top-1/2 z-20 h-11 w-11 -translate-y-1/2 disabled:cursor-default disabled:opacity-0 md:right-6 md:h-12 md:w-12 ${CONTROL} ${controlsClass}`}
                            aria-label="Next"
                        >
                            <IconChevronRight className="h-5 w-5 md:h-6 md:w-6" />
                        </button>
                    </>
                )}

                {/* Media content — absolutely positioned to fit between top bar and thumbnails */}
                <div
                    ref={mediaContainerRef}
                    className="absolute inset-x-0 z-10 flex items-center justify-center px-3 md:px-24"
                    style={{ top: 56, bottom: bottomInset }}
                    onPointerDown={handleMediaPointerDown}
                    onPointerMove={handleMediaPointerMove}
                    onPointerUp={handleMediaPointerEnd}
                    onPointerCancel={handleMediaPointerEnd}
                >
                    <div
                        ref={viewportRef}
                        className="relative h-full w-full overflow-hidden"
                        data-medialightbox-viewport
                        style={{ touchAction: 'pan-y' }}
                    >
                        {mediaSlides.map(({ item, slotId, position, active, name }) => (
                            <div
                                key={slotId}
                                className={`absolute inset-0 ${active ? '' : 'pointer-events-none'}`}
                                data-medialightbox-slide={name}
                                // Off-screen neighbours stay mounted (and decoded) for a seamless swipe,
                                // but are out of the tab order and the accessibility tree.
                                inert={!active}
                                style={{
                                    transform: `translate3d(calc(${position} + var(--media-drag-offset, 0px)), 0, 0)`,
                                    transition: slideTransition,
                                    willChange: phase === 'idle' ? 'auto' : 'transform',
                                    contain: 'layout paint',
                                }}
                            >
                                <MediaPreview
                                    item={item}
                                    mode="immersive"
                                    fit="contain"
                                    controls={active}
                                    interactive={active}
                                    preload={active ? 'metadata' : 'none'}
                                    zoomStart={zoomStart}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* ── The words, in the dark under the picture ─────────── */}
            {captionHeight > 0 && (
                <div
                    key={currentItem.id}
                    className="pointer-events-none absolute inset-x-0 z-20 flex animate-in fade-in-0 items-center justify-center px-6 duration-slow"
                    style={{ bottom: stripHeight, height: captionHeight }}
                >
                    <p className="line-clamp-2 max-w-[72ch] text-pretty text-center text-sm leading-snug text-white/70">
                        {currentItem.title && <span className="font-medium text-white">{currentItem.title}</span>}
                        {currentItem.title && currentItem.caption && currentItem.caption !== currentItem.title && '. '}
                        {currentItem.caption !== currentItem.title && currentItem.caption}
                    </p>
                </div>
            )}

            {/* ── The rest of the set, on one line that follows you ──── */}
            {hasMultiple && (
                <div
                    className={`absolute inset-x-0 bottom-0 z-30 flex items-start justify-center px-4 transition-opacity duration-normal md:px-6 ${controlsClass}`}
                    style={{ height: stripHeight }}
                >
                    <div
                        ref={thumbnailStripRef}
                        className="relative flex max-w-full gap-[var(--strip-gap)] overflow-x-auto pb-2.5 [--strip-gap:0.375rem] [--strip-thumb:3rem] [scrollbar-width:none] md:[--strip-gap:0.5rem] md:[--strip-thumb:3.5rem]"
                    >
                        {items.map((item, index) => {
                            const isActive = index === activeIndex;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (isBusy) return;
                                        onSelectIndex(index);
                                    }}
                                    disabled={isBusy}
                                    aria-current={isActive ? 'true' : undefined}
                                    className={`h-[var(--strip-thumb)] w-[var(--strip-thumb)] shrink-0 overflow-hidden transition-opacity duration-normal focus-visible:opacity-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
                                        isActive ? 'opacity-100' : 'opacity-45 hover:opacity-90'
                                    }`}
                                    style={{ borderRadius: 'var(--lb-thumb-radius, 0.375rem)' }}
                                    aria-label={`View image ${index + 1}`}
                                >
                                    <MediaPreview item={item} mode="thumb" className="!rounded-none" />
                                </button>
                            );
                        })}
                        {/* Last, so the strip's children stay in step with the items */}
                        <span
                            aria-hidden="true"
                            className="absolute bottom-0 left-0 h-0.5 w-[var(--strip-thumb)] rounded-full bg-white"
                            style={{
                                transform: `translateX(calc(${activeIndex} * (var(--strip-thumb) + var(--strip-gap))))`,
                                transition: reducedMotion ? 'none' : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
                            }}
                        />
                    </div>
                </div>
            )}
        </LightboxDialog>
    );
}
