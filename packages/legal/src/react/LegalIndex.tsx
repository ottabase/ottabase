/**
 * Lists the policies enabled for a config, each with one line on what it answers, for a `/legal` landing page. Renders
 * plain `<a>` links to `{basePath}/{slug}`, or supply `renderItem` for a router `<Link>`.
 */

import { type ReactNode } from 'react';
import { listLegalDocuments } from '../assemble';
import { legalSummary } from '../html';
import { legalBaseOf } from '../interpolate';
import type { LegalConfig, LegalDocMeta } from '../types';

export interface LegalIndexProps {
    config: LegalConfig;
    /**
     * Custom renderer for each policy, such as a framework `<Link className="otta-legal-index-item">`. `content` is the
     * row's own title and summary, to put inside it.
     */
    renderItem?: (doc: LegalDocMeta, content: ReactNode) => ReactNode;
    /** Optional heading block above the list. */
    heading?: ReactNode;
    className?: string;
}

export function LegalIndex({ config, renderItem, heading, className }: LegalIndexProps) {
    const docs = listLegalDocuments(config);
    const base = legalBaseOf(config);

    return (
        <div className={['otta-legal', 'otta-legal-index', className].filter(Boolean).join(' ')}>
            {heading}
            <ul className="otta-legal-list">
                {docs.map((doc) => {
                    const content = (
                        <>
                            <h2>{doc.title}</h2>
                            <p>{legalSummary(doc.id)}</p>
                        </>
                    );
                    return (
                        <li key={doc.id}>
                            {renderItem ? (
                                renderItem(doc, content)
                            ) : (
                                <a className="otta-legal-index-item" href={`${base}/${doc.slug}`}>
                                    {content}
                                </a>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
