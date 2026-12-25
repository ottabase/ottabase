import {
    IconArchive,
    IconExternalLink,
    IconFileDescription,
    IconFileMusic,
    IconPhoto,
    IconPlayerPlay,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import type { MediaViewerItem } from '../types';
import { getFileExtension, getMediaDisplayTitle, getMediaKindFromMimeType, getMediaPoster } from '../utils';
import { ZoomableImage, type ZoomStartGesture } from './ZoomableImage';

export interface MediaPreviewProps {
    item: Partial<MediaViewerItem> & {
        originalName?: string | null;
        storageKey?: string | null;
    };
    className?: string;
    mode?: 'tile' | 'detail' | 'lightbox' | 'thumb' | 'immersive';
    fit?: 'cover' | 'contain';
    controls?: boolean;
    muted?: boolean;
    /** Disable zoom/pan affordances for an inactive carousel neighbor. */
    interactive?: boolean;
    /** Media preload behavior. Inactive carousel neighbors should not fetch video metadata. */
    preload?: 'none' | 'metadata' | 'auto';
    /** Mouse gesture that toggles zoom in lightbox / immersive modes. Defaults to 'single'. */
    zoomStart?: ZoomStartGesture;
    /** How wide the image shows, for `srcSet`; defaults to a guess per mode. Pass it when the layout is known. */
    sizes?: string;
}

function getPlaceholderIcon(mediaKind: string) {
    switch (mediaKind) {
        case 'video':
            return IconPlayerPlay;
        case 'audio':
            return IconFileMusic;
        case 'document':
            return IconFileDescription;
        case 'archive':
            return IconArchive;
        default:
            return IconPhoto;
    }
}

/** How wide each mode shows an image, for the browser to pick a rendition from `srcSet`. */
const IMAGE_SIZES: Record<NonNullable<MediaPreviewProps['mode']>, string> = {
    thumb: '160px',
    tile: '(min-width: 640px) 320px, 50vw',
    detail: '(min-width: 1024px) 60vw, 100vw',
    lightbox: '100vw',
    immersive: '100vw',
};

function getShellClassName(mode: NonNullable<MediaPreviewProps['mode']>, className?: string): string {
    const modeClassName =
        mode === 'thumb'
            ? 'h-full w-full overflow-hidden rounded-md bg-muted'
            : mode === 'detail'
              ? 'h-full w-full overflow-hidden rounded-xl bg-muted'
              : mode === 'immersive'
                ? 'h-full w-full flex items-center justify-center overflow-hidden'
                : mode === 'lightbox'
                  ? 'h-full w-full overflow-hidden'
                  : 'h-full w-full overflow-hidden rounded-xl bg-muted';

    return [modeClassName, className].filter(Boolean).join(' ');
}

function getShellStyle(mode: NonNullable<MediaPreviewProps['mode']>): React.CSSProperties | undefined {
    if (mode !== 'lightbox' && mode !== 'immersive') return undefined;

    // `--radius` is the app's runtime theme token. Keep a package-safe fallback for consumers
    // that render the component without the app theme stylesheet.
    return { borderRadius: 'var(--radius, 0.75rem)' };
}

interface VideoPreviewProps {
    src: string;
    poster?: string;
    title: string;
    className: string;
    style?: React.CSSProperties;
    controls: boolean;
    muted: boolean;
    preload: NonNullable<MediaPreviewProps['preload']>;
    compact: boolean;
}

/** 74 seconds as 1:14. */
function formatDuration(seconds: number): string {
    const whole = Math.round(seconds);
    const minutes = Math.floor(whole / 60);
    const rest = String(whole % 60).padStart(2, '0');
    return minutes < 60
        ? `${minutes}:${rest}`
        : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`;
}

const wantsStillness = () =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/*
 * A video that cannot play (a codec the browser lacks, a host a content blocker or privacy setting stops,
 * a URL that answers with a page instead of a file) would show the browser's own error text, such as
 * Firefox's "No video with supported format and MIME type found". It shows its poster with a plain
 * message and a link to the file instead. The poster also stands in while the first frame loads.
 */
function VideoPreview({ src, poster, title, className, style, controls, muted, preload, compact }: VideoPreviewProps) {
    const [failed, setFailed] = useState(false);
    const [duration, setDuration] = useState<number | null>(null);
    const videoRef = useRef<HTMLVideoElement>(null);

    if (failed) {
        return (
            <div
                data-slot="media-video-unplayable"
                className={`relative flex h-full w-full items-center justify-center overflow-hidden ${className}`}
                style={style}
            >
                {poster ? (
                    <img
                        src={poster}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 h-full w-full object-cover opacity-40"
                    />
                ) : null}
                <div className="relative flex flex-col items-center gap-2 p-4 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm">
                        <IconPlayerPlay className="h-5 w-5" aria-hidden="true" />
                    </div>
                    {compact ? null : (
                        <>
                            <p className="max-w-[18rem] text-sm font-medium text-foreground">
                                This browser can&rsquo;t play {title}
                            </p>
                            <a
                                href={src}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            >
                                Open the file
                                <IconExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                        </>
                    )}
                </div>
            </div>
        );
    }

    // Without a poster the first frame is asked for by name: a media fragment makes the browser draw it before play
    const video = (
        <video
            ref={videoRef}
            src={poster ? src : `${src}#t=0.1`}
            poster={poster}
            className={`h-full w-full ${className}`}
            style={style}
            controls={controls}
            muted={muted}
            playsInline
            preload={preload}
            onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
            onError={() => setFailed(true)}
        />
    );
    if (controls) return video;

    // A tile: a still that says it is a film, and runs under the pointer
    return (
        <div
            className="relative h-full w-full"
            onPointerEnter={(event) => {
                if (event.pointerType !== 'mouse' || compact || wantsStillness()) return;
                // Browsers refuse to start a film now and then (data saver, a hidden tab): the still is enough
                void videoRef.current?.play()?.catch(() => undefined);
            }}
            onPointerLeave={() => {
                const film = videoRef.current;
                if (!film || film.paused) return;
                film.pause();
                film.currentTime = 0.1;
            }}
        >
            {video}
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex h-6 items-center gap-1 rounded-full bg-black/65 pl-1.5 pr-2 text-xs font-medium tabular-nums text-white">
                <IconPlayerPlay className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                {!compact && duration !== null && Number.isFinite(duration) ? formatDuration(duration) : null}
            </span>
        </div>
    );
}

