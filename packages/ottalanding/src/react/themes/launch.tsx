import { getInitials } from '@ottabase/utils/string';
import { safeImageProps } from '@ottabase/utils/sanitize';
// Launch: cobalt on white. One figure carries the theme, a row of bars climbing to the right: it
// fills the empty side of the hero, counts through the features and closes the page. Everything
// else is quiet: hairlines, big tight headings, one plan filled in.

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
import { Climb, Step } from './launch-figures';

const wrap = 'mx-auto w-full max-w-[78rem] px-5 @3xl:px-10';
const band = `${wrap} py-20 @5xl:py-28`;
const h2 = 'text-balance font-heading text-4xl font-bold leading-[1.02] tracking-[-0.035em] @3xl:text-5xl';
const lead = 'text-pretty text-lg leading-relaxed text-muted-foreground';
const press = `inline-flex items-center justify-center rounded-lg font-semibold leading-tight transition-[background-color,border-color,transform] duration-150 active:translate-y-px ${focusRing}`;
const btn = `${press} min-h-12 px-6 py-3 text-base`;
const filled =
    'bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,hsl(var(--primary)),hsl(var(--foreground))_18%)]';
const btnPrimary = `${btn} ${filled}`;
const btnSecondary = `${btn} border border-input bg-background text-foreground hover:border-foreground hover:bg-muted`;

const form: LeadFormClasses = {
    input: 'w-full rounded-lg border border-input bg-card px-4 py-3 text-base transition-colors placeholder:text-muted-foreground hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive',
    button: `${btnPrimary} disabled:cursor-progress`,
    label: 'text-sm font-semibold',
    note: 'rounded-lg bg-muted px-5 py-4 text-lg font-semibold',
    error: 'text-sm font-medium text-destructive',
};

const menu: MobileMenuClasses = {
    button: 'rounded-md px-2 text-sm font-semibold',
    panel: 'grid border-b border-border bg-background px-5 pb-6 pt-2 shadow-lg',
    link: 'border-b border-border py-4 font-heading text-2xl font-semibold tracking-[-0.02em] aria-[current=page]:text-muted-foreground',
    cta: `${btnPrimary} mt-6`,
};

/* A bar grows from the baseline when the page opens; under the pointer it and its neighbours reach a little higher. */
const CLIMB_CSS = `
.otl-climb { align-items: flex-end; }
.otl-climb i {
    /* A pixel over the neighbour and the floor: a fractional height would leave a hairline of ground there. */
    flex: 1; margin: 0 -1px -1px 0; height: var(--h); transform-origin: bottom; transition: transform 520ms cubic-bezier(0.2, 0.9, 0.2, 1);
    background: color-mix(in oklab, var(--bar, hsl(var(--primary))) var(--m), var(--ground, hsl(var(--background))));
    animation: otl-climb 900ms calc(var(--i) * 22ms) cubic-bezier(0.16, 1, 0.3, 1) backwards;
}
@keyframes otl-climb { from { transform: scaleY(0); } }
.otl-climb i:hover { transform: scaleY(1.16); transition-duration: 120ms; }
.otl-climb i:hover + i, .otl-climb i:has(+ i:hover) { transform: scaleY(1.08); transition-duration: 160ms; }
@media (prefers-reduced-motion: reduce) { .otl-climb i { animation: none; transition: none; } }
`;

function Actions({ actions }: { actions?: Action[] }) {
    if (!actions?.length) return null;
    return (
        <div className="flex flex-wrap gap-3">
            {actions.map((a, i) => (
                <SiteLink key={i} href={a.href} className={i === 0 ? btnPrimary : btnSecondary}>
                    {a.label}
                </SiteLink>
            ))}
        </div>
    );
}

function Heading({ title, subtitle, wide }: { title?: string; subtitle?: string; wide?: boolean }) {
    if (!title && !subtitle) return null;
    return (
        <div
            className={
                wide
                    ? 'grid gap-5 @5xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] @5xl:items-end @5xl:gap-16'
                    : 'grid content-start gap-5'
            }
        >
            {title && <h2 className={h2}>{title}</h2>}
            {subtitle && <p className={`${lead} max-w-[34rem]`}>{subtitle}</p>}
        </div>
    );
}

