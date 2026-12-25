import type { ResolvedBrandTheme } from '@ottabase/brand-engine';
import { cn } from '@ottabase/ui';
import type { ReactNode } from 'react';
import { KitScope } from './KitScope';
import { faceName, type Scheme } from './tokens';

/**
 * A kit as a small poster, drawn from its own tokens and nothing else: its brand colour as the ground, a word in its
 * heading face, and one object that carries its corner, its shadow and its button. Two kits never look alike unless they
 * are alike.
 */
export function KitPoster({
    theme,
    scheme = 'light',
    word = 'Aa',
    logo,
    children,
    className,
}: {
    theme: ResolvedBrandTheme;
    scheme?: Scheme;
    /** Set large in the heading face: a brand's name, or two letters. */
    word?: string;
    logo?: string;
    /** On the poster's top edge, right: a mark that says which one is in use. */
    children?: ReactNode;
    className?: string;
}) {
    return (
        <KitScope
            theme={theme}
            scheme={scheme}
            aria-hidden="true"
            className={cn(
                '@container relative isolate flex aspect-[4/3] flex-col overflow-hidden bg-primary text-primary-foreground transition-colors duration-slow ease-theme',
                className,
            )}
        >
            <div className="flex min-h-0 flex-1 items-start justify-between gap-2 px-[7cqw] pt-[8cqw]">
                {logo ? (
                    <img src={logo} alt="" className="h-[14cqw] max-w-[70%] object-contain object-left" />
                ) : (
                    <span
                        className={cn(
                            'min-w-0 font-heading font-semibold tracking-[-0.035em]',
                            // A long name gets two lines that end above the card
                            word.length > 14
                                ? 'line-clamp-2 text-[10.5cqw] leading-[1.05]'
                                : word.length > 2
                                  ? 'line-clamp-2 text-[13cqw] leading-[1.02]'
                                  : 'text-[30cqw] leading-[0.95]',
                        )}
                        style={{ fontWeight: 'var(--typography-heading-weight, 600)' }}
                    >
                        {word}
                    </span>
                )}
                {children}
            </div>
            {/* The kit's paper, with one of its cards standing on the fold */}
            <div className="relative flex h-[34%] items-end justify-between gap-2 bg-background px-[7cqw] pb-[5.5cqw] text-foreground">
                <span className="flex -space-x-[1.6cqw]">
                    {['bg-accent', 'bg-secondary', 'bg-foreground'].map((fill) => (
                        <span
                            key={fill}
                            className={cn(
                                'size-[6.5cqw] rounded-full shadow-[inset_0_0_0_1px_hsl(var(--input))] ring-[0.6cqw] ring-background',
                                fill,
                            )}
                        />
                    ))}
                </span>
                <span
                    className="absolute bottom-[5.5cqw] right-[7cqw] flex w-[46%] flex-col gap-[2.6cqw] rounded-lg border bg-card p-[4.5cqw] text-card-foreground"
                    style={{ boxShadow: 'var(--shadow-md)' }}
                >
                    <span className="truncate text-[5cqw] font-medium leading-none">
                        {faceName(theme.typography?.body?.fontFamily)}
                    </span>
                    <span className="h-[1.4cqw] w-4/5 rounded-full bg-muted-foreground opacity-40" />
                    <span className="flex h-[8.5cqw] w-3/5 items-center rounded-md bg-primary px-[2.6cqw]">
                        <span className="h-[1.4cqw] w-full rounded-full bg-primary-foreground opacity-80" />
                    </span>
                </span>
            </div>
        </KitScope>
    );
}
