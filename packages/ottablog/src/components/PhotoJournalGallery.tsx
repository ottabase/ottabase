import { useMediaLightboxRegistration } from '@ottabase/medialibrary/react';
import { fileUrl } from '@ottabase/utils/media';
import { safeImageProps } from '@ottabase/utils/sanitize';
import type { CSSProperties } from 'react';
import type { PhotoJournalItem } from '../types';
import type { BlogPostData, PhotoJournalRendererProps } from './blog-renderer-types';
import { BlurbText } from './BlurbText';
import { Byline, readableDate } from './pieces';

export interface PhotoJournalGalleryProps {
    post: BlogPostData;
    props: PhotoJournalRendererProps;
    tone?: 'editorial' | 'minimal';
}

const photographs = (count: number) => `${count} ${count === 1 ? 'photograph' : 'photographs'}`;

/**
 * A photograph's own shape, width over height. One without a stored size alternates between upright and wide, so an
 * album of outside addresses still has a rhythm. Extremes are held in: a panorama or a phone screenshot is cropped
 * a little rather than allowed to flatten its row.
 */
export function photoRatio(item: PhotoJournalItem, index: number): number {
    const { width, height } = typeof item.image === 'string' ? {} : item.image;
    if (!width || !height) return index % 3 === 0 ? 4 / 3 : 3 / 4;
    return Math.round(Math.min(2.4, Math.max(0.6, width / height)) * 1000) / 1000;
}

/** The shape a row aims for: two landscapes, or a landscape between two portraits. */
const ROW_SHAPE = 2.7;
const ROW_LIMIT = 4;

/**
 * Splits an album into rows, in order, so that every row comes out as close to one height as its photographs allow.
 * In a row each photograph is as wide as its shape asks for, so all of them end at the same line, whole, with no gap
 * beside or under any. Returns how many photographs each row takes.
 */
