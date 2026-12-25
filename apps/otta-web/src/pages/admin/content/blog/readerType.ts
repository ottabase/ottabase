import { getActiveTheme } from '@ottabase/ottablog';
import { cn } from '@ottabase/ui';

/**
 * The published page's own classes, so a headline is as large here as it will be there and breaks in the same place.
 * The plain sizes come first: a theme that names no class still gets a title that looks like one.
 */
export function readerType() {
    const classes = getActiveTheme()?.config?.classes;
    return {
        /** The article's frame: how wide pictures run, and through `--otta-measure` how wide words do. */
        page: cn('blog-post w-full', classes?.container),
        /** One axis from the title to the last footnote. */
        words: 'mx-auto w-full max-w-[var(--otta-measure,38rem)]',
        title: cn(
            'font-heading text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-foreground sm:text-5xl',
            classes?.title,
        ),
        lead: cn('text-lg leading-relaxed text-muted-foreground', classes?.excerpt),
        /** The canvas set at an article's size. */
        canvas: '[--oe-flow:1.625rem] [--oe-leading:1.72] [--oe-section:3.5rem] [--oe-text:1.125rem]',
    };
}
