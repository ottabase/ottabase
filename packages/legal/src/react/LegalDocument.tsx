/**
 * Renders one legal document: title, "last updated", its clauses by name on a line that follows the reader, the body
 * with every clause numbered, and a copyright footer. Bring your own renderer through `renderMarkdown`, or use the
 * built-in one. Import the styles once: `import '@ottabase/legal/styles.css'`.
 */

import { TableOfContents } from '@ottabase/ui';
import { type ReactNode } from 'react';
import { assembleLegalDocument } from '../assemble';
import type { LegalConfig, LegalDocId } from '../types';
import { LegalMarkdown } from './LegalMarkdown';

export interface LegalDocumentProps {
    /** Which document to render. */
    docId: LegalDocId;
    /** Your assembled legal config. */
    config: LegalConfig;
    /** Optional custom Markdown renderer; it receives the fully assembled document Markdown. */
    renderMarkdown?: (markdown: string) => ReactNode;
    /** Show the on-page table of contents (default: true). */
    toc?: boolean;
    /** Extra class on the root `<article>`. */
    className?: string;
}

export function LegalDocument({ docId, config, renderMarkdown, toc = true, className }: LegalDocumentProps) {
    const doc = assembleLegalDocument(docId, config);
    const tocItems = doc.toc.filter((t) => t.level === 2);

    return (
        <article className={['otta-legal', className].filter(Boolean).join(' ')}>
            <h1 className="otta-legal-title">{doc.title}</h1>
            {doc.lastUpdated ? <p className="otta-legal-meta">Last updated {doc.lastUpdated}</p> : null}
            {doc.draft ? <p className="otta-legal-draft">{doc.draft}</p> : null}

            <div className="otta-legal-body">
                {toc && tocItems.length > 1 ? (
                    // Folded on a phone; on a wide page styles.css sets it beside the text, open or not
                    <details className="otta-legal-contents">
                        <summary>On this page</summary>
                        <TableOfContents
                            unstyled
                            className="otta-legal-toc"
                            aria-label="On this page"
                            title="On this page"
                            items={tocItems.map((t) => ({ id: t.id, label: t.text, depth: t.level }))}
                            selector=".otta-legal-content h2"
                            offset={88}
                            rescanKey={doc.markdown}
                        />
                    </details>
                ) : null}

                {renderMarkdown ? renderMarkdown(doc.markdown) : <LegalMarkdown markdown={doc.markdown} />}
            </div>

            <footer className="otta-legal-footer">
                <p>{doc.copyright}</p>
            </footer>
        </article>
    );
}
