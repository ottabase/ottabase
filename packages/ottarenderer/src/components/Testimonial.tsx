import type { FileSource } from '@ottabase/utils/media';
import { safeImageProps, sanitizeJsonForScript, sanitizeUrl } from '@ottabase/utils/sanitize';
import type { ReactNode } from 'react';
import { useLinkRel } from '../inline';
import { imageUrl } from '../media';
import { Icon, Star } from '../parts';
import type { BlockRenderer } from '../types';

export type TestimonialVariant = 'card' | 'minimal' | 'featured' | 'quote-bubble' | 'side-by-side';

export interface TestimonialData {
    quote?: string;
    authorName?: string;
    authorRole?: string;
    authorCompany?: string;
    /** A stored file, or an outside address */
    authorAvatar?: FileSource;
    /** A stored file, or an outside address */
    companyLogo?: FileSource;
    rating?: number;
    variant?: TestimonialVariant;
    /** URL to link the author name to */
    sourceUrl?: string;
    /** Whether to show a "Verified" badge next to author name */
    verified?: boolean;
}

/** Renders 0-5 filled / empty stars */
function StarRating({ rating }: { rating: number }) {
    const clamped = Math.min(5, Math.max(0, Math.round(rating)));
    return (
        <div className="otta-testimonial-stars" aria-label={`Rated ${clamped} out of 5`} role="img">
            {Array.from({ length: 5 }, (_, i) => (
                <Star
                    key={i}
                    fill={i < clamped ? 'full' : 'empty'}
                    className={i < clamped ? 'otta-testimonial-star--filled' : 'otta-testimonial-star--empty'}
                />
            ))}
        </div>
    );
}

/** Who said it: portrait, name (a link when there is a source), and what they do. */
function Author({
    name,
    role,
    company,
    avatar,
    sourceUrl,
    verified,
}: {
    name: string;
    role?: string;
    company?: string;
    avatar?: string;
    sourceUrl?: string;
    verified: boolean;
}) {
    const linkRel = useLinkRel();
    return (
        <div className="otta-testimonial-author">
            {avatar && (
                <img
                    src={avatar}
                    alt={name}
                    className="otta-testimonial-avatar"
                    width={44}
                    height={44}
                    loading="lazy"
                />
            )}
            <div className="otta-testimonial-meta">
                <span className="otta-testimonial-who">
                    {sourceUrl ? (
                        <a
                            href={sanitizeUrl(sourceUrl)}
                            target="_blank"
                            rel={linkRel(true)}
                            className="otta-testimonial-name"
                        >
                            {name}
                        </a>
                    ) : (
                        <span className="otta-testimonial-name">{name}</span>
                    )}
                    {verified && (
                        <span className="otta-testimonial-verified">
                            <Icon>
                                <circle cx="12" cy="12" r="9.5" />
                                <path d="m8 12.5 2.8 2.8L16.2 9.5" />
                            </Icon>
                            Verified
                        </span>
                    )}
                </span>
                {(role || company) && (
                    <span className="otta-testimonial-sub">{[role, company].filter(Boolean).join(', ')}</span>
                )}
            </div>
        </div>
    );
}

/**
 * Something somebody said about you. Five settings of the same words:
 * - `card` (default): on a surface, rating first, the name under a hairline
 * - `minimal`: the words and a name, nothing else
 * - `featured`: a room of its own in the brand's deepest shade, set large
 * - `quote-bubble`: one line round the words and down to who said them
 * - `side-by-side`: who on the left, what on the right
 *
 * Emits `application/ld+json` Review structured data when a rating is given.
 */
