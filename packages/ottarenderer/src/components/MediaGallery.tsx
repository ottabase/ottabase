import { type MediaKind, type MediaViewerItem } from '@ottabase/medialibrary';
import { MediaPreview, useMediaLightboxRegistration } from '@ottabase/medialibrary/react';
import type { FileSource } from '@ottabase/utils/media';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IMAGE_SIZES, safeSource, sourceId, viewerUrls } from '../media';
import { Icon } from '../parts';
import type { BlockRenderer } from '../types';

export type MediaGalleryLayoutPreset = 'grid-balanced' | 'grid-featured' | 'masonry' | 'filmstrip' | 'mosaic';

export interface MediaGalleryItem {
    id?: string;
    /** A stored file (its size reserves layout space), or an outside address */
    media: FileSource;
    title?: string;
    caption?: string;
    alt?: string;
    mimeType?: string;
    mediaKind?: MediaKind;
}

export interface MediaGalleryData {
    items?: MediaGalleryItem[];
    title?: string;
    caption?: string;
    layout?: MediaGalleryLayoutPreset;
}

/** A gallery item as the viewer takes it, or null when its source is not safe to show. */
const normalizeItem = (item: MediaGalleryItem): MediaViewerItem | null => {
    const source = safeSource(item?.media);
    if (!source) return null;
    const urls = viewerUrls(source, item.mediaKind || (item.mimeType?.startsWith('video/') ? 'video' : 'image'));
    const title = item.title || urls.url.substring(urls.url.lastIndexOf('/') + 1);

    return {
        id: item.id || sourceId(source),
        ...urls,
        title,
        originalName: title,
        altText: item.alt || title,
        caption: item.caption || null,
        mimeType: item.mimeType || null,
        mediaKind: item.mediaKind || 'other',
    };
};

/** How many pictures go in each row, so that no row is a lone leftover beside a hole. */
function rowsOf(count: number, layout: MediaGalleryLayoutPreset): number[] {
    if (count <= 3) return [count];
    // Four with a lead: the lead across the top, the other three under it
    if (count === 4 && layout === 'grid-featured') return [1, 3];
    const wanted = (row: number) => {
        if (layout === 'grid-featured') return row === 0 ? 3 : 4;
        if (layout === 'mosaic') return row % 2 === 0 ? 2 : 3;
        return 3;
    };
    const rows: number[] = [];
    let left = count;
    while (left > 0) {
        let take = Math.min(left, wanted(rows.length));
        // One would be left on its own: leave it a neighbour, or take it in
        if (left - take === 1) take += take > 2 ? -1 : 1;
        rows.push(take);
        left -= take;
    }
    return rows;
}

/** Each picture's width in twelfths. Every row adds up to twelve. */
export function gallerySpans(count: number, layout: MediaGalleryLayoutPreset): number[] {
    const mixed = layout === 'mosaic' || layout === 'grid-featured';
    let pairs = 0;
    return rowsOf(count, layout).flatMap((size, row) => {
        if (size === 1) return [12];
        // Wide and narrow, then narrow and wide
        if (size === 2) return mixed ? (pairs++ % 2 === 0 ? [8, 4] : [4, 8]) : [6, 6];
        if (size === 3) return mixed && row === 0 ? [6, 3, 3] : [4, 4, 4];
        return [3, 3, 3, 3];
    });
}

/** On a phone: pairs, and with an odd number the first picture takes a row to itself. */
const phoneSpan = (count: number, index: number) => (count % 2 === 1 && index === 0 ? 12 : 6);

const FILL =
    '!border-0 !rounded-none h-full w-full [&_img]:!my-0 [&_img]:!h-full [&_img]:!w-full [&_img]:!object-cover [&_img]:block [&_video]:!my-0 [&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover [&_video]:block';
const NATURAL =
    '!border-0 !rounded-none w-full [&_img]:!my-0 [&_img]:!h-auto [&_img]:!w-full [&_img]:block [&_video]:!my-0 [&_video]:!h-auto [&_video]:!w-full [&_video]:block';

function Tile({
    item,
    index,
    natural = false,
    style,
}: {
    item: MediaViewerItem;
    index: number;
    /** The picture's own height (masonry), rather than its frame's */
    natural?: boolean;
    style?: CSSProperties;
}) {
    const { open, isEnabled } = useMediaLightboxRegistration(`media-gallery-${item.id || index}`, item);
    const inside = (
        <>
            <MediaPreview
                item={item}
                mode="tile"
                sizes={IMAGE_SIZES.galleryTile}
                className={natural ? NATURAL : FILL}
                fit="cover"
                controls={false}
            />
            {item.caption && <span className="otta-gallery__note">{item.caption}</span>}
        </>
    );
    return (
        <div className="otta-gallery__tile" style={style}>
            {isEnabled ? (
                <button
                    type="button"
                    className="otta-gallery__open"
                    aria-label={`Open ${item.caption || item.altText || `picture ${index + 1}`}`}
                    onClick={() => open()}
                >
                    {inside}
                </button>
            ) : (
                <div className="otta-gallery__open">{inside}</div>
            )}
        </div>
    );
}

