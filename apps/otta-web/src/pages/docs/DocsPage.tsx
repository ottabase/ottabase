import { NotFound } from '@/components/NotFoundPage';
import '@/components/reading.css';
import { SEOHead } from '@/components/SEOHead';
import { buildPageSlug, findPageBySlug, normalizeDocSlug } from '@ottabase/docs';
import { DocsLayout } from '@ottabase/docs/react';
import '@ottabase/docs/styles.css';
import { useLayoutMeta } from '@ottabase/ottalayout/react';
import { Button } from '@ottabase/ui';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, type ReactNode } from 'react';
import { docsConfig } from './docs.config';
import { DocsHome } from './DocsHome';

const BASE_PATH = '/docs';
const hrefFor = (slug: string) => (slug ? `${BASE_PATH}/${slug}` : BASE_PATH);
const home = <DocsHome />;
const notFound = ({ slug, suggestions }: { slug: string; suggestions: ReactNode }) => (
    <NotFound
        title="No page at this address"
        text={
            <>
                The docs have nothing at{' '}
                <span className="break-all font-mono text-[0.9375rem] text-foreground">{slug}</span>. It may have a new
                name, or the address has a slip in it.
            </>
        }
        more={suggestions}
    >
        <Button asChild>
            <Link to="/docs/$" params={{ _splat: '' }}>
                See every page
            </Link>
        </Button>
        <Button asChild variant="outline">
            <Link to="/">Back home</Link>
        </Button>
    </NotFound>
);

export function DocsPage() {
    // The docs draw their own rail and sheet, in the frame admin and the demos use
    useLayoutMeta({ navigation: 'topbar', contentWidth: 'full', containerPadding: 'none', footer: false });

    const { pathname } = useLocation();
    const navigate = useNavigate();
    const slug = pathname.startsWith(`${BASE_PATH}/`) ? decodeURIComponent(pathname.slice(BASE_PATH.length + 1)) : '';
    const activeSlug = slug.replace(/^\/+|\/+$/g, '') || undefined;
    const page = activeSlug ? findPageBySlug(docsConfig.sources, activeSlug) : undefined;

    const goTo = useCallback((to: string) => navigate({ to: hrefFor(to) as string }), [navigate]);

    // An address pasted from the repository (/docs/guides/DESIGN_SYSTEM.md) settles on the page's own
    useEffect(() => {
        const tidy = activeSlug && normalizeDocSlug(activeSlug);
        if (!page || !tidy || tidy === activeSlug) return;
        const source = docsConfig.sources.find((candidate) => candidate.pages.includes(page));
        if (source) navigate({ to: hrefFor(buildPageSlug(source, page)) as string, hash: true, replace: true });
    }, [activeSlug, page, navigate]);

    return (
        <>
            <SEOHead
                title={page?.title ?? (activeSlug ? 'Page not found' : 'Docs')}
                description={
                    page?.description ?? 'Guides to build and run an app on Ottabase, and a manual for each package.'
                }
            />
            <DocsLayout
                config={docsConfig}
                activeSlug={activeSlug}
                onNavigate={goTo}
                hrefFor={hrefFor}
                home={home}
                notFound={notFound}
            />
        </>
    );
}