const Testimonial: BlockRenderer<TestimonialData> = ({ data, className = '' }) => {
    const quote = data?.quote?.trim() ?? '';
    const authorName = data?.authorName?.trim() ?? '';
    const authorRole = data?.authorRole?.trim() || undefined;
    const authorCompany = data?.authorCompany?.trim() || undefined;
    // Small fixed slots: the avatar is at most 3.5rem (the thumb rendition), the logo 7.5rem wide.
    const authorAvatar = imageUrl(data?.authorAvatar, 'thumb') || undefined;
    const companyLogo = safeImageProps(data?.companyLogo, '7.5rem');
    const rating = typeof data?.rating === 'number' && data.rating > 0 ? data.rating : undefined;
    const variant = data?.variant ?? 'card';

    if (!quote || !authorName) {
        return null;
    }

    // Review structured data for Google rich results
    const structuredData = rating
        ? {
              '@context': 'https://schema.org',
              '@type': 'Review',
              reviewBody: quote,
              author: {
                  '@type': 'Person',
                  name: authorName,
                  jobTitle: authorRole,
              },
              reviewRating: {
                  '@type': 'Rating',
                  ratingValue: rating,
                  bestRating: 5,
              },
          }
        : null;

    const author = (
        <Author
            name={authorName}
            role={authorRole}
            company={authorCompany}
            avatar={authorAvatar}
            sourceUrl={data?.sourceUrl?.trim() || undefined}
            verified={data?.verified ?? false}
        />
    );
    const stars = rating && <StarRating rating={rating} />;
    const logo = companyLogo && (
        <img
            {...companyLogo}
            alt={authorCompany ? `${authorCompany} logo` : 'Company logo'}
            className="otta-testimonial-company-logo"
            loading="lazy"
        />
    );
    const words = (extra = '', tail?: ReactNode) => (
        <blockquote className={`otta-testimonial-quote${extra}`} itemProp="reviewBody">
            <p>{quote}</p>
            {tail}
        </blockquote>
    );

    const settings: Record<TestimonialVariant, { name: string; body: ReactNode }> = {
        card: {
            name: 'otta-testimonial-card',
            body: (
                <>
                    {stars}
                    {words()}
                    <figcaption>
                        {author}
                        {logo}
                    </figcaption>
                </>
            ),
        },
        minimal: {
            name: 'otta-testimonial-minimal',
            body: (
                <>
                    {words()}
                    <figcaption>{author}</figcaption>
                </>
            ),
        },
        featured: {
            name: 'otta-testimonial-featured',
            body: (
                <>
                    {words(' otta-testimonial-quote--large')}
                    <figcaption>
                        {author}
                        {(stars || logo) && (
                            <div className="otta-testimonial-featured-right">
                                {stars}
                                {logo}
                            </div>
                        )}
                    </figcaption>
                </>
            ),
        },
        'quote-bubble': {
            name: 'otta-testimonial-bubble',
            body: (
                <>
                    {words(
                        '',
                        <svg className="otta-testimonial-bubble__tail" viewBox="0 0 30 20" aria-hidden="true">
                            {/* The fill hides the bubble's own edge; the stroke carries it round the tail */}
                            <path stroke="none" d="M0 0H30C22 2 16 8 6 18.5 8 12 7 4 0 1.3z" />
                            <path fill="none" d="M0 1.2C7 4 8 12 6 18.5 16 8 22 2.4 30 1.2" />
                        </svg>,
                    )}
                    <figcaption>{author}</figcaption>
                </>
            ),
        },
        'side-by-side': {
            name: 'otta-testimonial-side',
            body: (
                <>
                    <div className="otta-testimonial-side-left">
                        {author}
                        {stars}
                    </div>
                    <div className="otta-testimonial-side-right">
                        {words()}
                        {logo}
                    </div>
                </>
            ),
        },
    };
    const setting = settings[variant];

    return (
        <>
            {structuredData && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: sanitizeJsonForScript(structuredData) }}
                />
            )}
            {setting && (
                <figure
                    className={`${className} not-prose otta-testimonial ${setting.name}`}
                    itemScope
                    itemType="https://schema.org/Review"
                >
                    {setting.body}
                </figure>
            )}
        </>
    );
};

export default Testimonial;
