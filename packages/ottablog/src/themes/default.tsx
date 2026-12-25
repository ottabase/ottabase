/**
 * @ottabase/ottablog - Default Theme
 *
 * The house style: one left axis from the title to the last footnote, a large set title, and pictures that pass the
 * words on both sides. Everything is drawn from the app's tokens, so a brand kit repaints it.
 */

import { OttaRenderer } from '@ottabase/ottarenderer';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { BlurbCard } from '../components/BlurbCard';
import { PhotoJournalGallery } from '../components/PhotoJournalGallery';
import { Byline, EntryRow } from '../components/pieces';
import type { EditorJSData } from '../types';
import type { Theme } from './types';

/** The hero may pass the 46rem article by 8rem on each side. Without that room the smaller figure still holds. */
const HERO_SIZES = '(min-width: 70rem) 62rem, calc(100vw - 2rem)';

export const defaultTheme: Theme = {
    metadata: {
        id: 'default',
        name: 'Default',
        description: 'Large titles, one clean column, and room for pictures. Follows your brand in light and dark.',
        version: '2.0.0',
    },
    config: {
        classes: {
            container: 'blog-article',
            hero: 'blog-hero',
            title: 'blog-article__title',
            excerpt: 'blog-article__lead',
            content: 'blog-article__body',
            footnotes: 'blog-article__notes',
            series: 'blog-part',
            blurb: 'mx-auto max-w-3xl',
            photoJournal: 'mx-auto max-w-6xl',
        },
    },
    renderers: {
        renderBlurb: (post, props) => <BlurbCard post={post} props={props} tone="editorial" />,
        renderPhotoJournal: (post, props) => <PhotoJournalGallery post={post} props={props} tone="editorial" />,
        renderHero: (post, props) => {
            const image = props.showHeroImage ? safeImageProps(post.heroImage?.image, HERO_SIZES) : null;
            if (!post.heroImage || !image) return null;
            const { maxHeight, alt, caption } = post.heroImage;
            return (
                <figure className={defaultTheme.config?.classes?.hero}>
                    {/* A fixed shape, or the author's height, so the words below never jump as the picture loads */}
                    <div
                        className={`blog-hero__frame${maxHeight ? '' : ' aspect-[16/9]'}`}
                        style={maxHeight ? { maxHeight: `${maxHeight}px` } : undefined}
                    >
                        <img {...image} alt={alt || post.title} loading="eager" decoding="async" />
                    </div>
                    {caption && <figcaption>{caption}</figcaption>}
                </figure>
            );
        },
        renderTitle: (post, props) =>
            props.showTitle ? <h1 className={defaultTheme.config?.classes?.title}>{post.title}</h1> : null,
        renderMetadata: (post, props) => (props.showMetadata ? <Byline post={post} props={props} /> : null),
        renderExcerpt: (post, props) =>
            props.showExcerpt && post.excerpt ? (
                <p className={defaultTheme.config?.classes?.excerpt}>{post.excerpt}</p>
            ) : null,
        renderContent: (post, props) => {
            if (!post.content?.blocks?.length) return null;
            return (
                <div className={`${defaultTheme.config?.classes?.content} ${props.contentClassName || ''}`.trim()}>
                    <OttaRenderer
                        className="ottarenderer--lg"
                        data={post.content as EditorJSData}
                        ugc={Boolean(post.organizationId)}
                    />
                </div>
            );
        },
        renderFootnotes: (post, props) => {
            if (!props.showFootnotes || !post.footnotes?.blocks?.length) return null;
            return (
                <aside className={defaultTheme.config?.classes?.footnotes} aria-labelledby={`notes-${post.id}`}>
                    <h2 id={`notes-${post.id}`}>Footnotes</h2>
                    <OttaRenderer
                        className="ottarenderer--sm text-muted-foreground"
                        data={post.footnotes as EditorJSData}
                        ugc={Boolean(post.organizationId)}
                    />
                </aside>
            );
        },
        renderCard: (post, props) => {
            if (post.contentType === 'blurb') {
                return defaultTheme.renderers.renderBlurb?.(post, { ...props, variant: 'timeline' });
            }
            if (post.contentType === 'photo') {
                return defaultTheme.renderers.renderPhotoJournal?.(post, { ...props, variant: 'timeline' });
            }
            return <EntryRow post={post} props={props} />;
        },
        renderSeries: (post, props) => {
            if (!props.showSeries || !post.seriesId || !post.seriesTitle) return null;
            return (
                <div className={defaultTheme.config?.classes?.series}>
                    <span>
                        {post.seriesOrder && post.seriesTotalParts
                            ? `Part ${post.seriesOrder} of ${post.seriesTotalParts} in `
                            : 'Part of '}
                        <strong>{post.seriesTitle}</strong>
                    </span>
                    {props.renderSeriesNav?.(post)}
                </div>
            );
        },
    },
};
