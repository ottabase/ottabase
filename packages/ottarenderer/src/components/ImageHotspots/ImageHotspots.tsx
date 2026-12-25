import { useClickOutside } from '@ottabase/ui';
import type { FileSource } from '@ottabase/utils/media';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { useCallback, useId, useRef, useState, type CSSProperties } from 'react';
import { IMAGE_SIZES } from '../../media';
import type { BlockRenderer } from '../../types';

export interface HotspotItem {
    id: string;
    x: number;
    y: number;
    title: string;
    content: string;
}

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

export interface ImageHotspotsData {
    /** A stored file, or an outside address */
    image?: FileSource;
    alt?: string;
    caption?: string;
    hotspots?: HotspotItem[];
    /** Optional fixed height (e.g., '400px', '50vh') */
    height?: string;
    /** Image fit mode: 'contain' preserves aspect ratio, 'cover' fills container */
    imageFit?: 'contain' | 'cover';
    /** Image position when using cover fit */
    imagePosition?: ImagePosition;
}

/**
 * A picture with numbered points. Press a point, or its name under the picture, and a line leads from it to its
 * note. One note at a time; Escape, a press elsewhere, or the same point again puts it away.
 */
const ImageHotspots: BlockRenderer<ImageHotspotsData> = ({ data, className = '' }) => {
    const image = safeImageProps(data?.image, IMAGE_SIZES.column);
    const cover = data?.imageFit === 'cover';
    const spots = data?.hotspots ?? [];
    const base = useId();
    const [open, setOpen] = useState<number | null>(null);
    const stage = useRef<HTMLDivElement>(null);
    const figure = useRef<HTMLElement>(null);

    const close = useCallback(() => setOpen(null), []);
    const toggle = (index: number) => setOpen((current) => (current === index ? null : index));
    /* Listening only while a note is open */
    useClickOutside(figure, close, open !== null);

    if (!image) return null;

    const spot = open === null ? undefined : spots[open];
    const at = (item: HotspotItem) => ({ '--otta-x': item.x, '--otta-y': item.y }) as CSSProperties;
    // Below the point in the upper part of the picture, above it in the lower: the note stays by the picture
    const side = spot && spot.y > 52 ? 'above' : 'below';
    const nameOf = (item: HotspotItem, index: number) => item.title || `Point ${index + 1}`;

    return (
        <figure
            ref={figure}
            className={`${className} otta-hotspots not-prose`}
            onKeyDown={(event) => {
                if (event.key !== 'Escape' || open === null) return;
                event.stopPropagation();
                stage.current?.querySelectorAll<HTMLButtonElement>('.otta-hotspots__dot')[open]?.focus();
                close();
            }}
        >
            <div ref={stage} className="otta-hotspots__stage" data-open={spot ? '' : undefined}>
                <div
                    className="otta-hotspots__picture"
                    data-fit={cover ? 'cover' : 'contain'}
                    style={data?.height ? { height: data.height } : undefined}
                    onClick={close}
                >
                    <img
                        {...image}
                        alt={data?.alt || ''}
                        className="otta-hotspots__image"
                        style={cover ? { objectPosition: positionToCSS(data?.imagePosition) } : undefined}
                        draggable={false}
                    />
                </div>

                {spots.map((item, index) => (
                    <button
                        key={item.id || index}
                        type="button"
                        className="otta-hotspots__dot"
                        style={{ left: `${item.x}%`, top: `${item.y}%` }}
                        aria-expanded={open === index}
                        aria-controls={open === index ? `${base}-note` : undefined}
                        aria-label={`${index + 1}. ${nameOf(item, index)}`}
                        onClick={() => toggle(index)}
                    >
                        {index + 1}
                    </button>
                ))}

                {spot && (spot.title || spot.content) && (
                    <>
                        <span
                            key={`lead-${open}`}
                            className="otta-hotspots__lead"
                            data-side={side}
                            style={at(spot)}
                            aria-hidden="true"
                        />
                        <div
                            key={`note-${open}`}
                            id={`${base}-note`}
                            className="otta-hotspots__note"
                            data-side={side}
                            style={at(spot)}
                            role="status"
                        >
                            {spot.title && <strong className="otta-hotspots__title">{spot.title}</strong>}
                            {spot.content && <p className="otta-hotspots__text">{spot.content}</p>}
                        </div>
                    </>
                )}
            </div>

            {spots.length > 1 && (
                <ul className="otta-hotspots__key">
                    {spots.map((item, index) => (
                        <li key={item.id || index}>
                            <button type="button" aria-pressed={open === index} onClick={() => toggle(index)}>
                                <b>{index + 1}</b>
                                {nameOf(item, index)}
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {data?.caption && <figcaption className="otta-caption">{data.caption}</figcaption>}
        </figure>
    );
};

export default ImageHotspots;
