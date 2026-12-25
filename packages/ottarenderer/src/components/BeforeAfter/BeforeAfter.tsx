import type { FileSource } from '@ottabase/utils/media';
import { safeImageProps } from '@ottabase/utils/sanitize';
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type CSSProperties,
    type KeyboardEvent,
    type PointerEvent,
} from 'react';
import { IMAGE_SIZES } from '../../media';
import { Icon } from '../../parts';
import type { BlockRenderer } from '../../types';

/** Image position presets (maps to CSS object-position) */
export type ImagePosition =
    | 'top-left'
    | 'top'
    | 'top-right'
    | 'left'
    | 'center'
    | 'right'
    | 'bottom-left'
    | 'bottom'
    | 'bottom-right';

/** Convert position preset to CSS object-position value */
function positionToCSS(pos: ImagePosition | undefined): string {
    if (!pos) return 'center center';
    const map: Record<ImagePosition, string> = {
        'top-left': 'left top',
        top: 'center top',
        'top-right': 'right top',
        left: 'left center',
        center: 'center center',
        right: 'right center',
        'bottom-left': 'left bottom',
        bottom: 'center bottom',
        'bottom-right': 'right bottom',
    };
    return map[pos] || 'center center';
}

export interface BeforeAfterData {
    /** The "before" image (left / top): a stored file, or an outside address */
    before?: FileSource;
    /** The "after" image (right / bottom) */
    after?: FileSource;
    /** Optional label. If null/empty, the label is not rendered. */
    beforeLabel?: string | null;
    /** Optional label. If null/empty, the label is not rendered. */
    afterLabel?: string | null;
    orientation?: 'horizontal' | 'vertical';
    sliderPosition?: number;
    caption?: string;
    /** Optional fixed height (e.g., '400px', '50vh') */
    height?: string;
    /** Image fit mode: 'contain' preserves aspect ratio, 'cover' fills container */
    imageFit?: 'contain' | 'cover';
    /** Position of before image when using cover fit */
    beforePosition?: ImagePosition;
    /** Position of after image when using cover fit */
    afterPosition?: ImagePosition;
}

const clamp = (value: number) => Math.max(0, Math.min(100, value));

/** Where a double-click takes the line: near one end to the middle, from the middle on to the far end. */
const nextStop = (at: number) => (at < 25 ? 50 : at < 75 ? 100 : 0);

/**
 * Two pictures of one place, and the line between them in the reader's hand.
 *
 * - Press anywhere: the line comes to you. Keep hold and it follows.
 * - Double-click steps it through the ends and the middle; a triple-click shows all of "after".
 * - From the keyboard: arrows move it 2% (10% with Shift), Home and End go to the ends.
 *
 * The first time it is on screen the line moves a little on its own, to say that it can.
 */