export function journalRows(ratios: number[]): number[] {
    // best[i]: the cheapest way to lay out the first i photographs, and the size of its last row
    const best: { cost: number; take: number }[] = [{ cost: 0, take: 0 }];
    for (let end = 1; end <= ratios.length; end++) {
        let shape = 0;
        let choice = { cost: Infinity, take: 1 };
        for (let take = 1; take <= Math.min(ROW_LIMIT, end); take++) {
            shape += ratios[end - take]!;
            const cost = best[end - take]!.cost + (shape - ROW_SHAPE) ** 2;
            // On a tie the longer row goes last, so an odd photograph opens the journal instead of trailing it
            if (cost <= choice.cost + 1e-6) choice = { cost, take };
        }
        best.push(choice);
    }
    const rows: number[] = [];
    for (let end = ratios.length; end > 0; end -= best[end]!.take) rows.unshift(best[end]!.take);
    return rows;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const vars = (values: Record<string, number>) => values as CSSProperties;

/** A frame's `sizes`: its share of the journal's 72rem, and on a phone the line or half of it. */
const frameSizes = (share: number, tall: boolean) =>
    `(min-width: 72rem) ${Math.round(share * 72)}rem, (min-width: 40rem) ${Math.round(share * 100)}vw, ${tall ? 50 : 100}vw`;

function formatPhotoDate(value: Date | string | number): string {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

/** The lightbox's view of a photograph: the original to zoom into, the renditions to choose from. */
function photoViewerItem(item: PhotoJournalItem) {
    const sources = safeImageProps(item.image, '100vw');
    if (!sources) return null;
    const stored = typeof item.image !== 'string';
    return {
        id: item.id,
        url: stored ? fileUrl(item.image) : sources.src,
        srcSet: sources.srcSet ?? null,
        previewUrl: stored ? fileUrl(item.image, 'card') : null,
        thumbnailUrl: stored ? fileUrl(item.image, 'thumb') : null,
        title: item.title || null,
        originalName: item.title || null,
        altText: item.alt || null,
        caption: item.caption || null,
        mediaKind: 'image' as const,
        width: sources.width ?? null,
        height: sources.height ?? null,
        createdAt: item.takenAt || null,
    };
}

/** One photograph on the journal's page: the print, its number, and what was written on the back. */
function Frame({
    item,
    index,
    ratio,
    share,
    postId,
}: {
    item: PhotoJournalItem;
    index: number;
    ratio: number;
    share: number;
    postId: string;
}) {
    const viewerItem = photoViewerItem(item);
    const tall = ratio < 1;
    const sources = safeImageProps(item.image, frameSizes(share, tall));
    const takenAt = readableDate(item.takenAt || null, formatPhotoDate);
    const { open, isEnabled } = useMediaLightboxRegistration(`photo-journal-${postId}-${item.id}`, viewerItem);
    if (!viewerItem || !sources) return null;

    const print = (
        <img
            {...sources}
            alt={item.alt || item.caption || item.title || ''}
            loading={index < 2 ? 'eager' : 'lazy'}
            decoding="async"
        />
    );
    return (
        <figure className="blog-frame" style={vars({ '--r': ratio })} data-tall={tall || undefined}>
            {isEnabled ? (
                <button
                    type="button"
                    className="blog-frame__print"
                    onClick={() => open()}
                    aria-label={`Open photograph ${index + 1}${item.caption ? `: ${item.caption}` : ''}`}
                >
                    {print}
                </button>
            ) : (
                <div className="blog-frame__print">{print}</div>
            )}
            {(item.caption || item.location || takenAt) && (
                <figcaption>
                    <span className="blog-frame__number">{index + 1}</span>
                    {item.caption && <span className="blog-frame__caption">{item.caption}</span>}
                    {(item.location || takenAt) && (
                        <span className="blog-byline blog-byline--sm">
                            {item.location && <span>{item.location}</span>}
                            {takenAt && <time dateTime={takenAt.iso}>{takenAt.label}</time>}
                        </span>
                    )}
                </figcaption>
            )}
        </figure>
    );
}

/** A journal in a list: as many of its first photographs as make one strip, and how many more there are. */
function Strip({ post, props }: Pick<PhotoJournalGalleryProps, 'post' | 'props'>) {
    const album = post.photoAlbum ?? [];
    const all = album
        .map((item, index) => ({ item, ratio: photoRatio(item, index), source: safeImageProps(item.image, '100vw') }))
        .filter((frame) => frame.source);
    if (all.length === 0) return null;

    let count = 1;
    while (count < Math.min(all.length, 5) && sum(all.slice(0, count + 1).map((frame) => frame.ratio)) <= 3.6) count++;
    count = Math.max(count, Math.min(2, all.length));
    const frames = all.slice(0, count);
    const shape = sum(frames.map((frame) => frame.ratio));
    const phoneShape = sum(frames.slice(0, 2).map((frame) => frame.ratio));
    const hidden = album.length - count;

    return (
        <div className="blog-strip">
            <div
                className="blog-strip__film"
                style={vars({
                    '--strip': Math.min(3.6, Math.max(1.9, shape)),
                    '--strip-sm': Math.min(2.2, Math.max(1.3, phoneShape)),
                })}
            >
                {frames.map(({ item, ratio }, index) => (
                    <div
                        key={item.id}
                        className="blog-strip__frame"
                        style={vars({ '--r': ratio })}
                        data-wide-only={index > 1 || undefined}
                    >
                        <img
                            {...safeImageProps(
                                item.image,
                                `(min-width: 40rem) ${Math.round((ratio / shape) * 100)}vw, 60vw`,
                            )}
                            alt={item.alt || ''}
                            loading="lazy"
                            decoding="async"
                        />
                        {hidden > 0 && index === count - 1 && (
                            <span className="blog-strip__more" aria-hidden="true">
                                {`+${hidden}`}
                            </span>
                        )}
                    </div>
                ))}
            </div>
            <h2 className="blog-strip__title">
                <span>{post.title}</span>
            </h2>
            {post.photoNote && <p className="blog-strip__note">{post.photoNote}</p>}
            {props.showMetadata !== false && (
                <Byline post={post} props={props} compact>
                    <span>{photographs(album.length)}</span>
                </Byline>
            )}
        </div>
    );
}

/** Shared photo-journal visual language used by built-in themes. */
export function PhotoJournalGallery({ post, props, tone = 'editorial' }: PhotoJournalGalleryProps) {
    if (props.variant === 'timeline') return <Strip post={post} props={props} />;

    const photos = post.photoAlbum ?? [];
    const ratios = photos.map(photoRatio);
    let next = 0;
    const rows = journalRows(ratios).map((take) => {
        const start = next;
        next += take;
        return { start, end: next, shape: sum(ratios.slice(start, next)) };
    });

    /*
     * The same visibility contract every other renderer honours (BlogRendererProps declares these
     * for ALL content types, so a caller that turns the title off on an article expects the same
     * from a journal). Absent means shown: PhotoJournalRenderer forwards `...rest` without applying
     * ArticleBlogRenderer's defaults, so only an explicit `false` hides anything.
     *
     * The field note is NOT part of this. It reads like a standfirst but it is authored body copy —
     * the excerpt is DERIVED from it (createPhotoJournalExcerpt), not the other way round — so
     * `showExcerpt`, which defaults to false for articles, would silently delete content from every
     * existing caller. A shell that owns the chrome still owns only the chrome.
     */
    const showTitle = props.showTitle !== false;
    const showMetadata = props.showMetadata !== false;

    return (
        <div className={`blog-journal${tone === 'minimal' ? ' blog-journal--minimal' : ''}`}>
            {(showTitle || showMetadata || post.photoNote) && (
                <header className="blog-journal__head">
                    {showTitle && <h1 className="blog-journal__title">{post.title}</h1>}
                    {post.photoNote && <BlurbText text={post.photoNote} className="blog-journal__note" />}
                    {showMetadata && (
                        <Byline post={post} props={props}>
                            <span>{photographs(photos.length)}</span>
                        </Byline>
                    )}
                </header>
            )}

            <div className="blog-journal__rows">
                {rows.map((row) => (
                    <div key={row.start} className="blog-journal__row" style={vars({ '--row': row.shape })}>
                        {photos.slice(row.start, row.end).map((item, offset) => (
                            <Frame
                                key={item.id}
                                item={item}
                                index={row.start + offset}
                                ratio={ratios[row.start + offset]!}
                                share={ratios[row.start + offset]! / row.shape}
                                postId={post.id}
                            />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}
