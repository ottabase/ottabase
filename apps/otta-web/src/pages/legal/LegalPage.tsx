/**
 * One page that serves every legal document through @ottabase/legal, mounted on the `/legal/$` splat route:
 *   /legal            the index of the published policies
 *   /legal/terms ...  the matching document
 * All content and toggles live in ottabase/legal.config.ts; the Worker serves the same documents at /api/legal.
 */
import { NotFound } from '@/components/NotFoundPage';
import { ReadingSheet } from '@/components/ReadingSheet';
import { SEOHead } from '@/components/SEOHead';
import { SheetTrail } from '@/components/SheetTrail';
import { listLegalDocuments, resolveLegalSlug } from '@ottabase/legal';
import { LegalDocument, LegalIndex } from '@ottabase/legal/react';
import '@ottabase/legal/styles.css';
import { Button } from '@ottabase/ui';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { FileText, Printer } from 'lucide-react';
import type { MouseEvent } from 'react';
import { legalConfig } from '../../../ottabase/legal.config';

const BASE_PATH = legalConfig.basePath ?? '/legal';

export function LegalPage() {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const slug = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length).replace(/^\/+|\/+$/g, '') : '';
    const docId = slug ? resolveLegalSlug(slug, legalConfig) : null;

    if (!docId) {
        return (
            <ReadingSheet>
                <SEOHead
                    title={slug ? 'Page not found' : 'Legal'}
                    description={`The policies that govern ${legalConfig.appName}.`}
                    noIndex={Boolean(slug)}
                />
                <LegalIndex
                    config={legalConfig}
                    heading={
                        slug ? (
                            <NotFound title="No policy at this address" text="These are the ones that are published." />
                        ) : (
                            <>
                                <h1 className="otta-legal-title">Legal</h1>
                                <p className="otta-legal-meta">
                                    The policies that govern {legalConfig.appName}, in full.
                                </p>
                            </>
                        )
                    }
                    renderItem={(doc, content) => (
                        <Link className="otta-legal-index-item" to={`${BASE_PATH}/${doc.slug}` as '/'}>
                            {content}
                        </Link>
                    )}
                />
            </ReadingSheet>
        );
    }

    // The policies name each other in their text, as plain links: no reason to load the whole app again for them
    const follow = (event: MouseEvent) => {
        const link = (event.target as HTMLElement).closest('a');
        const plain = event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
        if (!plain || !link || link.target || !link.getAttribute('href')?.startsWith(`${BASE_PATH}/`)) return;
        event.preventDefault();
        void navigate({ to: link.getAttribute('href') as '/' });
    };

    const title = listLegalDocuments(legalConfig).find((doc) => doc.id === docId)?.title ?? 'Legal';
    return (
        <ReadingSheet key={docId}>
            <SEOHead
                title={title}
                description={`${title} for ${legalConfig.appName}.`}
                canonicalUrl={`${legalConfig.siteUrl}${BASE_PATH}/${slug}`}
            />
            <div className="mx-auto max-w-[82rem] px-4 pt-4 sm:px-10 print:hidden">
                <SheetTrail root="legal" crumbs={[{ label: title }]}>
                    <Button variant="ghost" size="sm" onClick={() => window.print()}>
                        <Printer className="draw-line" />
                        Print
                    </Button>
                    <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
                        <a href={`/api/legal/${slug}.md`} target="_blank" rel="noopener noreferrer">
                            <FileText className="draw-line" />
                            Plain text
                        </a>
                    </Button>
                </SheetTrail>
            </div>
            <div onClick={follow}>
                <LegalDocument docId={docId} config={legalConfig} />
            </div>
        </ReadingSheet>
    );
}