const BeforeAfter: BlockRenderer<BeforeAfterData> = ({ data, className = '' }) => {
    // Both layers span the reading column
    const before = safeImageProps(data?.before, IMAGE_SIZES.column);
    const after = safeImageProps(data?.after, IMAGE_SIZES.column);
    /* Labels: null or empty string means don't render */
    const beforeLabel = data?.beforeLabel || null;
    const afterLabel = data?.afterLabel || null;
    const vertical = data?.orientation === 'vertical';
    const rest = clamp(data?.sliderPosition ?? 50);
    const cover = data?.imageFit === 'cover';

    const [at, setAt] = useState(rest);
    const [dragging, setDragging] = useState(false);
    const stage = useRef<HTMLDivElement>(null);
    const touched = useRef(false);
    const clicks = useRef({ count: 0, from: rest, timer: 0 as unknown as ReturnType<typeof setTimeout> });

    const place = useCallback(
        (event: PointerEvent) => {
            const box = stage.current?.getBoundingClientRect();
            if (!box?.width || !box.height) return;
            setAt(
                clamp(
                    vertical
                        ? ((event.clientY - box.top) / box.height) * 100
                        : ((event.clientX - box.left) / box.width) * 100,
                ),
            );
        },
        [vertical],
    );

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        touched.current = true;
        const seen = clicks.current;
        if (seen.count === 0) seen.from = at;
        seen.count += 1;
        clearTimeout(seen.timer);
        seen.timer = setTimeout(() => {
            seen.count = 0;
        }, 320);
        if (seen.count === 2) return setAt(nextStop(seen.from));
        if (seen.count >= 3) return setAt(0);
        place(event);
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
        setDragging(true);
        place(event);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const step = event.shiftKey ? 10 : 2;
        const moves: Record<string, number> = {
            ArrowLeft: at - step,
            ArrowUp: at - step,
            ArrowRight: at + step,
            ArrowDown: at + step,
            PageUp: at - 10,
            PageDown: at + 10,
            Home: 0,
            End: 100,
        };
        const next = moves[event.key];
        if (next === undefined) return;
        event.preventDefault();
        touched.current = true;
        setAt(clamp(next));
    };

    useEffect(() => {
        const el = stage.current;
        const seen = clicks.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const timers: ReturnType<typeof setTimeout>[] = [];
        const watch = new IntersectionObserver(
            ([entry]) => {
                if (!entry?.isIntersecting) return;
                watch.disconnect();
                const sway = (delay: number, offset: number) =>
                    timers.push(setTimeout(() => !touched.current && setAt(clamp(rest + offset)), delay));
                sway(450, 7);
                sway(800, -4);
                sway(1150, 0);
            },
            { threshold: 0.6 },
        );
        watch.observe(el);
        return () => {
            watch.disconnect();
            timers.forEach(clearTimeout);
            clearTimeout(seen.timer);
        };
    }, [rest]);

    if (!before && !after) return null;

    const shown = Math.round(at);
    return (
        <figure className={`${className} otta-compare not-prose`}>
            <div
                ref={stage}
                className="otta-compare__stage"
                data-orientation={vertical ? 'vertical' : 'horizontal'}
                data-fit={cover ? 'cover' : 'contain'}
                data-dragging={dragging || undefined}
                style={{ '--otta-at': at, height: data?.height || undefined } as CSSProperties}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
            >
                {/* After: the whole picture, underneath */}
                {after && (
                    <img
                        {...after}
                        alt={afterLabel || 'After'}
                        className="otta-compare__after"
                        style={cover ? { objectPosition: positionToCSS(data?.afterPosition) } : undefined}
                        draggable={false}
                    />
                )}

                {/* Before: over it, cut at the line */}
                {before && (
                    <div className="otta-compare__before">
                        <img
                            {...before}
                            alt={beforeLabel || 'Before'}
                            style={cover ? { objectPosition: positionToCSS(data?.beforePosition) } : undefined}
                            draggable={false}
                        />
                    </div>
                )}

                {beforeLabel && (
                    <span
                        className="otta-compare__label otta-compare__label--before"
                        data-hidden={at < 16 || undefined}
                    >
                        {beforeLabel}
                    </span>
                )}
                {afterLabel && (
                    <span className="otta-compare__label otta-compare__label--after" data-hidden={at > 84 || undefined}>
                        {afterLabel}
                    </span>
                )}

                <div className="otta-compare__line">
                    <div
                        className="otta-compare__grip"
                        role="slider"
                        tabIndex={0}
                        aria-label="Compare before and after"
                        aria-orientation={vertical ? 'vertical' : 'horizontal'}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={shown}
                        aria-valuetext={`${shown}% ${beforeLabel || 'before'}`}
                        onKeyDown={onKeyDown}
                    >
                        <Icon>
                            <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
                        </Icon>
                    </div>
                </div>
            </div>

            {data?.caption && <figcaption className="otta-caption">{data.caption}</figcaption>}
        </figure>
    );
};

export default BeforeAfter;
