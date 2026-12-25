import { safeUrl, useLinkRel } from '../inline';
import { Icon } from '../parts';
import type { BlockRenderer } from '../types';

/** @editorjs/link output: the URL plus whatever the preview endpoint returned */
export interface LinkPreviewData {
    link?: string;
    meta?: {
        title?: string;
        description?: string;
        site_name?: string;
        image?: { url?: string } | string;
    };
}

const hostOf = (url: string) => {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return url;
    }
};

/** A link preview card: title, description, the site it points at, and its picture. */
const LinkPreview: BlockRenderer<LinkPreviewData> = ({ data }) => {
    const linkRel = useLinkRel();
    const href = safeUrl(data?.link);
    if (!href) return null;
    const meta = data?.meta ?? {};
    const image = safeUrl(typeof meta.image === 'string' ? meta.image : meta.image?.url);
    const host = meta.site_name?.trim() || hostOf(href);
    return (
        <a className="otta-link-card" href={href} target="_blank" rel={linkRel(true)} data-has-image={!!image}>
            {image && (
                <span className="otta-link-card__image">
                    <img src={image} alt="" loading="lazy" />
                </span>
            )}
            <span className="otta-link-card__body">
                <span className="otta-link-card__title">
                    <span>{meta.title?.trim() || host}</span>
                </span>
                {meta.description?.trim() && (
                    <span className="otta-link-card__description">{meta.description.trim()}</span>
                )}
                <span className="otta-link-card__host">
                    {host}
                    <Icon>
                        <path d="M7 17 17 7M8.5 7H17v8.5" />
                    </Icon>
                </span>
            </span>
        </a>
    );
};

export default LinkPreview;