function Portrait({ image, name }: { image: Parameters<typeof safeImageProps>[0]; name: string }) {
    const img = safeImageProps(image, AVATAR_SIZES);
    return img ? (
        <img {...img} alt="" loading="lazy" decoding="async" className="h-10 w-10 rounded-full object-cover" />
    ) : (
        <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-bold"
        >
            {getInitials(name)}
        </span>
    );
}

function Byline({
    author,
    role,
    avatar,
}: {
    author: string;
    role?: string;
    avatar?: Parameters<typeof safeImageProps>[0];
}) {
    return (
        <figcaption className="flex items-center gap-3 text-sm leading-snug">
            <Portrait image={avatar} name={author} />
            <span className="min-w-0">
                <span className="block font-semibold">{author}</span>
                {role && <span className="block text-muted-foreground">{role}</span>}
            </span>
        </figcaption>
    );
}

export const launch: ThemeComponents = {
    Shell({ site, currentPath, children }) {
        const cta =
            site.navCtaHref && site.navCtaLabel ? { href: site.navCtaHref, label: site.navCtaLabel } : undefined;
        return (
            <>
                <style>{SHARED_CSS + CLIMB_CSS}</style>
                <header className="sticky top-0 z-40 border-b border-border bg-background">
                    <div className={`${wrap} flex h-16 items-center gap-8`}>
                        <SiteLink
                            href="/"
                            className={`min-w-0 truncate font-heading text-xl font-bold tracking-[-0.03em] ${focusRing}`}
                        >
                            <SiteBrand site={site} />
                        </SiteLink>
                        <nav className="hidden h-full items-stretch gap-7 @4xl:flex" aria-label="Main">
                            {site.nav?.map((l, i) => (
                                <SiteLink
                                    key={i}
                                    href={l.href}
                                    aria-current={isCurrent(l.href, currentPath) ? 'page' : undefined}
                                    className={`relative inline-flex items-center text-[0.9375rem] font-medium text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-left after:scale-x-0 after:bg-primary after:transition-transform after:duration-200 hover:text-foreground hover:after:scale-x-100 aria-[current=page]:text-foreground aria-[current=page]:after:scale-x-100 ${focusRing}`}
                                >
                                    {l.label}
                                </SiteLink>
                            ))}
                        </nav>
                        <div className="ml-auto flex shrink-0 items-center gap-2">
                            <SchemeToggle />
                            {cta && (
                                <SiteLink
                                    href={cta.href}
                                    className={`${press} ${filled} hidden! min-h-10 px-4 py-2 text-[0.9375rem] @4xl:inline-flex!`}
                                >
                                    {cta.label}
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
                <footer className="border-t border-border">
                    <div
                        className={`${wrap} grid gap-x-16 gap-y-10 py-14 @4xl:grid-cols-[minmax(0,1fr)_auto] @4xl:items-end`}
                    >
                        <div>
                            <p className="font-heading text-2xl font-bold tracking-[-0.03em]">{site.name}</p>
                            {site.tagline && <p className="mt-1.5 max-w-md text-muted-foreground">{site.tagline}</p>}
                        </div>
                        <nav
                            className="-my-2 flex flex-wrap gap-x-7 text-[0.9375rem] font-medium @4xl:justify-end"
                            aria-label="Footer"
                        >
                            {site.footerLinks?.map((l, i) => (
                                <SiteLink
                                    key={i}
                                    href={l.href}
                                    className={`py-2 decoration-primary decoration-2 underline-offset-[6px] hover:underline ${focusRing}`}
                                >
                                    {l.label}
                                </SiteLink>
                            ))}
                        </nav>
                        {site.footerNote && (
                            <p className="border-t border-border pt-5 text-sm text-muted-foreground @4xl:col-span-2">
                                {site.footerNote}
                            </p>
                        )}
                    </div>
                </footer>
            </>
        );
    },

    sections: {
        hero({ eyebrow, title, subtitle, actions, image, imageAlt, lead: isLead }) {
            // The page's first hero carries its one <h1>; any later hero is a section heading.
            const HeroTag = isLead === false ? 'h2' : 'h1';
            // The 78rem column, less its 2.5rem gutters.
            const img = safeImageProps(image, '(min-width: 78rem) 73rem, 100vw');
            const size = byLength(title, [
                'text-[clamp(3.25rem,9cqi,8rem)]',
                'text-[clamp(2.875rem,7cqi,6.25rem)]',
                'text-[clamp(2.5rem,5.4cqi,4.75rem)]',
                'text-[clamp(2.125rem,4.2cqi,3.5rem)]',
            ]);
            return (
                <div className="relative isolate">
                    <div
                        className={`${wrap} pointer-events-none relative z-10 pt-16 @4xl:pt-24 ${img ? 'pb-14' : 'pb-10 @4xl:pb-32'}`}
                    >
                        {/* Room for the bars on the right: the words keep to their own side. */}
                        <div className={`pointer-events-auto ${img ? 'max-w-[58rem]' : 'max-w-[50rem]'}`}>
                            {eyebrow && <p className="mb-5 text-base font-semibold">{eyebrow}</p>}
                            <HeroTag
                                className={`text-balance font-heading font-extrabold leading-[0.96] tracking-[-0.035em] ${size}`}
                            >
                                {title}
                            </HeroTag>
                            {subtitle && (
                                <p className="mt-7 max-w-[34rem] text-pretty text-lg leading-relaxed text-muted-foreground @3xl:text-xl @3xl:leading-relaxed">
                                    {subtitle}
                                </p>
                            )}
                            {actions?.length ? (
                                <div className="mt-9">
                                    <Actions actions={actions} />
                                </div>
                            ) : null}
                        </div>
                    </div>
                    {img ? (
                        <div className={`${wrap} relative pb-16 @4xl:pb-24`}>
                            <Climb className="absolute inset-x-0 bottom-0 -z-10 mx-[calc(50%-50cqi)] flex h-[78%]" />
                            <img
                                {...img}
                                alt={imageAlt ?? ''}
                                // The lead hero's image is above the fold: load it at once.
                                loading={isLead === false ? 'lazy' : undefined}
                                decoding="async"
                                className="w-full rounded-xl border border-border bg-card shadow-xl"
                            />
                        </div>
                    ) : (
                        <>
                            <Climb
                                bars={34}
                                className="absolute inset-x-0 bottom-0 -z-0 hidden h-[calc(100%-3rem)] @4xl:flex"
                            />
                            <Climb bars={16} className="flex h-40 @4xl:hidden" />
                        </>
                    )}
                </div>
            );
        },

        logos({ title, items }) {
            if (!items?.length) return null;
            return (
                <div className="border-b border-border">
                    <div className={`${wrap} flex flex-wrap items-center gap-x-10 gap-y-4 py-7`}>
                        {title && <p className="text-[0.9375rem] text-muted-foreground @max-3xl:basis-full">{title}</p>}
                        <ul className="flex flex-1 flex-wrap items-center justify-between gap-x-10 gap-y-4 @max-3xl:justify-start">
                            {items.map((l, i) => {
                                const img = safeImageProps(l.logo, LOGO_SIZES);
                                return (
                                    <li key={i} className="font-heading text-xl font-semibold tracking-[-0.02em]">
                                        {img ? (
                                            <img
                                                {...img}
                                                alt={l.name}
                                                loading="lazy"
                                                decoding="async"
                                                className="h-7 w-auto opacity-80 brightness-0 [[data-scheme=dark]_&]:invert"
                                            />
                                        ) : (
                                            l.name
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
            );
        },

        features({ title, subtitle, items }) {
            return (
                <div className={band}>
                    <Heading title={title} subtitle={subtitle} wide />
                    <dl className="mt-14 grid gap-x-10 gap-y-10 @2xl:grid-cols-2 @2xl:gap-y-12 @5xl:grid-cols-3">
                        {items?.map((f, i) => (
                            <div key={i} className="border-t border-foreground pt-6">
                                <dt className="flex items-end justify-between gap-6 @2xl:grid @2xl:justify-start">
                                    <span className="shrink-0 @max-2xl:order-1">
                                        <Step index={i} of={items.length} />
                                    </span>
                                    <span className="min-w-0 hyphens-auto text-balance font-heading text-[1.5rem] font-bold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere]">
                                        {f.title}
                                    </span>
                                </dt>
                                <dd className="mt-2.5 max-w-[24rem] text-pretty leading-relaxed text-muted-foreground">
                                    {f.description}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            );
        },

        testimonials({ title, items }) {
            const [first, ...rest] = items ?? [];
            if (!first) return null;
            return (
                <div className="bg-muted">
                    <div className={band}>
                        {title && <h2 className="text-lg font-semibold">{title}</h2>}
                        <div
                            className={`mt-8 grid gap-14 ${rest.length ? '@5xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] @5xl:gap-20' : ''}`}
                        >
                            <figure className="grid content-start gap-8">
                                <blockquote className="text-pretty font-heading text-[clamp(1.75rem,3.4cqi,3rem)] font-semibold leading-[1.12] tracking-[-0.03em]">
                                    <span className="-ml-[0.42em] inline-block w-[0.42em] @max-3xl:ml-0 @max-3xl:w-auto">
                                        “
                                    </span>
                                    {first.quote}”
                                </blockquote>
                                <Byline {...first} />
                            </figure>
                            {rest.length > 0 && (
                                <div className="grid content-start divide-y divide-border border-y border-border">
                                    {rest.map((t, i) => (
                                        <figure key={i} className="grid gap-5 py-7">
                                            <blockquote className="text-pretty text-lg leading-relaxed">
                                                “{t.quote}”
                                            </blockquote>
                                            <Byline {...t} />
                                        </figure>
                                    ))}
                                </div>
                            )}
                        </div>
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
                'gap-y-4 @3xl:grid-cols-2 @6xl:grid-cols-4',
            ];
            return (
                <div className={band}>
                    <Heading title={title} subtitle={subtitle} wide />
                    {/* The cards share their rows, so a plan without a description still lines up with its neighbours. */}
                    <div className={`mt-14 grid gap-x-4 @max-3xl:[&>*+*]:mt-4 ${columns[plans?.length ?? 0] ?? ''}`}>
                        {plans?.map((p, i) => {
                            const quiet = p.featured ? 'opacity-85' : 'text-muted-foreground';
                            return (
                                <div
                                    key={i}
                                    className={`row-span-5 grid grid-rows-subgrid gap-y-0 rounded-xl p-7 @3xl:p-9 ${p.featured ? 'bg-primary text-primary-foreground' : 'border border-border'}`}
                                >
                                    <h3 className="font-heading text-xl font-bold tracking-[-0.02em]">{p.name}</h3>
                                    <p className={`mt-1.5 text-pretty ${quiet}`}>{p.description}</p>
                                    <p className="mt-10 flex flex-wrap content-end items-baseline gap-x-2.5 gap-y-1">
                                        <span className="font-heading text-6xl font-extrabold leading-none tracking-[-0.05em] tabular-nums">
                                            {p.price}
                                        </span>
                                        {p.period && <span className={quiet}>{p.period}</span>}
                                    </p>
                                    <ul className="mt-8 grid content-start gap-3">
                                        {p.features?.map((f, i) => (
                                            <li key={i} className="flex gap-3">
                                                <Tick className="mt-1" />
                                                <span className="min-w-0">{f}</span>
                                            </li>
                                        ))}
                                    </ul>
                                    {p.ctaHref && p.ctaLabel ? (
                                        <SiteLink
                                            href={p.ctaHref}
                                            className={`mt-10 self-end ${
                                                p.featured
                                                    ? `${btn} bg-primary-foreground text-[hsl(var(--primary))] hover:bg-[color-mix(in_oklab,hsl(var(--primary-foreground)),hsl(var(--primary))_12%)] focus-visible:outline-primary-foreground`
                                                    : btnSecondary
                                            }`}
                                        >
                                            {p.ctaLabel}
                                        </SiteLink>
                                    ) : (
                                        <span />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            );
        },

        faq({ title, items }) {
            return (
                <div className="border-t border-border">
                    <div className={`${band} grid gap-10 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] @5xl:gap-20`}>
                        <div className="@5xl:sticky @5xl:top-28 @5xl:self-start">
                            <Heading title={title} />
                        </div>
                        <div className="divide-y divide-border border-y border-border">
                            {items?.map((q, i) => (
                                // The first is open: it shows what the others do.
                                <details key={i} open={i === 0} className="otl-answer group">
                                    <summary
                                        className={`flex cursor-pointer list-none items-baseline justify-between gap-8 py-5 text-lg font-semibold transition-colors [&::-webkit-details-marker]:hidden ${focusRing}`}
                                    >
                                        <span className="text-pretty">{q.question}</span>
                                        <Plus className="translate-y-0.5 text-primary" />
                                    </summary>
                                    <p className="max-w-[38rem] text-pretty pb-7 pr-10 leading-relaxed text-muted-foreground">
                                        {q.answer}
                                    </p>
                                </details>
                            ))}
                        </div>
                    </div>
                </div>
            );
        },

        cta({ title, subtitle, actions }) {
            return (
                <div className="relative isolate overflow-hidden bg-primary text-primary-foreground">
                    <Climb
                        bars={34}
                        className="absolute inset-x-0 bottom-0 -z-10 flex h-36 opacity-20 @4xl:h-full"
                        style={
                            {
                                '--bar': 'hsl(var(--primary-foreground))',
                                '--ground': 'hsl(var(--primary))',
                            } as CSSProperties
                        }
                    />
                    <div className={`${wrap} pointer-events-none pb-44 pt-20 @4xl:py-28 @5xl:py-32`}>
                        <div className="pointer-events-auto max-w-[48rem]">
                            <h2 className="text-balance font-heading text-[clamp(2.5rem,5.4cqi,4.75rem)] font-extrabold leading-[0.98] tracking-[-0.035em]">
                                {title}
                            </h2>
                            {subtitle && (
                                <p className="mt-6 max-w-xl text-pretty text-xl leading-relaxed">{subtitle}</p>
                            )}
                            {actions?.length ? (
                                <div className="mt-10 flex flex-wrap gap-3">
                                    {actions.map((a, i) => (
                                        <SiteLink
                                            key={i}
                                            href={a.href}
                                            className={`${btn} focus-visible:outline-primary-foreground ${
                                                i === 0
                                                    ? 'bg-primary-foreground text-[hsl(var(--primary))] hover:bg-[color-mix(in_oklab,hsl(var(--primary-foreground)),hsl(var(--primary))_12%)]'
                                                    : 'border border-primary-foreground hover:bg-primary-foreground hover:text-[hsl(var(--primary))]'
                                            }`}
                                        >
                                            {a.label}
                                        </SiteLink>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>
            );
        },

        contact({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className="border-t border-border">
                    <div className={`${band} grid gap-12 @5xl:grid-cols-2 @5xl:gap-20`}>
                        <Heading title={title || 'Get in touch'} subtitle={subtitle} />
                        <LeadForm
                            kind="contact"
                            buttonLabel={buttonLabel}
                            successMessage={successMessage}
                            classes={form}
                        />
                    </div>
                </div>
            );
        },

        signup({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className="border-t border-border">
                    <div
                        className={`${wrap} grid gap-8 py-16 @5xl:grid-cols-2 @5xl:items-center @5xl:gap-20 @5xl:py-20`}
                    >
                        <div className="grid gap-3">
                            {title && (
                                <h2 className="text-balance font-heading text-3xl font-bold leading-tight tracking-[-0.03em]">
                                    {title}
                                </h2>
                            )}
                            {subtitle && <p className="text-pretty text-muted-foreground">{subtitle}</p>}
                        </div>
                        <LeadForm
                            kind="signup"
                            buttonLabel={buttonLabel}
                            successMessage={successMessage}
                            classes={form}
                        />
                    </div>
                </div>
            );
        },

        text({ title, body }) {
            return (
                <div className="border-t border-border">
                    <div className={`${band} grid gap-8 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] @5xl:gap-20`}>
                        {title ? <h2 className={h2}>{title}</h2> : <span className="@max-5xl:hidden" />}
                        <div className="grid max-w-[40rem] gap-6 text-pretty text-lg leading-[1.7] first:[&>p]:text-xl">
                            {paragraphs(body).map((p, i) => (
                                <p key={i}>{p}</p>
                            ))}
                        </div>
                    </div>
                </div>
            );
        },
    },
};
