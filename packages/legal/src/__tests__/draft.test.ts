import { describe, expect, it } from 'vitest';
import { assembleLegalDocument } from '../assemble';
import { missingFromLegalConfig } from '../draft';
import { documentToHtml, documentToMarkdown } from '../html';
import { docEnabled, LEGAL_DOC_ORDER } from '../registry';
import type { LegalConfig, LegalFeatures } from '../types';

/** Everything an app can say it does, so every clause there is takes part. */
const EVERYTHING = new Proxy({} as LegalFeatures, { get: () => true });

const said: LegalConfig = {
    appName: 'Acme',
    companyName: 'Acme Inc.',
    companyAddress: '1 Main Street, Dover',
    siteUrl: 'https://acme.test',
    contactEmail: 'support@acme.test',
    jurisdiction: 'Delaware, United States',
    lastUpdated: '1 January 2026',
    copyrightYear: 2026,
    features: EVERYTHING,
};
/** What the template ships: the facts only a person knows are still to be filled in. */
const unsaid: LegalConfig = {
    ...said,
    companyAddress: undefined,
    contactEmail: 'support@example.com',
    jurisdiction: 'TODO: the state or country whose courts and law govern',
};
/** Every place where a sentence stops, or goes on, right after a word that wants another. */
const holes = (text: string) => text.match(/\w+ (at|to|by|of|the|in|on|with|from)\s*[.,;:)]|\S {2,}\S| [.,;]/gi) ?? [];
const DOCS = LEGAL_DOC_ORDER.filter((id) => docEnabled(id, said));

describe('a document before everything is set', () => {
    it('covers every document there is', () => {
        expect(DOCS).toHaveLength(LEGAL_DOC_ORDER.length);
    });

    it.each(DOCS)('%s prints no placeholder and leaves no hole where one was', (id) => {
        const { markdown, title } = assembleLegalDocument(id, unsaid)!;
        expect(markdown).not.toMatch(/TODO|TBD|example\.com|\{\{|\[\]|\(mailto:\)/i);
        // "contact us at ." and the like. Whole sentences end that way too ("when you sign in."), so: no more than before
        expect(holes(markdown)).toEqual(holes(assembleLegalDocument(id, said)!.markdown));
        expect(title).toBeTruthy();
    });

    it('leaves out the clause about the law and says so under the title', () => {
        const before = assembleLegalDocument('terms', said)!;
        const draft = assembleLegalDocument('terms', unsaid)!;
        expect(before.markdown).toContain('Delaware, United States');
        expect(before.draft).toBeUndefined();
        expect(before.markdown).toContain('## Governing law');
        expect(draft.markdown).not.toContain('## Governing law');
        expect(draft.draft).toMatch(/^Draft: the governing law.* are not set\.$/);
        // The rest of the contract is all there
        expect(draft.markdown.length).toBeGreaterThan(before.markdown.length * 0.8);
    });

    it('names a company without a name, and still prints what is there: no contract can do without it', () => {
        const doc = assembleLegalDocument('terms', { ...said, companyName: 'Your Company' })!;
        expect(doc.draft).toBe('Draft: the company’s name is not set.');
        expect(doc.markdown).toContain('Your Company');
    });

    it('names only what the document itself would have said', () => {
        const noDate = { ...said, lastUpdated: { terms: '1 January 2026' } };
        expect(assembleLegalDocument('terms', noDate)!.draft).toBeUndefined();
        expect(assembleLegalDocument('cookies', noDate)!.draft).toBe('Draft: the date is not set.');
    });

    it('is on the page, in the HTML and in the Markdown alike', () => {
        const doc = assembleLegalDocument('terms', unsaid)!;
        expect(documentToHtml(doc)).toContain('<p class="otta-legal-draft">Draft: ');
        expect(documentToMarkdown(doc)).toContain('**Draft: ');
        const done = assembleLegalDocument('terms', said)!;
        expect(documentToHtml(done)).not.toContain('otta-legal-draft');
        expect(documentToMarkdown(done)).not.toContain('Draft: ');
    });
});

describe('missingFromLegalConfig', () => {
    it('is empty when everything is said', () => {
        expect(missingFromLegalConfig(said)).toBe('');
    });

    it('lists what is not, once each, in words', () => {
        expect(missingFromLegalConfig(unsaid)).toBe('the governing law, a contact address and a postal address');
        expect(missingFromLegalConfig({ ...unsaid, features: {} })).toBe('the governing law and a contact address');
        expect(missingFromLegalConfig({ ...said, companyName: 'Your Company' })).toBe('the company’s name');
    });
});
