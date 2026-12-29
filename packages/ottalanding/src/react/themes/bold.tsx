import { getInitials } from '@ottabase/utils/string';
import { safeImageProps } from '@ottabase/utils/sanitize';
// Bold: a poster in aubergine and yellow. One typeface with a width axis: headlines are set
// condensed and as large as the page allows, and type that is touched widens. Solid color does
// the rest: a full-bleed band under the headline, one plan filled in, a name as wide as the page.

import type { CSSProperties } from 'react';
import {
    AVATAR_SIZES,
    byLength,
    focusRing,
    isCurrent,
    LOGO_SIZES,
    paragraphs,
    Plus,
    SHARED_CSS,
    SiteBrand,
    SiteLink,
    Tick,
    type Action,
    type ThemeComponents,
} from '../shared';
import { LeadForm, type LeadFormClasses } from '../lead-form';
import { MobileMenu, type MobileMenuClasses } from '../mobile-menu';
import { SchemeToggle } from '../scheme-toggle';

const wrap = 'mx-auto w-full max-w-[100rem] px-5 @3xl:px-10';
const band = `${wrap} py-20 @5xl:py-32`;
/** Condensed and heavy: the poster's voice. */
const loud = 'font-heading font-black [font-stretch:62%] [word-spacing:0.05em]';
const h2 = `${loud} text-balance text-[clamp(3rem,8.5cqi,8.5rem)] leading-[0.87] tracking-[-0.015em]`;
const stretch = 'transition-[font-stretch] duration-300 ease-out motion-reduce:transition-none';
const btn = `inline-flex min-h-14 items-center justify-center px-7 py-3 text-lg font-extrabold leading-tight ${stretch} [font-stretch:88%] hover:[font-stretch:112%] active:translate-y-px ${focusRing}`;

const form: LeadFormClasses = {
    input: 'min-h-16 w-full border-2 border-input bg-card px-5 py-4 text-lg font-medium placeholder:text-muted-foreground focus-visible:outline-4 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-invalid:border-destructive',
    button: `${btn} min-h-16! bg-primary text-primary-foreground disabled:cursor-progress`,
    label: 'text-lg font-bold',
    note: 'bg-primary px-6 py-5 text-2xl font-extrabold leading-tight text-primary-foreground',
    error: 'text-base font-bold text-destructive',
    row: 'flex flex-col gap-3 @3xl:flex-row @3xl:flex-wrap @3xl:items-start @3xl:gap-0',
};

const menu: MobileMenuClasses = {
    button: 'bg-primary px-4 text-base font-extrabold text-primary-foreground',
    panel: 'grid bg-foreground px-5 pb-8 pt-2 text-background',
    link: `${loud} border-b-2 border-background py-3 text-6xl leading-none focus-visible:outline-background`,
    cta: `${btn} mt-7 bg-primary text-primary-foreground focus-visible:outline-background`,
};

const BOLD_CSS = `
@keyframes otl-ticker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.otl-ticker { animation: otl-ticker 36s linear infinite; }
.otl-ticker-wrap:hover .otl-ticker { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) { .otl-ticker { animation: none; } }
`;

/** A word that widens under the pointer without moving its neighbours: it keeps the room of its widest self. */
function Elastic({ children, className = '' }: { children: string; className?: string }) {
    return (
        <span className={`inline-grid justify-items-center ${className}`}>
            <span className={`${stretch} [font-stretch:88%] group-hover/w:[font-stretch:125%]`}>{children}</span>
            <span aria-hidden className="invisible h-0 overflow-hidden [font-stretch:125%]">
                {children}
            </span>
        </span>
    );
}

