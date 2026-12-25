import { safeImageProps, sanitizeUrl } from '@ottabase/utils/sanitize';
import type { AnchorHTMLAttributes, FC, ReactNode } from 'react';
import type { SectionData, SectionType } from '../sections';
import type { SiteSettings } from '../site';

/** What a theme must provide: a page shell and one component per section type. */
export type ShellProps = { site: SiteSettings; currentPath?: string; children: ReactNode };
/**
 * What every section component receives: its content, plus `lead`, true only for the page's
 * first hero, which owns the page's single <h1>.
 */
export type SectionProps<T extends SectionType> = SectionData<T> & { lead?: boolean };
export type ThemeComponents = {
    Shell: FC<ShellProps>;
    sections: { [T in SectionType]: FC<SectionProps<T>> };
};

export type Action = { label: string; href: string };

/** `sizes` for the small image slots every theme shares: a logo in a strip, a testimonial photo. */
export const LOGO_SIZES = '10rem';
export const AVATAR_SIZES = '2.5rem';

export const focusRing =
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

const isExternal = (href: string) => /^https?:\/\//i.test(href);

/** Every content link goes through here: sanitized href, new tab for external sites. */
export function SiteLink({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
    const safe = sanitizeUrl(href);
    const external = isExternal(safe);
    return (
        <a href={safe} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>
            {children}
        </a>
    );
}

/** Split a textarea body into paragraphs on blank lines. */
export function paragraphs(body?: string): string[] {
    return (body ?? '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
}

/** Whether a nav href points at the page being viewed (ignores in-page anchors). */
export function isCurrent(href: string, currentPath?: string): boolean {
    return currentPath !== undefined && href === currentPath;
}

/**
 * A headline's size by its length: a short one may be huge, a sentence must still fit the screen.
 * Each theme passes its own four steps, largest first.
 */
export function byLength(text: string, [short, medium, long, longest]: [string, string, string, string]): string {
    if (text.length <= 22) return short;
    if (text.length <= 44) return medium;
    return text.length <= 80 ? long : longest;
}

/** A tick drawn in the text's own colour. */
export function Tick({ className = '' }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 16 16"
            className={`h-4 w-4 shrink-0 ${className}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            <path d="M2.5 8.5 6 12l7.5-8" pathLength={1} />
        </svg>
    );
}

/** The plus of a closed question. Its upright stroke turns flat when the `group` <details> opens. */
export function Plus({ className = '' }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 16 16"
            className={`h-4 w-4 shrink-0 ${className}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
        >
            <path d="M1 8h14" />
            <path
                d="M8 1v14"
                className="origin-center transition-transform duration-300 group-open:rotate-90 motion-reduce:transition-none"
            />
        </svg>
    );
}

/**
 * What utility classes cannot say, rendered once by each theme's Shell. An answer (`otl-answer`
 * on its <details>) opens by growing instead of jumping, where the browser can animate to `auto`;
 * elsewhere it simply appears. A tick (`otl-draw`) draws itself once.
 */
export const SHARED_CSS = `
[data-landing-theme] { interpolate-size: allow-keywords; }
[data-landing-theme] details.otl-answer::details-content {
    height: 0; overflow: clip;
    transition: height 280ms cubic-bezier(0.2, 0.7, 0.2, 1), content-visibility 280ms allow-discrete;
}
[data-landing-theme] details.otl-answer[open]::details-content { height: auto; }
@keyframes otl-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.otl-draw path { stroke-dasharray: 1; animation: otl-draw 420ms 120ms cubic-bezier(0.2, 0.7, 0.2, 1) both; }
@media (prefers-reduced-motion: reduce) {
    [data-landing-theme] details.otl-answer::details-content { transition: none; }
    .otl-draw path { animation: none; }
}
`;

/**
 * The home link's content: the site's logo and/or name. The name is always what the link is
 * called: as the logo's alt text when the logo shows it, as visible text otherwise.
 */
export function SiteBrand({ site, logoClassName = 'h-8' }: { site: SiteSettings; logoClassName?: string }) {
    // At most 12rem wide (the class below), so a small rendition is plenty.
    const logo = safeImageProps(site.logo, '12rem');
    if (!logo) return <>{site.name}</>;
    return (
        <span className="inline-flex items-center gap-2.5">
            <img
                {...logo}
                alt={site.logoIncludesName ? site.name : ''}
                className={`${logoClassName} w-auto max-w-[12rem] object-contain`}
            />
            {!site.logoIncludesName && <span>{site.name}</span>}
        </span>
    );
}
