import { listLegalDocuments, missingFromLegalConfig, type LegalDocId, type LegalFeatures } from '@ottabase/legal';
import { LegalDocument } from '@ottabase/legal/react';
import '@ottabase/legal/styles.css';
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Toggle } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { legalConfig } from '../../../../ottabase/legal.config';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

/** The clause toggles, in the order a founder thinks about them. */
const FEATURES: { key: keyof LegalFeatures; label: string }[] = [
    { key: 'paidPlans', label: 'Paid plans' },
    { key: 'freeTrial', label: 'Free trial' },
    { key: 'lifetimePlans', label: 'Lifetime plans' },
    { key: 'userContent', label: 'User content' },
    { key: 'organizations', label: 'Organizations' },
    { key: 'api', label: 'Public API' },
    { key: 'ai', label: 'AI features' },
    { key: 'cookies', label: 'Cookies' },
    { key: 'analytics', label: 'Analytics' },
    { key: 'email', label: 'Marketing email' },
    { key: 'children', label: 'Made for children' },
    { key: 'eu', label: 'People in the EU or UK' },
    { key: 'california', label: 'People in California' },
];

const DEFAULTS = legalConfig.features ?? {};

export function LegalDemoPage() {
    const [features, setFeatures] = useState<LegalFeatures>(DEFAULTS);
    const [selected, setSelected] = useState<LegalDocId>('terms');

    // Only the features change here; the rest is the app's real ottabase/legal.config.ts.
    const config = useMemo(() => ({ ...legalConfig, features }), [features]);
    const docs = listLegalDocuments(config);
    const missing = missingFromLegalConfig(config);
    // Turning a feature off can unpublish the open document (Refunds without paid plans).
    const docId = docs.some((doc) => doc.id === selected) ? selected : (docs[0]?.id ?? 'terms');
    const changed = FEATURES.some(({ key }) => Boolean(features[key]) !== Boolean(DEFAULTS[key]));
    const on = FEATURES.filter(({ key }) => features[key]);

    const code = `// ottabase/legal.config.ts
export const legalConfig = legalConfigFromApp(ottabaseConfig, {
    features: {
${on.map(({ key }) => `        ${key}: true,`).join('\n')}
    },
});

// The page
<LegalDocument docId="${docId}" config={legalConfig} />`;

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader
                description="Say what your app does and the policies follow: a clause appears when it applies to you and goes when it does not."
                actions={
                    <Button asChild variant="outline">
                        <Link to={'/legal' as '/'}>See this app’s own</Link>
                    </Button>
                }
            />

            <Stage
                title="What does your app do?"
                description={`${docs.length} documents are published for these answers. Change one and read what it does to the text.`}
                bleed
                code={code}
                controls={
                    <>
                        <StageControl label="Document" htmlFor="legal-document">
                            <Select value={docId} onValueChange={(value) => setSelected(value as LegalDocId)}>
                                <SelectTrigger id="legal-document" className="h-9 w-64">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {docs.map((doc) => (
                                        <SelectItem key={doc.id} value={doc.id}>
                                            {doc.title}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </StageControl>
                        <Button
                            variant="ghost"
                            size="sm"
                            className="ml-auto"
                            disabled={!changed}
                            onClick={() => setFeatures(DEFAULTS)}
                        >
                            <RotateCcw className="draw-line" />
                            Back to this app’s answers
                        </Button>
                    </>
                }
            >
                <div
                    role="group"
                    aria-label="What the app does"
                    className="flex flex-wrap gap-2 border-b bg-card px-4 py-4 sm:px-5"
                >
                    {FEATURES.map(({ key, label }) => (
                        <Toggle
                            key={key}
                            variant="outline"
                            size="sm"
                            pressed={Boolean(features[key])}
                            onPressedChange={(pressed) => setFeatures((prev) => ({ ...prev, [key]: pressed }))}
                        >
                            {label}
                        </Toggle>
                    ))}
                </div>
                <div
                    className="h-[36rem] overflow-y-auto overscroll-contain bg-card"
                    tabIndex={0}
                    role="region"
                    aria-label="The document"
                >
                    <LegalDocument key={docId} docId={docId} config={config} toc={false} />
                </div>
            </Stage>

            <Facts
                items={[
                    {
                        title: missing ? 'What is still missing here' : 'Nothing is missing here',
                        text: missing
                            ? `${missing.charAt(0).toUpperCase()}${missing.slice(1)}. Until then the document calls itself a draft and leaves out what it cannot say.`
                            : 'Every value the documents need is set.',
                    },
                    {
                        title: 'Not legal advice',
                        text: 'The text is written in the conventional form. Have counsel read it before you publish.',
                    },
                    {
                        title: 'One config',
                        text: (
                            <>
                                Company, contact, law, notice periods and answers all live in{' '}
                                <code>ottabase/legal.config.ts</code>.
                            </>
                        ),
                    },
                    {
                        title: 'Your own clauses',
                        text: (
                            <>
                                Add, replace or remove a section by its id through <code>overrides</code>. The templates
                                stay untouched.
                            </>
                        ),
                    },
                    {
                        title: 'Read without JavaScript',
                        text: (
                            <>
                                The Worker serves the same documents as HTML, Markdown and JSON, for crawlers and for
                                apps with no React. Here they are at <code>/api/legal</code>.
                            </>
                        ),
                    },
                    {
                        title: 'Watched',
                        text: 'The package’s health check names every gap, so a placeholder shows up in your report and not in a dispute.',
                    },
                ]}
            />
        </div>
    );
}
