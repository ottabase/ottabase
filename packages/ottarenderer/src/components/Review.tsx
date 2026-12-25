import type { FileSource } from '@ottabase/utils/media';
import { safeImageProps, sanitizeJsonForScript, sanitizeUrl } from '@ottabase/utils/sanitize';
import { useMemo } from 'react';
import { useLinkRel } from '../inline';
import { IMAGE_SIZES, imageUrl } from '../media';
import { Icon, Star, type StarFill } from '../parts';
import type { BlockRenderer } from '../types';

/** NOTE: Do not remove `not-prose` class from the component. It is used to prevent the component from being styled by the parent prose class.  */

export interface ReviewData {
    /** A stored file, or an outside address */
    image?: FileSource;
    title?: string;
    content?: string;
    linkUrl?: string;
    linkLabel?: string;
    pros?: string[];
    cons?: string[];
    rating?: number;
    maxStars?: 5 | 10;
    allowHalfStars?: boolean;
    summary?: string;
    compact?: boolean;
}

/** Full up to the rating, one half where it lands between two, empty after it. */
export function starFills(rating: number, maxStars: number): StarFill[] {
    return Array.from({ length: maxStars }, (_, i) =>
        rating >= i + 1 ? 'full' : rating >= i + 0.5 ? 'half' : 'empty',
    );
}

/** The score: the number people look for, what it is out of, and the same thing as stars. */
function Score({ rating, maxStars }: { rating: number; maxStars: number }) {
    return (
        <div className="otta-review__score" itemProp="reviewRating" itemScope itemType="https://schema.org/Rating">
            <meta itemProp="ratingValue" content={String(rating)} />
            <meta itemProp="bestRating" content={String(maxStars)} />
            <span className="otta-review__number">{rating.toFixed(rating % 1 !== 0 ? 1 : 0)}</span>
            <span className="otta-review__of">out of {maxStars}</span>
            <div className="otta-review__stars" role="img" aria-label={`Rating: ${rating} out of ${maxStars} stars`}>
                {starFills(rating, maxStars).map((fill, i) => (
                    <Star key={i} fill={fill} />
                ))}
            </div>
        </div>
    );
}

function Side({ name, items }: { name: 'Pros' | 'Cons'; items: string[] }) {
    if (items.length === 0) return null;
    return (
        <div className={name === 'Pros' ? 'otta-review__pros' : 'otta-review__cons'}>
            <h4 className="otta-review__label">{name}</h4>
            <ul>
                {items.map((item, i) => (
                    <li key={i}>
                        <Icon strokeWidth="2.5">
                            <path d={name === 'Pros' ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
                        </Icon>
                        <span>{item}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** A verdict on one thing. Full: the score and the verdict, then the reasons. Compact: one row for a list of them. */
const Review: BlockRenderer<ReviewData> = ({ data, className = '' }) => {
    const linkRel = useLinkRel();
    const title = data?.title || '';
    const content = data?.content || '';
    // The header spans the column; the compact stamp is 6.5rem.
    const image = safeImageProps(data?.image, data?.compact ? '6.5rem' : IMAGE_SIZES.column);
    // Structured data takes the original: scrapers and rich results want one absolute URL.
    const imageLd = imageUrl(data?.image);
    const linkUrl = data?.linkUrl;
    const linkLabel = data?.linkLabel || 'Learn more';
    const pros = data?.pros?.filter((p) => p.trim()) || [];
    const cons = data?.cons?.filter((c) => c.trim()) || [];
    const rating = data?.rating ?? 0;
    const maxStars = data?.maxStars || 5;
    const summary = data?.summary;
    const compact = data?.compact ?? false;

    const structuredData = useMemo(() => {
        if (!title) return null;
        const schema: Record<string, any> = {
            '@context': 'https://schema.org',
            '@type': 'Review',
            name: title,
            reviewBody: content,
            itemReviewed: {
                '@type': 'Thing',
                name: title,
            },
        };
        if (rating > 0) {
            schema.reviewRating = {
                '@type': 'Rating',
                ratingValue: rating,
                bestRating: maxStars,
            };
        }
        if (imageLd) {
            schema.image = imageLd;
        }
        return schema;
    }, [title, content, rating, maxStars, imageLd]);

    if (!title) return null;

    const score = rating > 0 && <Score rating={rating} maxStars={maxStars} />;
    const linkProps = linkUrl && { href: sanitizeUrl(linkUrl), target: '_blank', rel: linkRel(true) };

    return (
        <>
            {structuredData && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: sanitizeJsonForScript(structuredData) }}
                />
            )}

            {compact ? (
                <div
                    className={`not-prose ${className} otta-review otta-review--compact`}
                    itemScope
                    itemType="https://schema.org/Review"
                >
                    {image && (
                        <img {...image} alt={title} className="otta-review__stamp" itemProp="image" loading="lazy" />
                    )}
                    <div className="otta-review__row">
                        <div className="otta-review__about">
                            <h3 className="otta-review__title" itemProp="name">
                                {linkProps ? <a {...linkProps}>{title}</a> : title}
                            </h3>
                            {content && <p className="otta-review__content">{content}</p>}
                            {summary && (
                                <p className="otta-review__verdict" itemProp="reviewBody">
                                    {summary}
                                </p>
                            )}
                        </div>
                        {score}
                    </div>
                </div>
            ) : (
                <div className={`not-prose ${className} otta-review`} itemScope itemType="https://schema.org/Review">
                    {image && (
                        <img {...image} alt={title} className="otta-review__image" itemProp="image" loading="lazy" />
                    )}
                    <div className="otta-review__body">
                        <div className="otta-review__head">
                            <h3 className="otta-review__title" itemProp="name">
                                {title}
                            </h3>
                            {score}
                        </div>
                        {summary && (
                            <div>
                                <h4 className="otta-review__label">Verdict</h4>
                                <p className="otta-review__verdict">{summary}</p>
                            </div>
                        )}
                        {content && (
                            <p className="otta-review__content" itemProp="reviewBody">
                                {content}
                            </p>
                        )}
                        {(pros.length > 0 || cons.length > 0) && (
                            <div className="otta-review__sides">
                                <Side name="Pros" items={pros} />
                                <Side name="Cons" items={cons} />
                            </div>
                        )}
                        {linkProps && (
                            <a {...linkProps} className="otta-media__action otta-review__link">
                                {linkLabel}
                                <Icon className="draw-line">
                                    <path d="M7 17 17 7M8.5 7H17v8.5" />
                                </Icon>
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* Noscript fallback */}
            <noscript>
                <div>
                    <h3>{title}</h3>
                    {content && <p>{content}</p>}
                    {rating > 0 && (
                        <p>
                            Rating: {rating}/{maxStars}
                        </p>
                    )}
                </div>
            </noscript>
        </>
    );
};

export default Review;
