import { captureDomAsHtml } from '@ottabase/cf-pdf/client';
import { Button, Field, FieldLabel, Input, NumberInput, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { Check, FileDown, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { FreeAccountBadge } from '../FreeAccountBadge';
import { Facts, Stage, StageControl } from '../Stage';
import './wire.css';

const PAPER_ID = 'pdf-demo-paper';
const PAGES = { letter: 'Letter', a4: 'A4' } as const;
type Page = keyof typeof PAGES;

const kilobytes = (text: string) =>
    `${(new Blob([text]).size / 1024).toLocaleString('en-US', { maximumFractionDigits: 0 })} KB`;
const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

interface Capture {
    size: string;
    /** What the paper carried, and whether it is still there. */
    checks: { label: string; kept: boolean; good: boolean }[];
}

/**
 * The first half of a PDF, which needs no account: the paper is a live piece of the page, and the package turns it into
 * the still document that would go to the Worker. The other half (Browser Rendering) is in the playground.
 */
export function CloudflarePdfDemoPage() {
    const [who, setWho] = useState('Marie Curie');
    const [copies, setCopies] = useState<number | null>(120);
    const [page, setPage] = useState<Page>('a4');
    const [scan, setScan] = useState(0);
    const [capture, setCapture] = useState<Capture | null>(null);

    const lines = useMemo(() => {
        const count = copies ?? 0;
        return [
            { what: 'Invitations, two colours on cotton', count, each: 2.4 },
            { what: 'Envelopes, lined', count, each: 0.95 },
            { what: 'A plate for the monogram', count: 1, each: 52 },
        ];
    }, [copies]);
    const total = lines.reduce((sum, line) => sum + line.count * line.each, 0);

    const read = () => {
        setScan((count) => count + 1);
        const html = captureDomAsHtml(PAPER_ID, { title: `Invoice for ${who}`, pageSize: page });
        const still = new DOMParser().parseFromString(html, 'text/html');
        setCapture({
            size: kilobytes(html),
            checks: [
                {
                    label: 'The words and the numbers',
                    kept: still.body.textContent?.includes(who) ?? false,
                    good: true,
                },
                { label: 'The styles they need', kept: still.head.querySelector('style') !== null, good: true },
                {
                    label: 'What its button does',
                    kept: still.body.querySelector('[onclick]') !== null,
                    good: false,
                },
                { label: 'Scripts of any kind', kept: still.querySelector('script') !== null, good: false },
            ],
        });
    };

    const code = [
        "import { CF_PDF_BASE_PATH } from '@ottabase/cf-pdf';",
        "import { captureDomAsHtml, downloadBlob } from '@ottabase/cf-pdf/client';",
        '',
        `const html = captureDomAsHtml('invoice', { title: 'Invoice', pageSize: '${page}' });`,
        'const pdf = await api<Blob>(CF_PDF_BASE_PATH, {',
        "    method: 'POST',",
        "    body: { html, fileName: 'invoice.pdf' },",
        "    responseType: 'blob',",
        '});',
        "downloadBlob(pdf, 'invoice.pdf');",
    ].join('\n');

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="What is on the screen becomes the file. An invoice, a ticket or a report, printed by a real browser on Cloudflare."
                actions={
                    <>
                        <FreeAccountBadge />
                        <Button asChild variant="outline" size="sm">
                            <Link to="/demo/cloudflare/pdf/playground">Print one for real</Link>
                        </Button>
                    </>
                }
            />

            <Stage
                title="The paper is a piece of your page"
                description="Change it, then look at what would be sent. This part runs in your browser. Making the PDF itself takes a deployed Worker or local Chrome, and waits in the playground."
                code={code}
                language="ts"
                controls={
                    <>
                        <StageControl label="Paper">
                            <ToggleGroup
                                type="single"
                                value={page}
                                onValueChange={(next) => {
                                    if (!next) return;
                                    setPage(next as Page);
                                    setCapture(null);
                                }}
                                aria-label="Paper"
                            >
                                {Object.entries(PAGES).map(([value, label]) => (
                                    <ToggleGroupItem key={value} value={value}>
                                        {label}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </StageControl>
                        <Button className="sm:ml-auto" onClick={read}>
                            <FileDown />
                            Show what is sent
                        </Button>
                    </>
                }
            >
                <div className="grid w-full max-w-4xl items-start gap-10 lg:grid-cols-[minmax(0,1fr)_16rem]">
                    <div className="relative mx-auto w-full max-w-[30rem] overflow-hidden rounded-sm shadow-lg">
                        <div
                            id={PAPER_ID}
                            className="demo-paper flex flex-col gap-8 bg-card p-6 sm:p-9"
                            style={{ aspectRatio: page === 'a4' ? '210 / 260' : '216 / 240' }}
                        >
                            <header className="flex items-start justify-between gap-6">
                                <div>
                                    <p className="font-heading text-xl font-semibold tracking-[-0.03em]">
                                        Fernhill Print
                                    </p>
                                    <p className="text-[0.8125rem] text-muted-foreground">4 Mill Lane</p>
                                </div>
                                <div className="text-right text-[0.8125rem]">
                                    <p className="font-medium">Invoice FH-1042</p>
                                    <p className="text-muted-foreground">8 January 2027</p>
                                </div>
                            </header>
                            <div className="text-sm">
                                <p className="text-muted-foreground">For</p>
                                <p className="break-words font-heading text-lg font-semibold tracking-[-0.02em]">
                                    {who || 'Nobody yet'}
                                </p>
                            </div>
                            <table className="w-full text-[0.8125rem]">
                                <tbody>
                                    {lines.map((line) => (
                                        <tr key={line.what} className="border-t align-baseline">
                                            <td className="py-2.5 pr-3">{line.what}</td>
                                            <td className="py-2.5 pr-3 text-right tabular-nums text-muted-foreground">
                                                {line.count.toLocaleString('en-US')}
                                            </td>
                                            <td className="py-2.5 text-right tabular-nums">
                                                {money(line.count * line.each)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t border-input font-semibold">
                                        <td className="py-3">To pay</td>
                                        <td />
                                        <td className="py-3 text-right text-[0.9375rem] tabular-nums">
                                            {money(total)}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                            <button
                                type="button"
                                className="mt-auto w-fit rounded-md border border-input px-3 py-1.5 text-[0.8125rem] font-medium"
                                onClick={() => setWho('Marie Curie')}
                            >
                                Put the name back
                            </button>
                        </div>
                        {scan > 0 && (
                            <span
                                key={scan}
                                aria-hidden="true"
                                className="demo-scan pointer-events-none absolute inset-0 motion-reduce:hidden"
                            />
                        )}
                    </div>

                    <div className="flex flex-col gap-6">
                        <Field>
                            <FieldLabel htmlFor="pdf-who">Who it is for</FieldLabel>
                            <Input
                                id="pdf-who"
                                value={who}
                                maxLength={80}
                                onChange={(event) => {
                                    setWho(event.target.value);
                                    setCapture(null);
                                }}
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="pdf-copies">Copies</FieldLabel>
                            <NumberInput
                                id="pdf-copies"
                                aria-label="Copies"
                                value={copies}
                                min={0}
                                max={5000}
                                step={10}
                                decimalScale={0}
                                onChange={(next) => {
                                    setCopies(next);
                                    setCapture(null);
                                }}
                            />
                        </Field>
                        <div className="flex flex-col gap-2 border-t border-input pt-4 text-sm" aria-live="polite">
                            {capture ? (
                                <>
                                    <p className="font-medium">{capture.size} go to the Worker</p>
                                    <ul className="flex flex-col gap-1.5">
                                        {capture.checks.map((check) => (
                                            <li key={check.label} className="flex gap-2 text-muted-foreground">
                                                {check.kept ? (
                                                    <Check
                                                        className={`draw-in mt-0.5 size-4 shrink-0 ${check.good ? 'text-success-text' : 'text-destructive-text'}`}
                                                        aria-label="Kept"
                                                    />
                                                ) : (
                                                    <X
                                                        className={`draw-in mt-0.5 size-4 shrink-0 ${check.good ? 'text-destructive-text' : ''}`}
                                                        aria-label="Left behind"
                                                    />
                                                )}
                                                {check.label}
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            ) : (
                                <p className="text-muted-foreground">
                                    The HTML that goes to the Worker, and what is left behind, shows here.
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: 'Nothing on it can run',
                        text: 'Scripts and handlers are taken out here, and the Worker prints with JavaScript switched off.',
                    },
                    {
                        title: 'The app holds the door',
                        text: 'Who may print, how large a page may be and how often is decided by your route, before a browser starts.',
                    },
                    {
                        title: 'It comes back as a file',
                        text: 'A download with a safe name that no cache keeps. Store it in R2 when you need it again.',
                    },
                ]}
            />
        </div>
    );
}
