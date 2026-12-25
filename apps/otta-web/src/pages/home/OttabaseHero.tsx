import { PluckLine } from '@/components/PluckLine';
import { Button } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import './home.css';

/**
 * The mark at full size. "Otta" is Malayalam for one, the letter is one unbroken stroke, and the product is sixty
 * packages on one line: so the packages sit on it. Pluck the line, touch a stop to read what it does, or repaint the
 * page: theming at runtime is a feature, so the hero does it instead of saying it.
 */
const MARK =
    'M15.5 66A16 16 0 1 1 47.5 66A16 16 0 1 1 15.5 66A48 48 0 0 1 63.5 18A21 16 0 0 1 63.5 50A21 16 0 0 1 63.5 82';

interface Stop {
    /** Where it sits on the line, 0 to 1. */
    at: number;
    /** The same place on the 100 by 100 drawing, for the page before any script runs. */
    x: number;
    y: number;
    /** The side its name is written on. */
    side: 'top' | 'right' | 'bottom' | 'left';
    name: string;
    what: string;
    to: string;
}

const STOPS: Stop[] = [
    {
        at: 0.257,
        x: 31.5,
        y: 82,
        side: 'bottom',
        name: 'Sign-in',
        what: 'Passwords, passkeys, OAuth and magic links, with sessions you can revoke.',
        to: '/demo/auth',
    },
    {
        at: 0.4,
        x: 18.3,
        y: 49.7,
        side: 'left',
        name: 'Tenants',
        what: 'Every account works in an organization. A policy on each model keeps its rows apart on the app’s API.',
        to: '/demo/ottaorm',
    },
    {
        at: 0.49,
        x: 33.4,
        y: 28.6,
        side: 'left',
        name: 'Theming',
        what: 'Brand kits live in the database and repaint the app while it runs.',
        to: '/demo/theming',
    },
    {
        at: 0.6,
        x: 63.2,
        y: 18,
        side: 'top',
        name: 'Editor',
        what: 'A block editor and the renderer for it. The blog is written in it.',
        to: '/demo/ottaeditor',
    },
    {
        at: 0.7,
        x: 84.5,
        y: 33.8,
        side: 'right',
        name: 'Media',
        what: 'Uploads to R2, a library to pick from, and a lightbox to show them in.',
        to: '/demo/medialibrary',
    },
    {
        at: 0.9,
        x: 84.5,
        y: 66,
        side: 'right',
        name: 'Queues',
        what: 'Background jobs with retries, chaining and priorities, on Cloudflare Queues.',
        to: '/demo/cloudflare/queues',
    },
    {
        at: 0.985,
        x: 66.6,
        y: 81.8,
        side: 'bottom',
        name: 'Charts',
        what: 'Lines, bars, funnels, maps of heat and more, drawn in your theme and driven by keyboard too.',
        to: '/demo/charts',
    },
];

export const PAINTS = [
    { id: 'leaf', name: 'Leaf' },
    { id: 'oxide', name: 'Red oxide' },
    { id: 'monsoon', name: 'Monsoon' },
    { id: 'kasavu', name: 'Kasavu gold' },
    { id: 'plum', name: 'Plum' },
] as const;
export type Paint = (typeof PAINTS)[number]['id'];

const LABEL_SIDE: Record<Stop['side'], string> = {
    top: 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
    right: 'left-full top-1/2 ml-1.5 -translate-y-1/2',
    bottom: 'left-1/2 top-full mt-1.5 -translate-x-1/2',
    left: 'right-full top-1/2 mr-3.5 -translate-y-1/2',
};

interface OttabaseHeroProps {
    paint: Paint;
    onPaint: (paint: Paint) => void;
}

