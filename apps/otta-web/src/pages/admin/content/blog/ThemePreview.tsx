/**
 * A theme, shown instead of described: the theme's own code draws the top of a post at full size, and the whole thing is
 * scaled down into a small window. Whatever a theme changes, this changes with it.
 */
import { useBlogStudio } from '@/ottabase/blog/studio';
import { getTheme, blogThemeTokensToCss, type StudioThemeState } from '@ottabase/ottablog';
import type { BlogPostData, BlogRendererProps } from '@ottabase/ottablog/renderer';
import { BrandScope, cn } from '@ottabase/ui';
import { Fragment, useMemo } from 'react';

/** The width the page is drawn at before it is scaled: room for the article and its margins. */
const PAGE = 860;

const WORDS = {
    blocks: [
        {
            type: 'paragraph',
            data: {
                text: 'The tram was full on the first morning, so we took the stairs, and that was the whole trip decided.',
            },
        },
        { type: 'header', data: { text: 'What the stairs are for', level: 2 } },
        {
            type: 'paragraph',
            data: {
                text: 'Every landing has a bench, and every bench has someone on it who will tell you where to eat.',
            },
        },
    ],
};

export interface ThemePreviewProps {
    theme: StudioThemeState;
    /** A real post to draw. Its words come from the sample, so every theme is compared on the same page. */
    post?: { title: string; excerpt: string | null; heroImage?: BlogPostData['heroImage'] } | null;
    className?: string;
}

export function ThemePreview({ theme, post, className }: ThemePreviewProps) {
    useBlogStudio();
    const drawn = getTheme(theme.themeId);
    // A room of its own, so a theme that is not in use shows its own colours beside the one that is
    const room = `theme-${theme.themeId}`.replace(/[^a-zA-Z0-9_-]/g, '-');
    const css = useMemo(() => blogThemeTokensToCss(theme.tokens, { scope: room }), [theme.tokens, room]);

    if (!drawn) {
        return (
            <div className={cn('grid place-items-center bg-muted text-sm text-muted-foreground', className)}>
                No preview for this theme
            </div>
        );
    }

    const sample = {
        id: 'theme-preview',
        title: post?.title ?? 'A walk that starts with a wrong turn',
        slug: 'theme-preview',
        excerpt: post?.excerpt ?? 'Three days on foot, two pairs of shoes and no map.',
        heroImage: post?.heroImage ?? null,
        content: WORDS,
        contentType: 'blog',
        status: 'published',
        authorId: null,
        author: { id: 'preview', name: 'Someone who writes', image: null },
        publishedAt: Date.UTC(2026, 4, 12),
        readingTimeMinutes: 4,
    } as unknown as BlogPostData;
    const props = {
        post: sample,
        showTitle: true,
        showExcerpt: true,
        showMetadata: true,
        showHeroImage: true,
    } as unknown as BlogRendererProps;
    const { renderTitle, renderExcerpt, renderMetadata, renderHero, renderContent } = drawn.renderers;

    return (
        <div inert aria-hidden="true" className={cn('@container overflow-hidden bg-background', className)}>
            {css && <style>{css}</style>}
            <BrandScope
                name={room}
                className="origin-top-left text-foreground"
                style={{ width: PAGE, scale: `calc(100cqw / ${PAGE}px)` }}
            >
                <div className={cn('blog-post px-10 pt-14', drawn.config?.classes?.container)}>
                    {[renderTitle, renderExcerpt, renderMetadata, renderHero, renderContent].map((render, index) => (
                        <Fragment key={index}>{render?.(sample, props)}</Fragment>
                    ))}
                </div>
            </BrandScope>
        </div>
    );
}
