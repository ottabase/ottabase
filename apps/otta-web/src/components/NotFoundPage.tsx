import { usePageTitle } from '@/components/SEOHead';
import { Button, cn } from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';

/**
 * What stands where a page would have been, everywhere in the app: a line that sets off well and then stops, what is
 * missing, and the ways on. It starts on the left edge of whatever it is put on.
 */
export function NotFound({
    title,
    text,
    more,
    children,
    className,
}: {
    title: string;
    text: ReactNode;
    /** Under the words: what may have been meant. */
    more?: ReactNode;
    /** The ways on: one button, two at the most. */
    children?: ReactNode;
    className?: string;
}) {
    return (
        <div data-slot="not-found" className={cn('flex w-full max-w-2xl flex-col gap-9 py-10', className)}>
            <svg
                aria-hidden="true"
                viewBox="0 0 640 124"
                className="app-mark w-full max-w-xl overflow-visible text-primary"
                data-motion="draw"
                fill="none"
                stroke="currentColor"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path
                    pathLength={1}
                    d="M5 112H124C166 112 192 88 192 60A30 30 0 0 0 132 60C132 88 158 112 200 112H330C372 112 386 40 424 40C458 40 452 100 492 96"
                />
                <circle cx="536" cy="86" r="4.5" fill="currentColor" stroke="none" opacity="0.45" />
                <circle cx="572" cy="80" r="4.5" fill="currentColor" stroke="none" opacity="0.25" />
                <circle cx="606" cy="78" r="4.5" fill="currentColor" stroke="none" opacity="0.12" />
            </svg>
            <div className="flex flex-col gap-3">
                <h1 className="text-balance font-heading text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-foreground sm:text-5xl">
                    {title}
                </h1>
                <p className="max-w-[46ch] text-pretty leading-relaxed text-muted-foreground">{text}</p>
            </div>
            {more}
            {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
        </div>
    );
}

/** The areas that have a rail: there the way on is the area's own front page, and the block stands on its sheet. */
const AREAS = [
    { path: '/admin', name: 'Admin overview' },
    { path: '/demo', name: 'See every demo' }, // otta:only demo
    { path: '/studio', name: 'Open the studio' }, // otta:only ottablog
];

/** Shown when no route matches the address (`notFoundComponent` in router.tsx). */
export function NotFoundPage() {
    const { pathname } = useLocation();
    const area = AREAS.find(({ path }) => pathname.startsWith(`${path}/`));
    usePageTitle('Page not found');
    return (
        <NotFound
            title="Page not found"
            text={
                <>
                    Nothing lives at{' '}
                    <span className="break-all font-mono text-[0.9375rem] text-foreground">{pathname}</span>. It may
                    have moved, or the address has a slip in it.
                </>
            }
            className={area ? undefined : 'mx-auto min-h-[70vh] justify-center px-4'}
        >
            <Button asChild>
                {area ? (
                    <Link to={area.path as never}>{area.name}</Link>
                ) : (
                    <Link to="/" data-testid="link-back-home">
                        Back home
                    </Link>
                )}
            </Button>
            {/* otta:begin demo */}
            <Button asChild variant="outline">
                <Link to="/docs/$" params={{ _splat: '' }} data-testid="link-docs">
                    Open the docs
                </Link>
            </Button>
            {/* otta:end demo */}
        </NotFound>
    );
}
