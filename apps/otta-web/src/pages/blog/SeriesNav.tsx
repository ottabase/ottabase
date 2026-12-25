import type { BlogPostData } from '@ottabase/ottablog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { localizedPostSearch } from './blogLinks';

type Part = Pick<BlogPostData, 'id' | 'title' | 'slug' | 'language' | 'translationId'>;

interface SeriesNavProps {
    parts: Part[];
    currentId: string;
    lang: string;
}

/** Beside the title: a dot for every part of the series on one line, the current one filled. */
export function SeriesDots({ parts, currentId, lang }: SeriesNavProps) {
    if (parts.length < 2) return null;
    return (
        <TooltipProvider delayDuration={120}>
            <ol className="series-dots" aria-label="Parts of this series">
                {parts.map((part, index) => (
                    <li key={part.id}>
                        {part.id === currentId ? (
                            <span className="series-dot" aria-current="true">
                                <span className="sr-only">This part</span>
                            </span>
                        ) : (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Link
                                        to="/blog/$slug"
                                        params={{ slug: part.slug }}
                                        search={localizedPostSearch(part, lang)}
                                        className="series-dot"
                                        aria-label={`Part ${index + 1}: ${part.title}`}
                                    />
                                </TooltipTrigger>
                                <TooltipContent>{part.title}</TooltipContent>
                            </Tooltip>
                        )}
                    </li>
                ))}
            </ol>
        </TooltipProvider>
    );
}

/** After the last word: the whole series on its line, so the next part is one press away and so is any other. */
export function SeriesStops({
    title,
    slug,
    parts,
    currentId,
    lang,
}: SeriesNavProps & { title: string; slug?: string | null }) {
    if (parts.length < 2) return null;
    return (
        <nav aria-label={`${title}, the series`} className="mt-16 border-t border-input pt-8">
            <h2 className="font-heading text-lg font-semibold tracking-[-0.035em]">
                {slug ? (
                    <Link
                        to="/blog/series/$slug"
                        params={{ slug }}
                        search={lang ? { lang } : undefined}
                        className="link-line pb-0.5"
                    >
                        {title}
                    </Link>
                ) : (
                    title
                )}
            </h2>
            <ol className="series-line series-stops mt-3">
                {parts.map((part, index) => {
                    const inside = (
                        <>
                            <span className="series-stop__number">{index + 1}</span>
                            <span>{part.title}</span>
                        </>
                    );
                    return (
                        <li key={part.id}>
                            {part.id === currentId ? (
                                <span className="series-stop" aria-current="true">
                                    {inside}
                                </span>
                            ) : (
                                <Link
                                    to="/blog/$slug"
                                    params={{ slug: part.slug }}
                                    search={localizedPostSearch(part, lang)}
                                    className="series-stop"
                                >
                                    {inside}
                                </Link>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
