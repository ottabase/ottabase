/**
 * Images in block data are a `FileSource` (`@ottabase/utils/media`): a stored file, whose URLs are
 * built here at render time, or an outside address kept as typed, which still goes through
 * `safeUrl`. Anything else (an object that is not a well-formed `StoredFile`, an unsafe string)
 * renders nothing.
 */
import {
    fileIdFromKey,
    fileUrl,
    imageSources,
    isStoredFile,
    type FileSource,
    type FileVariant,
} from '@ottabase/utils/media';
import { safeUrl } from './inline';

/** `sizes` for each layout, read off styles.css (the host's column is at most 48rem). */
export const IMAGE_SIZES = {
    /** A plain image: the figure caps at the text's measure, 38rem */
    image: '(min-width: 38rem) 38rem, 100vw',
    /** The full reading column: featured image, before/after, hotspots, review header */
    column: '(min-width: 48rem) 48rem, 100vw',
    /** A stretched image breaks out of the column */
    bleed: '100vw',
    /** A gallery tile: half a phone, at most two thirds of the column */
    galleryTile: '(min-width: 48rem) 32rem, (min-width: 40rem) 67vw, 50vw',
} as const;

/** The source when it is safe to show: a valid stored file, or a sanitized outside address. */
export function safeSource(value: unknown): FileSource | null {
    if (typeof value === 'string') return safeUrl(value);
    return isStoredFile(value) ? value : null;
}

/** One URL for a source: a rendition for a small slot, the original by default. Empty when unsafe. */
export function imageUrl(value: unknown, variant?: FileVariant): string {
    return fileUrl(safeSource(value), variant);
}

/** A stable identity: the file id for a stored file, the address for an outside one. */
export function sourceId(source: FileSource): string {
    return typeof source === 'string' ? source : (fileIdFromKey(source.key) ?? source.key);
}

/** Where a film's first frame is: most files open on black, a moment later there is a picture. */
export const firstFrame = (url: string) => (url.includes('#') ? url : `${url}#t=0.1`);

/**
 * The URLs a lightbox item needs: the original to zoom, renditions for the strip and the stage. Only a picture is
 * its own stand-in. A film or a document without renditions has no still, and says so: given its own file as a
 * poster, a player shows an empty strip.
 */
export function viewerUrls(source: FileSource, kind: string = 'image') {
    const hasStill = kind === 'image' || (typeof source !== 'string' && Boolean(source.variants?.length));
    const original = fileUrl(source);
    return {
        url: original,
        thumbnailUrl: hasStill ? fileUrl(source, 'thumb') : null,
        previewUrl: hasStill ? fileUrl(source, 'card') : kind === 'video' ? firstFrame(original) : null,
        srcSet: imageSources(source).srcSet ?? null,
        width: typeof source === 'string' ? null : (source.width ?? null),
        height: typeof source === 'string' ? null : (source.height ?? null),
    };
}
