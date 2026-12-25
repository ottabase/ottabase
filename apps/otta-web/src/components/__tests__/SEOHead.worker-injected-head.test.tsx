import { buildPostSeoTags } from '@ottabase/ottablog/seo';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_META } from '@/ottabase/config';
import { SEOHead, tabTitle } from '../SEOHead';

vi.mock('@/hooks/useAppBrand', () => ({ useAppBrand: () => ({ name: APP_META.appName }) }));

// A blog post opened by its address comes from the Worker with the post's <title> and its
// data-blog-seo tags already in <head> (worker/lib/blog-seo-inject.ts). Leaving the post by a
// client-side link must not keep them. The head here is built with the Worker's own tag builder.

const SHELL_TITLE = APP_META.appName;
const POST_TITLE = 'Hello World';
const CANONICAL = 'http://localhost:3000/blog/hello-world';
const EXCERPT = 'A first post for the head-tag check.';

function serveInjectedPostHead() {
    const tags = buildPostSeoTags({
        title: POST_TITLE,
        excerpt: EXCERPT,
        canonicalUrl: CANONICAL,
        image: null,
        publishedAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        authorName: 'Owner',
        siteName: SHELL_TITLE,
        contentType: 'blog',
    });
    // replaceDocumentTitle swaps the shell's <title> for the post's, then the tags go before </head>.
    document.head.innerHTML = `<meta charset="UTF-8" />\n<title>${POST_TITLE}</title>\n${tags}`;
}

// The props BlogDetailPage passes for that post.
function PostSeo() {
    return (
        <SEOHead
            title={POST_TITLE}
            description={EXCERPT}
            canonicalUrl={CANONICAL}
            ogType="article"
            twitterCard="summary"
            publishedTime="2026-12-01T10:00:00.000Z"
            author="Owner"
        />
    );
}

describe('SEOHead after a Worker-rendered blog post', () => {
    beforeEach(serveInjectedPostHead);
    afterEach(() => {
        document.head.innerHTML = '';
        document.title = '';
    });

    it('starts from the head the Worker serves', () => {
        expect(document.title).toBe(POST_TITLE);
        expect(document.querySelectorAll('[data-blog-seo]').length).toBeGreaterThan(10);
    });

    it('does not keep the post title after leaving the post for a page without SEO tags', () => {
        const { unmount } = render(<PostSeo />);
        expect(document.title).toBe(`${POST_TITLE} | ${SHELL_TITLE}`);

        unmount(); // client navigation to a page that sets no title

        expect(document.title).toBe(SHELL_TITLE);
    });

    it('calls every page "Page | App", and the front page by the app alone', () => {
        expect(tabTitle('Docs', 'Acme')).toBe('Docs | Acme');
        expect(tabTitle('', 'Acme')).toBe('Acme');
        // A page named after the app says it once
        expect(tabTitle('Acme', 'Acme')).toBe('Acme');
    });

    it('removes the post tags the Worker injected after leaving the post', () => {
        const { unmount } = render(<PostSeo />);
        unmount();

        expect(document.querySelector('link[rel="canonical"]')).toBeNull();
        expect(document.querySelector('meta[property="og:title"]')).toBeNull();
        expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
        expect(document.querySelectorAll('[data-blog-seo]')).toHaveLength(0);
    });

    it('does not leave the post canonical or Article JSON-LD on the blog list', () => {
        const post = render(<PostSeo />);
        post.unmount();
        // BlogListPage's own SEOHead: no canonical of its own.
        render(
            <SEOHead
                title="Blog - Stories, Thoughts, and Photo Journals"
                description="Photo journals, short thoughts, articles, tutorials, and updates from our team."
                ogType="website"
                twitterCard="summary_large_image"
            />,
        );

        expect(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null).not.toBe(CANONICAL);
        expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    });
});