/** One row pulled sideways, with a line under it that says how far along you are. */
function Filmstrip({ label, children }: { label: string; children: ReactNode }) {
    const strip = useRef<HTMLDivElement>(null);
    const [place, setPlace] = useState({ at: 0, share: 1 });

    const measure = useCallback(() => {
        const el = strip.current;
        if (!el || !el.scrollWidth) return;
        const room = el.scrollWidth - el.clientWidth;
        setPlace({ at: room > 0 ? Math.min(1, el.scrollLeft / room) : 0, share: el.clientWidth / el.scrollWidth });
    }, []);

    useEffect(() => {
        measure();
        const el = strip.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const sizes = new ResizeObserver(measure);
        sizes.observe(el);
        return () => sizes.disconnect();
    }, [measure]);

    const pull = (direction: 1 | -1) => {
        const el = strip.current;
        if (!el) return;
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
    };

    return (
        <>
            <div
                ref={strip}
                className="otta-gallery__strip grid grid-flow-col auto-cols-max gap-2 overflow-x-auto"
                tabIndex={0}
                role="group"
                aria-label={label}
                onScroll={measure}
            >
                {children}
            </div>
            {place.share < 0.995 && (
                <div
                    className="otta-gallery__reel"
                    style={{ '--otta-at': place.at, '--otta-share': place.share } as CSSProperties}
                >
                    <span className="otta-gallery__track" aria-hidden="true" />
                    <button
                        type="button"
                        className="otta-gallery__step"
                        aria-label="Back along the strip"
                        disabled={place.at <= 0.005}
                        onClick={() => pull(-1)}
                    >
                        <Icon>
                            <path d="M19 12H5M11 6l-6 6 6 6" />
                        </Icon>
                    </button>
                    <button
                        type="button"
                        className="otta-gallery__step"
                        aria-label="Further along the strip"
                        disabled={place.at >= 0.995}
                        onClick={() => pull(1)}
                    >
                        <Icon>
                            <path d="M5 12h14M13 6l6 6-6 6" />
                        </Icon>
                    </button>
                </div>
            )}
        </>
    );
}

const MediaGallery: BlockRenderer<MediaGalleryData> = ({ data, className = '' }) => {
    const items = (data?.items || []).map(normalizeItem).filter((item): item is MediaViewerItem => item !== null);
    if (items.length === 0) return null;

    const layout = data.layout || 'grid-balanced';
    const spans = gallerySpans(items.length, layout);
    const key = (item: MediaViewerItem, index: number) => `${item.id}-${index}`;

    return (
        <figure className={`${className} otta-gallery not-prose`} data-layout={layout}>
            {data.title && <p className="otta-gallery__title">{data.title}</p>}

            {layout === 'filmstrip' ? (
                <Filmstrip label={data.title || data.caption || 'Pictures'}>
                    {items.map((item, index) => (
                        <Tile
                            key={key(item, index)}
                            item={item}
                            index={index}
                            // Frames of one height, each as wide as its picture is
                            style={{
                                height: 'clamp(12rem, 46vw, 20rem)',
                                aspectRatio: item.width && item.height ? `${item.width} / ${item.height}` : '3 / 2',
                                maxWidth: '84vw',
                                scrollSnapAlign: 'start',
                            }}
                        />
                    ))}
                </Filmstrip>
            ) : layout === 'masonry' ? (
                <div className="otta-gallery__columns">
                    {items.map((item, index) => (
                        <Tile key={key(item, index)} item={item} index={index} natural />
                    ))}
                </div>
            ) : (
                <div className="otta-gallery__rows" data-count={items.length}>
                    {items.map((item, index) => (
                        <Tile
                            key={key(item, index)}
                            item={item}
                            index={index}
                            style={
                                {
                                    '--otta-span': spans[index],
                                    '--otta-span-sm': phoneSpan(items.length, index),
                                } as CSSProperties
                            }
                        />
                    ))}
                </div>
            )}

            {data.caption && <figcaption className="otta-caption">{data.caption}</figcaption>}
        </figure>
    );
};

export default MediaGallery;
