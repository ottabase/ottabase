import { usePageTitle } from '@/components/SEOHead';
import { Button } from '@ottabase/ui';
import { Link, useLocation } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { NOTICE_ALONE, PageNotice } from './PageNotice';

/** Something that is not there: a page, a post, a policy. `PageNotice` with the line that stops. */
export function NotFound(props: Omit<ComponentProps<typeof PageNotice>, 'drawing'>) {
    return <PageNotice drawing="lost" {...props} />;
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
            className={area ? undefined : NOTICE_ALONE}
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