export const bold: ThemeComponents = {
    Shell({ site, currentPath, children }) {
        const cta =
            site.navCtaHref && site.navCtaLabel ? { href: site.navCtaHref, label: site.navCtaLabel } : undefined;
        return (
            <>
                <style>{SHARED_CSS + BOLD_CSS}</style>
                <header className="relative z-40">
                    <div className={`${wrap} flex h-20 items-center justify-between gap-6`}>
                        <SiteLink
                            href="/"
                            className={`${loud} min-w-0 truncate text-[2rem] leading-none tracking-[-0.01em] ${focusRing}`}
                        >
                            <SiteBrand site={site} />
                        </SiteLink>
                        <div className="flex shrink-0 items-center gap-3">
                            <nav className="hidden items-center gap-4 @4xl:flex" aria-label="Main">
                                {site.nav?.map((l, i) => (
                                    <SiteLink
                                        key={i}
                                        href={l.href}
                                        aria-current={isCurrent(l.href, currentPath) ? 'page' : undefined}
                                        className={`group/w inline-flex min-h-11 items-center text-lg font-bold decoration-primary decoration-4 underline-offset-8 aria-[current=page]:underline ${focusRing}`}
                                    >
                                        <Elastic>{l.label}</Elastic>
                                    </SiteLink>
                                ))}
                            </nav>
                            <SchemeToggle />
                            {cta && (
                                <SiteLink
                                    href={cta.href}
                                    className={`group/w hidden min-h-12 items-center bg-foreground px-4 text-lg font-extrabold text-background @4xl:inline-flex ${focusRing}`}
                                >
                                    <Elastic>{cta.label}</Elastic>
                                </SiteLink>
                            )}
                            <MobileMenu
                                links={site.nav}
                                cta={cta}
                                currentPath={currentPath}
                                className="@4xl:hidden"
                                classes={menu}
                            />
                        </div>
                    </div>
                </header>
                <main>{children}</main>
                <footer className="overflow-hidden pt-16">
                    <div className={wrap}>
                        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 border-t-2 border-border pt-6">
                            {site.tagline && (
                                <p className="max-w-md text-balance text-2xl font-extrabold leading-tight [font-stretch:88%]">
                                    {site.tagline}
                                </p>
                            )}
                            <nav className="-my-2 flex flex-wrap gap-x-7 text-lg font-bold" aria-label="Footer">
                                {site.footerLinks?.map((l, i) => (
                                    <SiteLink
                                        key={i}
                                        href={l.href}
                                        className={`py-2 decoration-primary decoration-4 underline-offset-[6px] hover:underline ${focusRing}`}
                                    >
                                        {l.label}
                                    </SiteLink>
                                ))}
                            </nav>
                        </div>
                        {site.footerNote && (
                            <p className="mt-6 text-base font-medium text-muted-foreground">{site.footerNote}</p>
                        )}
                        {/* The name as wide as the page: about 0.44em a letter at this width and weight. */}
                        <p
                            aria-hidden
                            className={`${loud} -mb-[0.2em] mt-10 whitespace-nowrap text-center leading-[0.8] tracking-[-0.02em]`}
                            style={
                                {
                                    fontSize: `min(calc(92cqi / ${(Math.max(site.name.length, 4) * 0.44).toFixed(2)}), 26rem)`,
                                } as CSSProperties
                            }
                        >
                            {site.name}
                        </p>
                    </div>
                </footer>
            </>
        );
    },

    sections: {
        hero({ eyebrow, title, subtitle, actions, image, imageAlt, lead }) {
            // The page's first hero carries its one <h1>; any later hero is a section heading.
            const HeroTag = lead === false ? 'h2' : 'h1';
            const img = safeImageProps(image, '100vw');
            const size = byLength(title, [
                'text-[clamp(5rem,24cqi,24rem)]',
                'text-[clamp(4.25rem,15.6cqi,17rem)]',
                'text-[clamp(3.5rem,11.5cqi,12rem)]',
                'text-[clamp(2.75rem,8cqi,8.5rem)]',
            ]);
            return (
                <div>
                    <div className={`${wrap} pb-10 pt-8 @3xl:pt-10`}>
                        {eyebrow && <p className="mb-5 text-xl font-extrabold [font-stretch:88%]">{eyebrow}</p>}
                        <HeroTag
                            className={`${loud} -ml-[0.03em] text-balance leading-[0.86] tracking-[-0.02em] ${size}`}
                        >
                            {title}
                        </HeroTag>
                    </div>
                    {(subtitle || actions?.length) && (
                        <div className="bg-primary text-primary-foreground">
                            <div
                                className={`${wrap} grid gap-7 py-8 @5xl:grid-cols-[minmax(0,1fr)_auto] @5xl:items-center @5xl:gap-16`}
                            >
                                {subtitle && (
                                    <p className="max-w-[46rem] text-pretty text-xl font-semibold leading-snug @3xl:text-2xl @3xl:leading-snug">
                                        {subtitle}
                                    </p>
                                )}
                                {actions?.length ? (
                                    <div className="flex flex-wrap gap-3">
                                        {actions.map((a, i) => (
                                            <SiteLink
                                                key={i}
                                                href={a.href}
                                                className={`group/w inline-flex min-h-14 items-center justify-center px-6 text-lg @max-2xl:grow font-extrabold focus-visible:outline-primary-foreground ${focusRing} ${
                                                    i === 0
                                                        ? 'bg-primary-foreground text-[hsl(var(--primary))]'
                                                        : 'border-2 border-primary-foreground'
                                                }`}
                                            >
                                                <Elastic>{a.label}</Elastic>
                                            </SiteLink>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    )}
                    {img && (
                        <img
                            {...img}
                            alt={imageAlt ?? ''}
                            // The lead hero's image is above the fold: load it at once.
                            loading={lead === false ? 'lazy' : undefined}
                            decoding="async"
                            className="w-full"
                        />
                    )}
                </div>
            );
        },

        logos({ title, items }) {
            if (!items?.length) return null;
            const row = (hidden: boolean) =>
                items.map((l, i) => {
                    const img = safeImageProps(l.logo, LOGO_SIZES);
                    return (
                        <li
                            key={`${hidden}-${i}`}
                            aria-hidden={hidden || undefined}
                            // The second copy is the ticker's loop. Standing still, it would only repeat the list.
                            className={`flex shrink-0 items-center px-7 ${hidden ? 'motion-reduce:hidden' : ''}`}
                        >
                            {img ? (
                                <img
                                    {...img}
                                    alt={hidden ? '' : l.name}
                                    // Not lazy: the ticker slides logos in from off screen, they would pop in.
                                    decoding="async"
                                    className="h-10 w-auto brightness-0 [[data-scheme=dark]_&]:invert"
                                />
                            ) : (
                                <span className={`${loud} text-5xl leading-none tracking-[-0.01em]`}>{l.name}</span>
                            )}
                        </li>
                    );
                });
            return (
                <div className="border-b-2 border-border py-9">
                    {title && <p className={`${wrap} mb-5 text-lg font-bold text-muted-foreground`}>{title}</p>}
                    <div data-clip className="otl-ticker-wrap overflow-hidden">
                        <ul className="otl-ticker flex w-max motion-reduce:w-auto motion-reduce:flex-wrap motion-reduce:gap-y-5">
                            {row(false)}
                            {row(true)}
                        </ul>
                    </div>
                </div>
            );
        },

        features({ title, subtitle, items }) {
            return (
                <div className={band}>
                    <div className="grid gap-7">
                        {title && <h2 className={`${h2} max-w-[72rem]`}>{title}</h2>}
                        {subtitle && (
                            <p className="max-w-[40rem] text-pretty text-xl font-medium leading-snug text-muted-foreground @3xl:text-2xl @3xl:leading-snug">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    <dl className="mt-14 border-b-2 border-border">
                        {items?.map((f, i) => (
                            <div
                                key={i}
                                className="group grid gap-x-12 gap-y-3 border-t-2 border-border py-7 @5xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] @5xl:items-center"
                            >
                                <dt
                                    className={`${loud} ${stretch} min-w-0 hyphens-auto text-balance text-[clamp(2.25rem,5cqi,4.75rem)] [overflow-wrap:anywhere] leading-[0.9] tracking-[-0.01em] @7xl:group-hover:[font-stretch:78%]`}
                                >
                                    {f.title}
                                </dt>
                                <dd className="max-w-[32rem] text-pretty text-lg font-medium leading-relaxed text-muted-foreground">
                                    {f.description}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            );
        },

        testimonials({ title, items }) {
            // Three grounds in turn, so a wall of quotes reads as posters side by side.
            const grounds = [
                'bg-primary text-primary-foreground',
                'bg-foreground text-background',
                'bg-muted text-foreground',
            ];
            const columns = ['', '', '@4xl:grid-cols-2', '@4xl:grid-cols-3'];
            return (
                <div className={band}>
                    {title && <h2 className={h2}>{title}</h2>}
                    <div
                        className={`mt-12 grid gap-3 ${columns[items?.length ?? 0] ?? '@3xl:grid-cols-2 @6xl:grid-cols-3'}`}
                    >
                        {items?.map((t, i) => {
                            const img = safeImageProps(t.avatar, AVATAR_SIZES);
                            return (
                                <figure
                                    key={i}
                                    className={`flex flex-col justify-between gap-12 p-7 @3xl:p-9 ${grounds[i % 3]}`}
                                >
                                    <blockquote className="text-pretty text-[1.875rem] font-extrabold leading-[1.02] tracking-[-0.01em] [font-stretch:75%] @6xl:text-[2.375rem]">
                                        {t.quote}
                                    </blockquote>
                                    <figcaption className="flex items-center gap-3 text-lg leading-tight">
                                        {img ? (
                                            <img
                                                {...img}
                                                alt=""
                                                loading="lazy"
                                                decoding="async"
                                                className="h-11 w-11 object-cover"
                                            />
                                        ) : (
                                            <span
                                                aria-hidden
                                                className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-current text-sm font-extrabold"
                                            >
                                                {getInitials(t.author)}
                                            </span>
                                        )}
                                        <span className="min-w-0">
                                            <span className="block font-extrabold">{t.author}</span>
                                            {t.role && <span className="block font-medium">{t.role}</span>}
                                        </span>
                                    </figcaption>
                                </figure>
                            );
                        })}
                    </div>
                </div>
            );
        },

        pricing({ title, subtitle, plans }) {
            const columns = [
                '',
                '',
                '@3xl:grid-cols-2',
                '@4xl:grid-cols-3',
                'gap-y-3 @3xl:grid-cols-2 @6xl:grid-cols-4',
            ];
            const count = plans?.length ?? 0;
            return (
                <div className={band}>
                    <div className="grid gap-7">
                        {title && <h2 className={h2}>{title}</h2>}
                        {subtitle && (
                            <p className="max-w-[40rem] text-pretty text-xl font-medium leading-snug text-muted-foreground @3xl:text-2xl @3xl:leading-snug">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    {/* The cards share their rows, so a plan without a description still lines up with its neighbours. */}
                    <div className={`mt-12 grid gap-x-3 @max-3xl:[&>*+*]:mt-3 ${columns[count] ?? ''}`}>
                        {plans?.map((p, i) => (
                            <div
                                key={i}
                                className={`row-span-6 grid grid-rows-subgrid gap-y-0 p-7 @3xl:p-9 ${p.featured ? 'bg-primary text-primary-foreground' : 'border-2 border-border'}`}
                            >
                                <h3 className="text-2xl font-extrabold leading-tight [font-stretch:88%]">{p.name}</h3>
                                <p className="mt-1 text-pretty text-lg font-medium">{p.description}</p>
                                {/* A word ("At cost") must fit the same column a number fills. */}
                                <p
                                    className={`${loud} mt-10 self-end leading-[0.8] tracking-[-0.03em] ${p.price.length > 5 ? 'text-[5rem]' : count > 3 ? 'text-[8.5rem]' : 'text-[8.5rem] @6xl:text-[10rem]'}`}
                                >
                                    {p.price}
                                </p>
                                <p className="mt-4 min-h-7 text-lg font-bold">{p.period}</p>
                                <ul className="mt-7 grid content-start gap-3 border-t-2 border-current pt-6 text-lg font-medium">
                                    {p.features?.map((f, i) => (
                                        <li key={i} className="flex gap-3">
                                            <Tick className="mt-1.5" />
                                            <span className="min-w-0">{f}</span>
                                        </li>
                                    ))}
                                </ul>
                                {p.ctaHref && p.ctaLabel ? (
                                    <SiteLink
                                        href={p.ctaHref}
                                        className={`${btn} mt-10 self-end ${
                                            p.featured
                                                ? 'bg-primary-foreground text-[hsl(var(--primary))] focus-visible:outline-primary-foreground'
                                                : 'bg-foreground text-background'
                                        }`}
                                    >
                                        {p.ctaLabel}
                                    </SiteLink>
                                ) : (
                                    <span />
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            );
        },

        faq({ title, items }) {
            return (
                <div className={`${band} grid gap-12 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] @5xl:gap-16`}>
                    {title ? <h2 className={h2}>{title}</h2> : <span className="@max-5xl:hidden" />}
                    <div className="border-b-2 border-border">
                        {items?.map((q, i) => (
                            // The first is open: it shows what the others do.
                            <details key={i} open={i === 0} className="otl-answer group border-t-2 border-border">
                                <summary
                                    className={`flex cursor-pointer list-none items-start justify-between gap-8 py-5 text-[1.625rem] font-extrabold leading-[1.1] ${stretch} [font-stretch:80%] hover:[font-stretch:88%] [&::-webkit-details-marker]:hidden ${focusRing}`}
                                >
                                    <span className="text-balance">{q.question}</span>
                                    <Plus className="mt-1.5 h-5! w-5!" />
                                </summary>
                                <p className="max-w-[40rem] text-pretty pb-8 text-lg font-medium leading-relaxed text-muted-foreground">
                                    {q.answer}
                                </p>
                            </details>
                        ))}
                    </div>
                </div>
            );
        },

        cta({ title, subtitle, actions }) {
            const size = byLength(title, [
                'text-[clamp(4rem,17cqi,17rem)]',
                'text-[clamp(3.5rem,12cqi,13rem)]',
                'text-[clamp(3rem,9cqi,10rem)]',
                'text-[clamp(2.5rem,7cqi,7.5rem)]',
            ]);
            return (
                <div className="bg-primary text-primary-foreground">
                    <div className={`${wrap} py-16 @5xl:py-24`}>
                        <h2 className={`${loud} text-balance leading-[0.87] tracking-[-0.02em] ${size}`}>{title}</h2>
                        {(subtitle || actions?.length) && (
                            <div className="mt-12 flex flex-wrap items-center gap-x-10 gap-y-6">
                                {actions?.length ? (
                                    <div className="flex flex-wrap gap-3">
                                        {actions.map((a: Action, i) => (
                                            <SiteLink
                                                key={i}
                                                href={a.href}
                                                className={`group/w inline-flex min-h-16 items-center px-8 text-xl font-extrabold ${focusRing} focus-visible:outline-primary-foreground ${
                                                    i === 0
                                                        ? 'bg-primary-foreground text-[hsl(var(--primary))]'
                                                        : 'border-2 border-primary-foreground'
                                                }`}
                                            >
                                                <Elastic>{a.label}</Elastic>
                                            </SiteLink>
                                        ))}
                                    </div>
                                ) : null}
                                {subtitle && (
                                    <p className="max-w-md text-pretty text-xl font-semibold leading-snug">
                                        {subtitle}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            );
        },

        contact({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className={`${band} grid gap-12 @5xl:grid-cols-2 @5xl:gap-16`}>
                    <div className="grid content-start gap-7">
                        <h2 className={h2}>{title || 'Get in touch'}</h2>
                        {subtitle && (
                            <p className="max-w-[32rem] text-pretty text-xl font-medium leading-snug text-muted-foreground @3xl:text-2xl @3xl:leading-snug">
                                {subtitle}
                            </p>
                        )}
                    </div>
                    <LeadForm kind="contact" buttonLabel={buttonLabel} successMessage={successMessage} classes={form} />
                </div>
            );
        },

        signup({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className="bg-muted">
                    <div className={`${wrap} grid gap-10 py-16 @5xl:py-20`}>
                        <div className="grid gap-5">
                            {title && <h2 className={h2}>{title}</h2>}
                            {subtitle && (
                                <p className="max-w-[40rem] text-pretty text-xl font-medium leading-snug @3xl:text-2xl @3xl:leading-snug">
                                    {subtitle}
                                </p>
                            )}
                        </div>
                        <div className="max-w-[52rem]">
                            <LeadForm
                                kind="signup"
                                buttonLabel={buttonLabel}
                                successMessage={successMessage}
                                classes={form}
                            />
                        </div>
                    </div>
                </div>
            );
        },

        text({ title, body }) {
            return (
                <div className={`${band} grid gap-10 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] @5xl:gap-16`}>
                    {title ? <h2 className={h2}>{title}</h2> : <span className="@max-5xl:hidden" />}
                    <div className="grid max-w-[42rem] content-start gap-6 text-pretty text-xl font-medium leading-[1.55]">
                        {paragraphs(body).map((p, i) => (
                            <p
                                key={i}
                                className={
                                    i === 0
                                        ? 'text-2xl font-bold leading-[1.35] [font-stretch:92%] @3xl:text-[1.75rem]'
                                        : 'text-muted-foreground'
                                }
                            >
                                {p}
                            </p>
                        ))}
                    </div>
                </div>
            );
        },
    },
};
