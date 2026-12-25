import type { MediaKind } from '@ottabase/medialibrary';
import { useMediaLightboxRegistration } from '@ottabase/medialibrary/react';
import type { FileSource } from '@ottabase/utils/media';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { useRef, useState, type CSSProperties } from 'react';
import { firstFrame, IMAGE_SIZES, safeSource, sourceId, viewerUrls } from '../media';
import { Icon } from '../parts';
import type { BlockRenderer } from '../types';

export interface MediaEmbedData {
    /** A stored file, or an outside address */
    media?: FileSource;
    title?: string;
    caption?: string;
    mimeType?: string;
    mediaKind?: string;
}

const KIND_NAMES: Record<string, string> = {
    pdf: 'PDF document',
    document: 'Document',
    archive: 'Archive',
    audio: 'Sound',
    video: 'Film',
};

/** "guide.pdf" → "pdf": what to write on the sheet. Nothing when the name does not say. */
function extensionOf(url: string): string {
    const name =
        url
            .replace(/[?#].*$/, '')
            .split('/')
            .pop() ?? '';
    const match = /\.([a-z0-9]{1,4})$/i.exec(name);
    return match ? match[1]!.toLowerCase() : '';
}

/** A film: its own first frame with its name on it. One press plays it, then the browser's controls take over. */
function Film({ url, poster, title, ratio }: { url: string; poster?: string; title: string; ratio?: string }) {
    const video = useRef<HTMLVideoElement>(null);
    const [started, setStarted] = useState(false);
    // A stored file knows its shape; an outside one tells us when its header arrives
    const [shape, setShape] = useState(ratio);
    return (
        <div
            className="otta-media__frame otta-media__frame--video"
            style={shape ? ({ '--otta-ratio': shape } as CSSProperties) : undefined}
        >
            <video
                ref={video}
                src={poster ? url : firstFrame(url)}
                poster={poster}
                title={title}
                preload="metadata"
                playsInline
                controls={started}
                onPlay={() => setStarted(true)}
                onLoadedMetadata={(event) => {
                    const { videoWidth, videoHeight } = event.currentTarget;
                    if (!ratio && videoWidth && videoHeight) setShape(`${videoWidth} / ${videoHeight}`);
                }}
            />
            {!started && (
                <button
                    type="button"
                    className="otta-media__play"
                    aria-label={`Play ${title}`}
                    onClick={() => {
                        setStarted(true);
                        const el = video.current;
                        if (!el) return;
                        el.currentTime = 0;
                        // The cover goes away under the pointer: the keyboard follows it to the player
                        el.focus();
                        void el.play()?.catch(() => undefined);
                    }}
                >
                    <span className="otta-media__play-label">
                        <span className="otta-media__play-button">
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M7 4.6c0-1.3 1.4-2 2.5-1.3l10.5 7.2c1 .7 1 2.1 0 2.8L9.5 20.7C8.4 21.4 7 20.7 7 19.4z" />
                            </svg>
                        </span>
                        <span className="otta-media__play-title">{title}</span>
                    </span>
                </button>
            )}
        </div>
    );
}

/**
 * Media that is not a picture. A film gets a screen, sound a strip with its name, and a file a row that says what
 * it is and downloads it: files are served as attachments, so there is nothing to show inside the page.
 */
const MediaEmbed: BlockRenderer<MediaEmbedData> = ({ data, className = '' }) => {
    const { title, caption, mimeType } = data ?? {};
    const kind = data?.mediaKind || 'other';
    const source = safeSource(data?.media);
    const id = source ? sourceId(source) : '';
    const urls = source ? viewerUrls(source, kind) : null;
    const name = title || (urls ? urls.url.substring(urls.url.lastIndexOf('/') + 1) : '');

    // Registered so the page's viewer can page through it. The registration keys on the item's JSON, so a fresh
    // object per render is fine.
    const item = urls && {
        id,
        ...urls,
        title: title || null,
        originalName: name,
        altText: title || null,
        caption: caption || null,
        mimeType: mimeType || null,
        mediaKind: kind as MediaKind,
    };
    const { open: openLightbox, isEnabled: hasLightbox } = useMediaLightboxRegistration(id, item);

    if (!item) return null;

    const image = kind === 'image' ? safeImageProps(source, IMAGE_SIZES.column) : null;
    const ratio = item.width && item.height ? `${item.width} / ${item.height}` : undefined;
    const extension = extensionOf(item.url);

    return (
        <figure className={`${className} otta-media not-prose`} data-kind={kind}>
            {kind === 'video' ? (
                <Film
                    url={item.url}
                    poster={item.thumbnailUrl ? item.previewUrl! : undefined}
                    title={name}
                    ratio={ratio}
                />
            ) : image ? (
                <div className="otta-media__frame">
                    <img {...image} alt={name} loading="lazy" decoding="async" className="otta-image__img" />
                </div>
            ) : kind === 'audio' ? (
                <div className="otta-media__sound">
                    <p className="otta-media__name">{name}</p>
                    <audio src={item.url} controls preload="metadata" aria-label={name} />
                </div>
            ) : (
                <div className="otta-media__file">
                    <span className="otta-media__sheet" aria-hidden="true">
                        <svg viewBox="0 0 44 54">
                            <path d="M5 1h24l14 14v34a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4z" />
                            <path d="M29 1v10a4 4 0 0 0 4 4h10" />
                        </svg>
                        <span>{extension}</span>
                    </span>
                    <div className="otta-media__about">
                        <p className="otta-media__name">{name}</p>
                        <span className="otta-media__kind">{KIND_NAMES[kind] ?? 'File'}</span>
                    </div>
                    <div className="otta-media__actions">
                        <a className="otta-media__action" href={item.url} download="" rel="noopener">
                            <Icon className="draw-line">
                                <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14" />
                            </Icon>
                            Download
                        </a>
                    </div>
                </div>
            )}
            {(caption || (hasLightbox && kind === 'video')) && (
                <figcaption className="otta-caption">
                    {caption}
                    {hasLightbox && kind === 'video' && (
                        <button type="button" className="otta-media__larger" onClick={() => openLightbox()}>
                            Open larger
                        </button>
                    )}
                </figcaption>
            )}
        </figure>
    );
};

export default MediaEmbed;