export function OttabaseHero({ paint, onPaint }: OttabaseHeroProps) {
    const [active, setActive] = useState<Stop>(STOPS[2]);
    const easing = useRef(0);
    useEffect(() => () => window.clearTimeout(easing.current), []);

    const repaint = (next: Paint) => {
        // The same colour ease the theme switch uses (styles/ui.css): every surface changes together
        const root = document.documentElement;
        root.classList.add('theming');
        onPaint(next);
        window.clearTimeout(easing.current);
        easing.current = window.setTimeout(() => root.classList.remove('theming'), 420);
    };

    return (
        <section
            aria-labelledby="ottabase-hero-heading"
            className="home-stage relative isolate overflow-hidden rounded-[1.75rem] text-foreground shadow-xl"
        >
            <div className="grid items-center gap-x-6 gap-y-10 px-6 pb-8 pt-10 sm:px-10 sm:pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:px-14 lg:py-16">
                <div className="flex max-w-xl flex-col items-start">
                    <h1
                        id="ottabase-hero-heading"
                        className="text-[clamp(2.75rem,7.2vw,5.25rem)] font-bold leading-[0.96] tracking-[-0.055em]"
                    >
                        Ship your thing.
                        <span className="mt-5 block text-[clamp(1.375rem,2.6vw,1.875rem)] font-medium leading-[1.2] tracking-[-0.03em] text-subtle-foreground">
                            Not the thing before the thing. Or the thing after it.
                        </span>
                    </h1>
                    <p className="mt-6 max-w-md text-base leading-relaxed text-muted-foreground">
                        Sign-in, tenants, theming, media and more than 60 packages, already working together on
                        Cloudflare. You bring the part only you can build.
                    </p>
                    <div className="mt-9 flex flex-wrap gap-3">
                        <Button asChild size="lg">
                            <Link to="/docs/$" params={{ _splat: '' }}>
                                Start building
                            </Link>
                        </Button>
                        <Button asChild size="lg" variant="outline">
                            <Link to="/demo">Explore live demos</Link>
                        </Button>
                    </div>
                </div>

                <div className="mx-auto w-full max-w-[34rem] px-9 sm:px-12 lg:px-10">
                    <PluckLine d={MARK} size={[100, 100]} strokeWidth={8.5}>
                        {STOPS.map((stop) => (
                            <button
                                key={stop.name}
                                type="button"
                                data-on-line={stop.at}
                                aria-pressed={stop === active}
                                onClick={() => setActive(stop)}
                                onPointerEnter={(event) => event.pointerType === 'mouse' && setActive(stop)}
                                onFocus={() => setActive(stop)}
                                style={{
                                    left: `${stop.x}%`,
                                    top: `${stop.y}%`,
                                    animationDelay: `${0.25 + stop.at * 1.1}s`,
                                }}
                                className="home-stop group absolute -ml-5 -mt-5 flex size-10 items-center justify-center rounded-full"
                            >
                                <span
                                    aria-hidden="true"
                                    className="size-3 rounded-full bg-[hsl(var(--stage))] ring-[3px] ring-[hsl(var(--stage)/0.22)] transition duration-normal ease-theme group-hover:scale-125 group-aria-pressed:scale-150 group-aria-pressed:ring-white"
                                />
                                <span
                                    className={`absolute whitespace-nowrap rounded-full px-2.5 py-1 text-[0.8125rem] font-medium text-subtle-foreground transition duration-normal ease-theme group-hover:text-foreground group-aria-pressed:bg-white group-aria-pressed:text-[hsl(var(--stage))] ${LABEL_SIDE[stop.side]}`}
                                >
                                    {stop.name}
                                </span>
                            </button>
                        ))}
                    </PluckLine>
                </div>
            </div>

            <div className="grid gap-x-10 gap-y-5 border-t border-border px-6 py-5 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:px-14">
                {/* The sentence for the stop in hand. Two lines are kept free, so the panel never changes height. */}
                <p aria-live="polite" className="min-h-[2.75rem] max-w-2xl text-sm leading-snug text-muted-foreground">
                    <span className="font-semibold text-foreground">{active.name}. </span>
                    {active.what}{' '}
                    <Link
                        to={active.to as never}
                        className="whitespace-nowrap font-medium text-foreground underline decoration-border underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                    >
                        See it run
                    </Link>
                </p>
                <div role="group" aria-label="Repaint this page" className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">Repaint it</span>
                    <div className="flex items-center gap-1">
                        {PAINTS.map((option) => (
                            <button
                                key={option.id}
                                type="button"
                                data-paint={option.id}
                                aria-label={option.name}
                                aria-pressed={paint === option.id}
                                onClick={() => repaint(option.id)}
                                className="group flex size-9 items-center justify-center rounded-full"
                            >
                                <span className="size-6 rounded-full bg-[hsl(var(--stage-line))] ring-2 ring-transparent ring-offset-2 ring-offset-[hsl(var(--stage-page))] transition duration-normal ease-theme group-hover:scale-110 group-aria-pressed:ring-white" />
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
