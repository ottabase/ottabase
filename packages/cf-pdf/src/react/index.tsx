// ============================================================
// @ottabase/cf-pdf/react — framework-agnostic rendered demo (TSX entrypoint)
// ============================================================
// This entrypoint intentionally uses plain HTML and Tailwind utility classes named after the
// usual design tokens (background, card, foreground, border, primary…).
// It does not import Ottabase UI, routing, or API packages. The host
// supplies the authenticated request function through `requestPdf`.

'use client';

import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { captureDomAsHtml, DEFAULT_PDF_RESOURCE_ORIGINS, downloadBlob } from '../client';
import type { CfPdfRequest } from '../types';

const DEFAULT_DOCUMENT_ID = 'cf-pdf-package-demo-document';

/**
 * Paper is white and ink is dark whatever theme the reader is in, so the sheet carries its own colors
 * inline: what stands on the screen is what comes out of the printer.
 */
const PAPER = { ink: '#0c1713', quiet: '#54635d', rule: '#c9d3ce', accent: '#0c7951', white: '#ffffff' } as const;

const LINES = [
    { what: 'Wedding invitations, two colours', quantity: 120, price: 2.4 },
    { what: 'Envelopes, hand lined', quantity: 120, price: 0.85 },
    { what: 'New plate for the monogram', quantity: 1, price: 64 },
];
const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const TOTAL = LINES.reduce((sum, line) => sum + line.quantity * line.price, 0);

export interface CfPdfDemoPageProps {
    /** Send the captured request through the host application's authenticated API client. */
    requestPdf: (request: CfPdfRequest) => Promise<Blob>;
    /** A way back to the host's own page about the package. Leave it out where the host has a trail. */
    backHref?: string;
    backLabel?: string;
    /** The id of the element to capture. Override when multiple instances are mounted. */
    documentId?: string;
    /** Whose document it is: the name at the top of the sheet. */
    brandName?: string;
}

/**
 * A complete interactive PDF workbench with no Ottabase UI or router dependency.
 *
 * The host owns authentication and transport. This component only captures the
 * document, calls `requestPdf`, and downloads the returned Blob.
 */
