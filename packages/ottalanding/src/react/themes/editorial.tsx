import { safeImageProps } from '@ottabase/utils/sanitize';
// Editorial: a magazine on rose paper, one serif in every size. The contents run down the side
// with a line that fills as you read; prices are set like a menu, questions like an interview, the
// signup is a coupon and the closing ask is the back cover.

import {
    byLength,
    focusRing,
    isCurrent,
    LOGO_SIZES,
    paragraphs,
    SHARED_CSS,
    SiteBrand,
    SiteLink,
    type Action,
    type ThemeComponents,
} from '../shared';
import { LeadForm, type LeadFormClasses } from '../lead-form';
import { MobileMenu, type MobileMenuClasses } from '../mobile-menu';
import { SchemeToggle } from '../scheme-toggle';

const column = 'mx-auto w-full max-w-[68rem] px-6 @3xl:px-12';
/** A part of the issue: a rule across the column, the heading beside or above its text. */
const part = `${column} py-3`;
const inner = 'border-t border-foreground pt-6 pb-16 @5xl:pb-24';
const split = 'grid gap-x-14 gap-y-8 @6xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]';
const h2 = 'text-balance font-heading text-[2.25rem] font-normal leading-[1.04] tracking-[-0.025em]';
const deck = 'text-pretty text-xl italic leading-snug text-muted-foreground';
/** A link in running type: its line thickens under the pointer. */
const link = `bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-[position:0_100%] bg-no-repeat pb-0.5 transition-[background-size] duration-200 hover:bg-[length:100%_3px] ${focusRing}`;
const btn = `inline-flex min-h-12 items-center justify-center bg-foreground px-7 py-3 text-lg leading-tight text-background transition-colors duration-150 hover:bg-primary hover:text-primary-foreground ${focusRing}`;

const form: LeadFormClasses = {
    input: 'w-full border-0 border-b border-input bg-transparent px-0 py-2.5 text-xl transition-colors placeholder:text-muted-foreground placeholder:italic hover:border-foreground focus:border-foreground focus:shadow-[0_1px_0_hsl(var(--foreground))] focus:outline-hidden aria-invalid:border-destructive',
    button: `${btn} justify-self-start disabled:cursor-progress`,
    label: 'text-lg italic text-muted-foreground',
    note: 'text-2xl italic leading-snug',
    error: 'text-base text-destructive',
    row: 'flex flex-col gap-5 @2xl:flex-row @2xl:flex-wrap @2xl:items-start @2xl:gap-8',
};

const menu: MobileMenuClasses = {
    button: 'text-lg italic',
    panel: 'grid border-y border-foreground bg-background px-6 pb-8 pt-3',
    link: 'border-b border-border py-4 text-[1.75rem] leading-tight tracking-[-0.02em] aria-[current=page]:italic',
    cta: `${btn} mt-7`,
};

/* The rail's line fills with the page's scroll, where the browser can tie the two together. */
const EDITORIAL_CSS = `
.otl-read { display: none; }
@supports (animation-timeline: scroll()) {
    .otl-read { display: block; transform-origin: top; animation: otl-read linear both; animation-timeline: scroll(root); }
}
@keyframes otl-read { from { transform: scaleY(0); } to { transform: scaleY(1); } }
.otl-cap::first-letter {
    float: left; margin: 0.06em 0.09em -0.1em 0; font-size: 4.9em; line-height: 0.76; font-weight: 500;
    color: hsl(var(--primary));
}
`;

function Actions({ actions }: { actions?: Action[] }) {
    if (!actions?.length) return null;
    return (
        <p className="flex flex-wrap items-center gap-x-8 gap-y-4 text-xl">
            {actions.map((a, i) => (
                <SiteLink key={i} href={a.href} className={i === 0 ? btn : link}>
                    {a.label}
                </SiteLink>
            ))}
        </p>
    );
}

