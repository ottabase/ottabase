/**
 * What a page says about itself outside its own window: the name on the browser's tab, and the tags search engines and
 * link previews read.
 */
import { fileUrl, type FileSource } from '@ottabase/utils/media';
import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { useAppBrand } from '@/hooks/useAppBrand';
import { useEffect, useRef } from 'react';

/** The tab's name: "Page | App name". The one place that says how, so no page adds the app's name itself. */
export const tabTitle = (page: string, app: string) => (!page || page === app ? app : `${page} | ${app}`);

/** What the area around the page is called, and the pages that have a name of their own at the moment. */
let areaTitle: string | null = null;
const named = new Set<object>();

/**
 * Names the browser tab after the page, and gives it back when the page goes: to its area, or to the app. For a page that
 * needs no other tags; `SEOHead` does the same with its `title`. A page that is not named keeps the title there is.
 */
export function usePageTitle(page: string | null | undefined) {
    const { name } = useAppBrand();
    // Read at the end, when the page goes: a kit that loads later must not take the title away and put it back
    const app = useRef(name);
    app.current = name;
    useEffect(() => {
        if (!page) return;
        named.add(app);
        document.title = tabTitle(page, name);
    }, [page, name]);
    useEffect(
        () => () => {
            named.delete(app);
            // The app's own title, not the one found on mount: that may be the title the Worker gave a post.
            document.title = areaTitle ?? app.current;
        },
        [],
    );
}

/** Names the tab after a place in an area's rail. A page there that says its own name (a missing one, say) wins. */
export function useAreaTitle(place: string) {
    const { name } = useAppBrand();
    const app = useRef(name);
    app.current = name;
    useEffect(() => {
        areaTitle = tabTitle(place, name);
        if (named.size === 0) document.title = areaTitle;
    }, [place, name]);
    useEffect(
        () => () => {
            areaTitle = null;
            document.title = app.current;
        },
        [],
    );
}

export interface SEOHeadProps {
    /** The page's own name, without the app's: the tab gets both, a link preview only this. */
    title?: string;
    /** Meta description */
    description?: string;
    /** Meta keywords */
    keywords?: string[];
    /** Canonical URL */
    canonicalUrl?: string;
    /** Open Graph image: a stored file or an address. Emitted as an absolute URL to the original. */
    ogImage?: FileSource | null;
    /** Open Graph type (article, website, etc.) */
    ogType?: 'article' | 'website' | 'blog';
    /** Twitter Card type */
    twitterCard?: 'summary' | 'summary_large_image';
    /** Whether to prevent indexing */
    noIndex?: boolean;
    /** Whether to prevent following links */
    noFollow?: boolean;
    /** Article published date (ISO 8601) */
    publishedTime?: string;
    /** Article modified date (ISO 8601) */
    modifiedTime?: string;
    /** Article author */
    author?: string;
    /** Article tags */
    tags?: string[];
}

/**
 * SEOHead - Manages document head meta tags for SEO
 *
 * @example
 * ```tsx
 * <SEOHead
 *   title="Blog Post Title"
 *   description="Post excerpt or description"
 *   ogImage="https://example.com/image.jpg"
 *   ogType="article"
 *   publishedTime="2024-01-15T10:00:00Z"
 * />
 * ```
 */
