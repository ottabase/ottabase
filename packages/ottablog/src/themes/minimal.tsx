/**
 * @ottabase/ottablog - Minimal Theme
 *
 * One plain face at one weight, wide margins, square pictures and no surfaces at all. The colour is the text's.
 */

import { OttaRenderer } from '@ottabase/ottarenderer';
import { safeImageProps } from '@ottabase/utils/sanitize';
import { BlurbCard } from '../components/BlurbCard';
import { PhotoJournalGallery } from '../components/PhotoJournalGallery';
import { Byline, EntryRow } from '../components/pieces';
import type { EditorJSData } from '../types';
import type { Theme } from './types';

export const minimalTheme: Theme = {
    metadata: {
        id: 'minimal',
        name: 'Minimal',
        description: 'Plain type, wide margins and nothing else. For writing that needs no furniture.',
        version: '2.0.0',
        author: 'Ottabase',
    },
    config: {
        classes: {
            container: 'blog-article blog-article--minimal',
            hero: 'blog-hero',
            title: 'blog-article__title',
            excerpt: 'blog-article__lead',
            content: 'blog-article__body',
            footnotes: 'blog-article__notes',
            series: 'blog-part',
            blurb: 'mx-auto max-w-3xl',
            photoJournal: 'mx-auto max-w-6xl',
            archiveContainer: 'blog-archive--minimal',
            archiveTitle: 'font-body font-normal tracking-[-0.04em]',
        },
    },
    renderers: {
        renderBlurb: (post, props) => <BlurbCard post={post} props={props} tone="minimal" />,
        renderPhotoJournal: (post, props) => <PhotoJournalGallery post={post} props={props} tone="minimal" />,
        renderHero: (post, props) => {
            // The article's own width: this theme's pictures stay with the words
            const image = props.showHeroImage
                ? safeImageProps(post.heroImage?.image, '(min-width: 48rem) 46rem, calc(100vw - 2rem)')
                : null;
            if (!post.heroImage || !image) return null;
            return (
                <figure className={minimalTheme.config?.classes?.hero}>
                    <div className="blog-hero__frame">
                        <img {...image} alt={post.heroImage.alt || post.title} loading="eager" decoding="async" />
                    </div>
                    {post.heroImage.caption && <figcaption>{post.heroImage.caption}</figcaption>}
                </figure>
            );
        },
        renderTitle: (post, props) =>
            props.showTitle ? <h1 className={minimalTheme.config?.classes?.title}>{post.title}</h1> : null,
        renderMetadata: (post, props) => (props.showMetadata ? <Byline post={post} props={props} /> : null),
        renderExcerpt: (post, props) =>
            props.showExcerpt && post.excerpt ? (
                <p className={minimalTheme.config?.classes?.excerpt}>{post.excerpt}</p>
            ) : null,
        renderContent: (post, props) => {
            if (!post.content?.blocks?.length) return null;
            return (
                <div className={`${minimalTheme.config?.classes?.content} ${props.contentClassName || ''}`.trim()}>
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
                <aside className={minimalTheme.config?.classes?.footnotes} aria-labelledby={`notes-${post.id}`}>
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
                return minimalTheme.renderers.renderBlurb?.(post, { ...props, variant: 'timeline' });
            }
            if (post.contentType === 'photo') {
                return minimalTheme.renderers.renderPhotoJournal?.(post, { ...props, variant: 'timeline' });
            }
            return <EntryRow post={post} props={props} minimal />;
        },
        renderSeries: (post, props) => {
            if (!props.showSeries || !post.seriesId || !post.seriesTitle) return null;
            return (
                <div className={minimalTheme.config?.classes?.series}>
                    <span>
                        {post.seriesTitle}
                        {post.seriesOrder && post.seriesTotalParts
                            ? `, ${post.seriesOrder} of ${post.seriesTotalParts}`
                            : ''}
                    </span>
                    {props.renderSeriesNav?.(post)}
                </div>
            );
        },
    },
};