/** A file with no picture of its own: a sheet with a turned corner and its kind of file written on it. */
function FileSheet({ extension, title, compact }: { extension: string; title: string; compact: boolean }) {
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-3 text-center">
            <span
                className={`relative grid aspect-[3/4] place-items-center bg-card dark:bg-input font-heading font-semibold uppercase tracking-[-0.02em] text-foreground shadow-md ${
                    compact ? 'h-10 text-[0.5625rem]' : 'h-[min(6.5rem,54%)] text-sm'
                }`}
                style={{ clipPath: 'polygon(0 0, 72% 0, 100% 21%, 100% 100%, 0 100%)', borderRadius: 4 }}
            >
                <span
                    aria-hidden="true"
                    className="absolute right-0 top-0 h-[21%] w-[28%] bg-secondary dark:bg-border"
                    style={{ clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }}
                />
                {extension}
            </span>
            {!compact && <p className="line-clamp-2 max-w-full break-words text-xs text-muted-foreground">{title}</p>}
        </div>
    );
}

export function MediaPreview({
    item,
    className,
    mode = 'tile',
    fit = 'cover',
    controls = false,
    muted = true,
    interactive = true,
    preload = 'metadata',
    zoomStart = 'single',
    sizes,
}: MediaPreviewProps) {
    const mediaKind = item.mediaKind ?? getMediaKindFromMimeType(item.mimeType, item.originalName);
    const previewUrl = item.previewUrl ?? item.url ?? '';
    const title = getMediaDisplayTitle({
        title: item.title ?? null,
        originalName: item.originalName ?? '',
        storageKey: item.storageKey ?? item.url ?? '',
    });
    const objectFitClassName = fit === 'contain' ? 'object-contain' : 'object-cover';
    const shellClassName = getShellClassName(mode, className);
    const shellStyle = getShellStyle(mode);

    if (mediaKind === 'image' && previewUrl) {
        // Use ZoomableImage in lightbox / immersive modes for zoom + pan support
        if (mode === 'lightbox' || mode === 'immersive') {
            // The original, or the rendition that fits the screen: never the card a tile shows.
            return (
                <div className={shellClassName} style={shellStyle}>
                    <ZoomableImage
                        src={item.url || previewUrl}
                        srcSet={item.srcSet ?? undefined}
                        sizes={IMAGE_SIZES[mode]}
                        alt={item.altText || title}
                        className="h-full w-full"
                        mode={mode}
                        zoomStart={zoomStart}
                        interactive={interactive}
                    />
                </div>
            );
        }

        // Tile / thumb / detail: lazy-load by default and emit intrinsic width/height
        // so the browser reserves layout space (CLS=0) even before the image decodes.
        const imgClassName = `h-full w-full ${objectFitClassName}`;
        const intrinsicWidth = typeof item.width === 'number' && item.width > 0 ? item.width : undefined;
        const intrinsicHeight = typeof item.height === 'number' && item.height > 0 ? item.height : undefined;
        return (
            <div className={shellClassName} style={shellStyle}>
                <img
                    src={previewUrl}
                    srcSet={item.srcSet ?? undefined}
                    sizes={item.srcSet ? (sizes ?? IMAGE_SIZES[mode]) : undefined}
                    alt={item.altText || title}
                    className={imgClassName}
                    width={intrinsicWidth}
                    height={intrinsicHeight}
                    loading="lazy"
                    decoding="async"
                />
            </div>
        );
    }

    if (mediaKind === 'video' && previewUrl) {
        return (
            <div className={shellClassName} style={shellStyle}>
                {/* keyed by source, so moving to another video forgets an earlier failure */}
                <VideoPreview
                    key={previewUrl}
                    src={previewUrl}
                    poster={getMediaPoster(item) ?? undefined}
                    title={title}
                    className={objectFitClassName}
                    style={shellStyle}
                    controls={controls || mode === 'detail' || mode === 'lightbox'}
                    muted={muted}
                    preload={preload}
                    compact={mode === 'thumb'}
                />
            </div>
        );
    }

    if (mediaKind === 'audio' && previewUrl && mode !== 'thumb' && mode !== 'tile') {
        return (
            <div className={`${shellClassName} flex flex-col items-center justify-center gap-4 p-4`} style={shellStyle}>
                <IconFileMusic className="h-8 w-8 text-muted-foreground" stroke={1.5} aria-hidden="true" />
                <audio src={previewUrl} controls className="w-full max-w-md" preload="metadata" />
            </div>
        );
    }

    // Documents (PDF included) show the placeholder card: files serve them as downloads
    // (`Content-Disposition: attachment`), because a browser PDF viewer cannot run under the
    // sandbox CSP every file is served with. An embedded frame would only start a download.
    const extension = getFileExtension(item.originalName);
    if (extension && extension.length <= 5 && mediaKind !== 'image' && mediaKind !== 'video') {
        return (
            <div className={shellClassName} style={shellStyle}>
                <FileSheet extension={extension} title={title} compact={mode === 'thumb'} />
            </div>
        );
    }

    const PlaceholderIcon = getPlaceholderIcon(mediaKind);
    return (
        <div
            className={`${shellClassName} flex flex-col items-center justify-center gap-3 p-4 text-center`}
            style={shellStyle}
        >
            <PlaceholderIcon className="h-7 w-7 text-muted-foreground" stroke={1.5} aria-hidden="true" />
            {mode !== 'thumb' && (
                <p className="line-clamp-2 max-w-full break-words text-xs text-muted-foreground">{title}</p>
            )}
        </div>
    );
}