/** "A, B, C and D" */
function sentence(names: string[]): string {
    if (names.length <= 1) return names.join('');
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function Byline({ author, role }: { author: string; role?: string }) {
    return (
        <figcaption className="text-lg">
            {author}
            {role && <span className="italic text-muted-foreground">, {role}</span>}
        </figcaption>
    );
}

export const editorial: ThemeComponents = {
    Shell({ site, currentPath, children }) {
        const cta =
            site.navCtaHref && site.navCtaLabel ? { href: site.navCtaHref, label: site.navCtaLabel } : undefined;
        return (
            <div className="@4xl:grid @4xl:grid-cols-[15rem_minmax(0,1fr)] @7xl:grid-cols-[18rem_minmax(0,1fr)]">
                <style>{SHARED_CSS + EDITORIAL_CSS}</style>
                <aside className="z-40 border-b border-foreground bg-background @max-4xl:sticky @max-4xl:top-0 @4xl:sticky @4xl:top-0 @4xl:h-screen @4xl:self-start @4xl:border-b-0 @4xl:border-r @4xl:border-border">
                    <span
                        aria-hidden
                        className="absolute inset-y-0 -right-px hidden w-px bg-foreground @4xl:block otl-read"
                    />
                    <div className="flex h-16 items-center justify-between px-6 @4xl:h-full @4xl:flex-col @4xl:items-start @4xl:justify-start @4xl:overflow-y-auto @4xl:px-9 @4xl:pb-7 @4xl:pt-11">
                        <SiteLink
                            href="/"
                            className={`min-w-0 text-[1.75rem] font-medium leading-none tracking-[-0.03em] @max-4xl:truncate @4xl:text-[2.125rem] ${focusRing}`}
                        >
                            <SiteBrand site={site} logoClassName="h-9" />
                        </SiteLink>
                        {site.tagline && (
                            <p className="mt-4 hidden text-pretty text-[1.0625rem] italic leading-snug text-muted-foreground @4xl:block">
                                {site.tagline}
                            </p>
                        )}
                        <nav className="mt-14 hidden w-full flex-col @4xl:flex" aria-label="Contents">
                            {site.nav?.map((l, i) => (
                                <SiteLink
                                    key={i}
                                    href={l.href}
                                    aria-current={isCurrent(l.href, currentPath) ? 'page' : undefined}
                                    className={`group/nav flex items-center py-1.5 text-xl leading-tight aria-[current=page]:italic ${focusRing}`}
                                >
                                    {/* The line comes out from the margin and moves the word along. */}
                                    <span
                                        aria-hidden
                                        className="mr-0 h-px w-0 bg-current transition-[width,margin] duration-200 group-hover/nav:mr-3 group-hover/nav:w-6 group-aria-[current=page]/nav:mr-3 group-aria-[current=page]/nav:w-6 motion-reduce:transition-none"
                                    />
                                    {l.label}
                                </SiteLink>
                            ))}
                        </nav>
                        {cta && (
                            <SiteLink href={cta.href} className={`${link} mt-9 hidden text-xl @4xl:inline`}>
                                {cta.label}
                            </SiteLink>
                        )}
                        <div className="flex shrink-0 items-center gap-3 @4xl:-ml-2.5 @4xl:mt-auto @4xl:pt-8">
                            <SchemeToggle />
                            <MobileMenu
                                links={site.nav}
                                cta={cta}
                                currentPath={currentPath}
                                className="@4xl:hidden"
                                classes={menu}
                            />
                        </div>
                    </div>
                </aside>
                <div className="min-w-0">
                    <main>{children}</main>
                    <footer className={`${column} pb-14 pt-10`}>
                        <div className="grid gap-6 border-t border-border pt-7 text-lg @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-baseline">
                            <nav className="-my-1.5 flex flex-wrap gap-x-7" aria-label="Footer">
                                {site.footerLinks?.map((l, i) => (
                                    <SiteLink key={i} href={l.href} className="group/f py-1.5">
                                        <span className={link}>{l.label}</span>
                                    </SiteLink>
                                ))}
                            </nav>
                            {site.footerNote && <p className="italic text-muted-foreground">{site.footerNote}</p>}
                        </div>
                    </footer>
                </div>
            </div>
        );
    },

    sections: {
        hero({ eyebrow, title, subtitle, actions, image, imageAlt, lead }) {
            // The page's first hero carries its one <h1>; any later hero is a section heading.
            const HeroTag = lead === false ? 'h2' : 'h1';
            // The 68rem column, less its 3rem gutters.
            const img = safeImageProps(image, '(min-width: 68rem) 62rem, 100vw');
            const size = byLength(title, [
                'text-[clamp(3.5rem,10cqi,9rem)]',
                'text-[clamp(3rem,8cqi,7.5rem)]',
                'text-[clamp(2.625rem,6cqi,5.5rem)]',
                'text-[clamp(2.25rem,4.4cqi,4rem)]',
            ]);
            return (
                <div className={`${column} pb-16 pt-12 @3xl:pt-20 @5xl:pb-24`}>
                    {eyebrow && <p className="mb-8 text-xl italic text-muted-foreground">{eyebrow}</p>}
                    <HeroTag
                        className={`-ml-[0.04em] text-balance font-heading font-normal leading-[0.92] tracking-[-0.045em] ${size}`}
                    >
                        {title}
                    </HeroTag>
                    {(subtitle || actions?.length) && (
                        <div className="mt-10 flex flex-wrap items-end justify-between gap-x-14 gap-y-8 @3xl:mt-14">
                            {subtitle && (
                                <p className="max-w-[36rem] flex-[1_1_24rem] text-pretty text-[1.375rem] leading-[1.42] @3xl:text-[1.625rem]">
                                    {subtitle}
                                </p>
                            )}
                            <Actions actions={actions} />
                        </div>
                    )}
                    {img && (
                        <img
                            {...img}
                            alt={imageAlt ?? ''}
                            // The lead hero's image is above the fold: load it at once.
                            loading={lead === false ? 'lazy' : undefined}
                            decoding="async"
                            className="mt-14 w-full"
                        />
                    )}
                </div>
            );
        },

        logos({ title, items }) {
            if (!items?.length) return null;
            const withImages = items.flatMap((l) => {
                const img = safeImageProps(l.logo, LOGO_SIZES);
                return img ? [{ name: l.name, img }] : [];
            });
            return (
                <div className={part}>
                    <div className="border-t border-foreground pb-14 pt-6">
                        <p className="max-w-[52rem] text-pretty text-[clamp(1.625rem,3.2cqi,2.5rem)] leading-[1.22] tracking-[-0.02em]">
                            {title ? `${title} ` : ''}
                            <span className="italic">{sentence(items.map((l) => l.name))}</span>.
                        </p>
                        {withImages.length > 0 && (
                            <div className="mt-9 flex flex-wrap items-center gap-x-10 gap-y-6">
                                {withImages.map((l, i) => (
                                    <img
                                        key={i}
                                        {...l.img}
                                        alt={l.name}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-7 w-auto opacity-80 brightness-0 [[data-scheme=dark]_&]:invert"
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            );
        },

        features({ title, subtitle, items }) {
            return (
                <div className={part}>
                    <div className={`${inner} ${split}`}>
                        <div className="grid content-start gap-4 @6xl:sticky @6xl:top-10 @6xl:self-start">
                            {title && <h2 className={h2}>{title}</h2>}
                            {subtitle && <p className={deck}>{subtitle}</p>}
                        </div>
                        <dl className="divide-y divide-border">
                            {items?.map((f, i) => (
                                <div
                                    key={i}
                                    className="grid gap-x-10 gap-y-2 py-6 first:pt-1 @3xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]"
                                >
                                    <dt className="min-w-0 hyphens-auto text-balance text-[1.625rem] [overflow-wrap:anywhere] leading-[1.12] tracking-[-0.02em]">
                                        {f.title}
                                    </dt>
                                    <dd className="max-w-[30rem] text-pretty text-lg leading-relaxed text-muted-foreground">
                                        {f.description}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>
            );
        },

        testimonials({ title, items }) {
            const [first, ...rest] = items ?? [];
            if (!first) return null;
            return (
                <div className={part}>
                    <div className={inner}>
                        {title && <h2 className="text-xl italic text-muted-foreground">{title}</h2>}
                        <figure className="mt-10 grid gap-7 @3xl:mt-14">
                            <blockquote className="max-w-[56rem] text-pretty text-[clamp(2.125rem,5cqi,4.25rem)] font-light italic leading-[1.04] tracking-[-0.03em]">
                                <span aria-hidden className="float-left -ml-[0.4em] w-[0.4em] @max-3xl:ml-0">
                                    “
                                </span>
                                {first.quote}”
                            </blockquote>
                            <Byline {...first} />
                        </figure>
                        {rest.length > 0 && (
                            <div className="mt-16 grid gap-y-10 @3xl:grid-cols-2 @3xl:gap-x-14">
                                {rest.map((t, i) => (
                                    <figure key={i} className="grid content-start gap-4 border-t border-border pt-5">
                                        <blockquote className="text-pretty text-[1.5rem] leading-[1.3] tracking-[-0.01em]">
                                            “{t.quote}”
                                        </blockquote>
                                        <Byline {...t} />
                                    </figure>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            );
        },

        pricing({ title, subtitle, plans }) {
            return (
                <div className={part}>
                    <div className={`${inner} ${split}`}>
                        <div className="grid content-start gap-4">
                            {title && <h2 className={h2}>{title}</h2>}
                            {subtitle && <p className={deck}>{subtitle}</p>}
                        </div>
                        <div className="grid gap-12">
                            {plans?.map((p, i) => (
                                <div key={i}>
                                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                        <h3 className="text-[2rem] leading-none tracking-[-0.025em]">
                                            {p.name}
                                            {p.featured && (
                                                <span className="ml-3 text-xl italic tracking-normal text-muted-foreground">
                                                    our pick
                                                </span>
                                            )}
                                        </h3>
                                        {/* The dotted leader of a menu, from the name to its price. */}
                                        <span
                                            aria-hidden
                                            className="min-w-6 flex-1 -translate-y-1 border-b-2 border-dotted border-input"
                                        />
                                        <p className="text-[2rem] leading-none tracking-[-0.025em] tabular-nums">
                                            {p.price}
                                            {p.period && (
                                                <span className="ml-2 text-lg italic tracking-normal text-muted-foreground @max-2xl:hidden">
                                                    {p.period}
                                                </span>
                                            )}
                                        </p>
                                    </div>
                                    <div className="mt-3 grid max-w-[34rem] gap-2 text-lg leading-relaxed">
                                        {/* On a phone the leader needs the room, so the period joins the text. */}
                                        {p.period && (
                                            <p className="italic text-muted-foreground @2xl:hidden">{p.period}</p>
                                        )}
                                        {p.description && <p className="text-pretty">{p.description}</p>}
                                        {p.features?.length ? (
                                            <p className="text-pretty italic text-muted-foreground">
                                                {p.features.map((f) => f.replace(/[.\s]*$/, '.')).join(' ')}
                                            </p>
                                        ) : null}
                                        {p.ctaHref && p.ctaLabel && (
                                            <p className="mt-1">
                                                <SiteLink href={p.ctaHref} className={link}>
                                                    {p.ctaLabel}
                                                </SiteLink>
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            );
        },

        faq({ title, items }) {
            return (
                <div className={part}>
                    <div className={inner}>
                        {title && <h2 className={h2}>{title}</h2>}
                        <dl className="mt-10 gap-14 [column-rule:1px_solid_hsl(var(--border))] @5xl:columns-2">
                            {items?.map((q, i) => (
                                <div key={i} className="mb-9 break-inside-avoid">
                                    <dt className="text-balance text-[1.5rem] font-medium italic leading-[1.18] tracking-[-0.015em]">
                                        {q.question}
                                    </dt>
                                    <dd className="mt-2.5 text-pretty text-lg leading-relaxed text-muted-foreground">
                                        {q.answer}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>
            );
        },

        cta({ title, subtitle, actions }) {
            return (
                <div className="bg-primary text-primary-foreground">
                    <div className={`${column} py-20 @3xl:py-28`}>
                        <h2 className="-ml-[0.03em] max-w-[56rem] text-balance font-heading text-[clamp(2.75rem,7cqi,6.25rem)] font-light italic leading-[0.96] tracking-[-0.04em]">
                            {title}
                        </h2>
                        {(subtitle || actions?.length) && (
                            <div className="mt-10 flex flex-wrap items-center gap-x-12 gap-y-7">
                                {actions?.map((a, i) => (
                                    <SiteLink
                                        key={i}
                                        href={a.href}
                                        className={
                                            i === 0
                                                ? `inline-flex min-h-12 items-center bg-primary-foreground px-7 py-3 text-lg leading-tight text-[hsl(var(--primary))] transition-colors duration-150 hover:bg-background hover:text-foreground ${focusRing} focus-visible:outline-primary-foreground`
                                                : `${link} text-xl focus-visible:outline-primary-foreground`
                                        }
                                    >
                                        {a.label}
                                    </SiteLink>
                                ))}
                                {subtitle && (
                                    <p className="max-w-[26rem] text-pretty text-xl leading-snug">{subtitle}</p>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            );
        },

        contact({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className={part}>
                    <div className={`${inner} ${split}`}>
                        <div className="grid content-start gap-4">
                            <h2 className={h2}>{title || 'Write to us'}</h2>
                            {subtitle && <p className={deck}>{subtitle}</p>}
                        </div>
                        <div className="max-w-[36rem]">
                            <LeadForm
                                kind="contact"
                                buttonLabel={buttonLabel}
                                successMessage={successMessage}
                                classes={form}
                            />
                        </div>
                    </div>
                </div>
            );
        },

        signup({ title, subtitle, buttonLabel, successMessage }) {
            return (
                <div className={`${column} py-10 @5xl:pb-24`}>
                    {/* A coupon: dashed where you would cut it out. */}
                    <div className="grid gap-9 border-2 border-dashed border-input p-7 @3xl:p-12 @5xl:grid-cols-2 @5xl:items-end @5xl:gap-16">
                        <div className="grid gap-3">
                            {title && <h2 className={h2}>{title}</h2>}
                            {subtitle && <p className={deck}>{subtitle}</p>}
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
                <article className={part}>
                    <div className={`${inner} ${split}`}>
                        {title ? <h2 className={h2}>{title}</h2> : <span className="@max-6xl:hidden" />}
                        <div className="max-w-[38rem] text-pretty text-[1.3125rem] leading-[1.62]">
                            {paragraphs(body).map((p, i) => (
                                // Only a paragraph long enough to hold the capital's three lines gets one.
                                <p key={i} className={i > 0 ? 'mt-0 indent-7' : p.length > 160 ? 'otl-cap' : undefined}>
                                    {p}
                                </p>
                            ))}
                        </div>
                    </div>
                </article>
            );
        },
    },
};