export function SEOHead({
    title,
    description,
    keywords,
    canonicalUrl,
    ogImage,
    ogType = 'website',
    twitterCard = 'summary',
    noIndex = false,
    noFollow = false,
    publishedTime,
    modifiedTime,
    author,
    tags,
}: SEOHeadProps) {
    usePageTitle(title);
    const safeCanonicalUrl = canonicalUrl ? sanitizeUrl(canonicalUrl) : null;
    // The original, never a WebP rendition (some scrapers refuse WebP), made absolute: the
    // configured files base, or a typed address, may be app-relative.
    const ogImageUrl = sanitizeUrl(fileUrl(ogImage));
    const safeOgImage = ogImageUrl === '#' ? null : new URL(ogImageUrl, window.location.origin).href;

    // A post opened by its address comes from the Worker with its <title> and its own head tags
    // (`data-blog-seo`) already in place. They belong to that first page only: when this page goes,
    // they go too, so the next page does not carry the post's canonical, Open Graph tags or JSON-LD.
    useEffect(
        () => () => {
            document.querySelectorAll('[data-blog-seo]').forEach((el) => el.remove());
        },
        [],
    );

    useEffect(() => {
        // Helper to set or update meta tag
        const setMetaTag = (attributes: Record<string, string>, content: string) => {
            const selector = Object.entries(attributes)
                .map(([key, value]) => `[${key}="${value}"]`)
                .join('');

            let meta = document.querySelector<HTMLMetaElement>(selector);

            if (!meta) {
                meta = document.createElement('meta');
                Object.entries(attributes).forEach(([key, value]) => {
                    meta!.setAttribute(key, value);
                });
                meta.setAttribute('data-seo-managed', 'true');
                document.head.appendChild(meta);
            }

            meta.content = content;
        };

        // Helper to set or update link tag
        const setLinkTag = (attributes: Record<string, string>, href: string) => {
            const selector = Object.entries(attributes)
                .map(([key, value]) => `[${key}="${value}"]`)
                .join('');

            let link = document.querySelector<HTMLLinkElement>(selector);

            if (!link) {
                link = document.createElement('link');
                Object.entries(attributes).forEach(([key, value]) => {
                    link!.setAttribute(key, value);
                });
                link.setAttribute('data-seo-managed', 'true');
                document.head.appendChild(link);
            }

            link.href = href;
        };

        // Basic meta tags
        if (description) {
            setMetaTag({ name: 'description' }, description);
        }

        if (keywords && keywords.length > 0) {
            setMetaTag({ name: 'keywords' }, keywords.join(', '));
        }

        // Robots meta tag
        const robotsDirectives: string[] = [];
        if (noIndex) robotsDirectives.push('noindex');
        if (noFollow) robotsDirectives.push('nofollow');
        if (robotsDirectives.length > 0) {
            setMetaTag({ name: 'robots' }, robotsDirectives.join(', '));
        }

        // Canonical URL
        if (safeCanonicalUrl && safeCanonicalUrl !== '#') {
            setLinkTag({ rel: 'canonical' }, safeCanonicalUrl);
        }

        // Open Graph meta tags
        if (title) {
            setMetaTag({ property: 'og:title' }, title);
        }

        if (description) {
            setMetaTag({ property: 'og:description' }, description);
        }

        if (ogType) {
            setMetaTag({ property: 'og:type' }, ogType);
        }

        if (safeOgImage && safeOgImage !== '#') {
            setMetaTag({ property: 'og:image' }, safeOgImage);
        }

        if (safeCanonicalUrl && safeCanonicalUrl !== '#') {
            setMetaTag({ property: 'og:url' }, safeCanonicalUrl);
        }

        // Twitter Card meta tags
        if (twitterCard) {
            setMetaTag({ name: 'twitter:card' }, twitterCard);
        }

        if (title) {
            setMetaTag({ name: 'twitter:title' }, title);
        }

        if (description) {
            setMetaTag({ name: 'twitter:description' }, description);
        }

        if (safeOgImage && safeOgImage !== '#') {
            setMetaTag({ name: 'twitter:image' }, safeOgImage);
        }

        // Article-specific meta tags
        if (ogType === 'article') {
            if (publishedTime) {
                setMetaTag({ property: 'article:published_time' }, publishedTime);
            }

            if (modifiedTime) {
                setMetaTag({ property: 'article:modified_time' }, modifiedTime);
            }

            if (author) {
                setMetaTag({ property: 'article:author' }, author);
            }

            if (tags && tags.length > 0) {
                // Multiple article:tag tags (one per tag)
                tags.forEach((tag, index) => {
                    setMetaTag({ property: 'article:tag', 'data-tag-index': index.toString() }, tag);
                });
            }
        }

        // Cleanup on unmount
        return () => {
            // Remove all SEO-managed meta and link tags
            document.querySelectorAll('[data-seo-managed]').forEach((el) => {
                el.remove();
            });
        };
    }, [
        title,
        description,
        keywords,
        safeCanonicalUrl,
        safeOgImage,
        ogType,
        twitterCard,
        noIndex,
        noFollow,
        publishedTime,
        modifiedTime,
        author,
        tags,
    ]);

    return null; // This component doesn't render anything
}

export default SEOHead;