export function CfPdfDemoPage({
    requestPdf,
    backHref,
    backLabel = 'Back',
    documentId = DEFAULT_DOCUMENT_ID,
    brandName = 'Cloudflare PDF',
}: CfPdfDemoPageProps) {
    const id = useId();
    const [customer, setCustomer] = useState('Imke Rosendaal');
    const [note, setNote] = useState('Thank you. The plate is yours to keep for the next order.');
    const [fileName, setFileName] = useState('invoice-1042');
    const [status, setStatus] = useState<'idle' | 'working' | 'done'>('idle');
    const [error, setError] = useState<string | null>(null);
    const name = fileName.trim() || 'invoice-1042';

    const exportPdf = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);
        setStatus('working');

        try {
            const html = captureDomAsHtml(documentId, {
                title: `Invoice 1042 from ${brandName}`,
                pageSize: 'letter',
                fitWidth: true,
                fitHeight: true,
                resourceOrigins: DEFAULT_PDF_RESOURCE_ORIGINS,
            });
            const blob = await requestPdf({
                html,
                fileName: name,
                metadata: {
                    title: `Invoice 1042 from ${brandName}`,
                    author: brandName,
                    subject: 'Cloudflare Browser Rendering demo',
                    keywords: 'Cloudflare, PDF, Browser Rendering',
                },
            });
            downloadBlob(blob, `${name}.pdf`);
            setStatus('done');
        } catch (cause) {
            setStatus('idle');
            setError(cause instanceof Error ? cause.message : 'The PDF was not made. Try again in a moment.');
        }
    };

    return (
        <div className="flex flex-col gap-8 text-foreground">
            <header className="flex flex-col gap-2">
                {backHref && (
                    <a
                        href={backHref}
                        className="w-fit text-sm font-medium text-muted-foreground underline decoration-input underline-offset-4 hover:text-foreground"
                    >
                        {backLabel}
                    </a>
                )}
                <h1 className="text-balance text-3xl font-semibold leading-tight tracking-[-0.035em] sm:text-4xl">
                    A page on the screen, a PDF in your hands
                </h1>
                <p className="max-w-[60ch] text-pretty text-base leading-relaxed text-muted-foreground">
                    Change the invoice and download it. The sheet you see is the element that is captured, sent to
                    Cloudflare Browser Rendering and printed.
                </p>
            </header>

            <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="min-w-0 rounded-xl border bg-muted p-4 sm:p-8">
                    <div
                        id={documentId}
                        className="mx-auto w-full max-w-[42rem] shadow-lg"
                        style={{ background: PAPER.white, color: PAPER.ink, minWidth: 0 }}
                    >
                        <Invoice brandName={brandName} customer={customer} note={note} />
                    </div>
                </div>

                <form onSubmit={exportPdf} className="flex flex-col gap-5 lg:sticky lg:top-24">
                    <Labelled id={`${id}-customer`} label="Billed to">
                        <input
                            id={`${id}-customer`}
                            value={customer}
                            onChange={(event) => setCustomer(event.target.value)}
                            className={INPUT}
                        />
                    </Labelled>
                    <Labelled id={`${id}-note`} label="Note at the foot">
                        <textarea
                            id={`${id}-note`}
                            rows={3}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            className={`${INPUT} h-auto py-2 leading-relaxed`}
                        />
                    </Labelled>
                    <Labelled id={`${documentId}-file-name`} label="File name">
                        <span className="flex items-center gap-2">
                            <input
                                id={`${documentId}-file-name`}
                                value={fileName}
                                onChange={(event) => setFileName(event.target.value)}
                                disabled={status === 'working'}
                                spellCheck={false}
                                className={`${INPUT} min-w-0 flex-1 font-mono`}
                            />
                            <span className="font-mono text-sm text-muted-foreground">.pdf</span>
                        </span>
                    </Labelled>
                    <button
                        type="submit"
                        disabled={status === 'working'}
                        className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition active:translate-y-px disabled:pointer-events-none disabled:opacity-60"
                    >
                        {status === 'working' ? 'Making the PDF…' : 'Download the PDF'}
                    </button>
                    {/* One line, always there, so nothing moves when it speaks. */}
                    <p role="status" className="min-h-5 text-sm leading-relaxed text-muted-foreground">
                        {!error && status === 'done' && `Saved as ${name}.pdf`}
                        {!error && status === 'working' && 'A browser on Cloudflare is printing it.'}
                    </p>
                    {error && (
                        <p role="alert" className="-mt-5 text-sm leading-relaxed text-destructive">
                            {error}
                        </p>
                    )}
                </form>
            </div>

            <dl className="grid gap-x-8 gap-y-5 border-t pt-8 text-sm sm:grid-cols-3">
                {[
                    [
                        'What is sent',
                        'Static HTML. Scripts, event handlers and unapproved resources are taken out first.',
                    ],
                    [
                        'Who may ask',
                        'Your Worker decides: it checks the session, the size and the rate before it prints.',
                    ],
                    ['What comes back', 'A PDF attachment that is never cached, with a cleaned file name.'],
                ].map(([term, description]) => (
                    <div key={term} className="flex flex-col gap-1">
                        <dt className="font-medium">{term}</dt>
                        <dd className="text-pretty leading-relaxed text-muted-foreground">{description}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

const INPUT =
    'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground transition-colors hover:border-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60';

function Labelled({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-2">
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            {children}
        </div>
    );
}

/** The sheet. Its margins are its own: the capture strips the frame around it, not what is inside. */
function Invoice(props: { brandName: string; customer: string; note: string }) {
    const cell: CSSProperties = { padding: '10px 0', borderBottom: `1px solid ${PAPER.rule}`, textAlign: 'left' };
    const number: CSSProperties = { ...cell, paddingLeft: 16, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
    const quiet: CSSProperties = { color: PAPER.quiet };
    return (
        <div
            style={{
                // Letter, at 96 pixels to the inch: the size the Worker prints on.
                aspectRatio: '816 / 1056',
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                padding: '9%',
                fontSize: 14,
                lineHeight: 1.5,
            }}
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 16 }}>
                <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>{props.brandName}</span>
                <span style={{ ...quiet, marginLeft: 'auto' }}>24 December 2026</span>
            </div>
            <div
                style={{ height: 6, width: '100%', margin: '14px 0 40px', borderRadius: 6, background: PAPER.accent }}
            />
            <h2 style={{ margin: 0, fontSize: 40, lineHeight: 1.05, fontWeight: 700, letterSpacing: '-0.04em' }}>
                Invoice 1042
            </h2>
            <p style={{ margin: '10px 0 36px', overflowWrap: 'anywhere' }}>
                <span style={quiet}>For </span>
                {props.customer || 'someone'}
            </p>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr style={{ ...quiet, fontSize: 12 }}>
                        <th style={{ ...cell, fontWeight: 500 }}>Item</th>
                        <th style={{ ...number, fontWeight: 500, width: '18%' }}>Quantity</th>
                        <th style={{ ...number, fontWeight: 500, width: '22%' }}>Amount</th>
                    </tr>
                </thead>
                <tbody>
                    {LINES.map((line) => (
                        <tr key={line.what}>
                            <td style={cell}>{line.what}</td>
                            <td style={number}>{line.quantity}</td>
                            <td style={number}>{money(line.quantity * line.price)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 18 }}>
                <span style={quiet}>To pay by 14 January</span>
                <strong style={{ marginLeft: 'auto', fontSize: 28, letterSpacing: '-0.03em' }}>{money(TOTAL)}</strong>
            </div>
            <p style={{ ...quiet, margin: 'auto 0 0', paddingTop: 40, maxWidth: '46ch', overflowWrap: 'anywhere' }}>
                {props.note}
            </p>
        </div>
    );
}
