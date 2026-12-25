/**
 * What a config has not said yet, and what a document does about it. The company's name and the site's address are only
 * named as missing, not taken out: every sentence of a contract is about them. A placeholder ("TODO", an address at example.com)
 * counts as not said: a policy is a public contract, so the clause that needs the value is left out, a sentence that only
 * points to it goes on without it, and one line under the title names what is missing.
 */

import { lastUpdatedFor } from './interpolate';
import type { LegalConfig, LegalDocId, LegalSection } from './types';

const PLACEHOLDER = /\b(todo|tbd|fixme|placeholder|your[- ](company|app|name|address)|example\.com)\b/i;

/** Whether a text still stands in for the real one. */
export const isPlaceholder = (value: string | undefined): boolean => !!value && PLACEHOLDER.test(value);

const isSaid = (value: string | undefined): boolean => !!value?.trim() && !isPlaceholder(value);

/** Whether each value a clause can name is there. */
function said(config: LegalConfig, docId?: LegalDocId) {
    return {
        companyName: isSaid(config.companyName),
        siteUrl: isSaid(config.siteUrl),
        jurisdiction: isSaid(config.jurisdiction),
        governingLaw: isSaid(config.governingLaw ?? config.jurisdiction),
        contactEmail: isSaid(config.contactEmail),
        privacyEmail: isSaid(config.privacyEmail ?? config.contactEmail),
        companyAddress: isSaid(config.companyAddress),
        lastUpdated: isSaid(
            docId
                ? lastUpdatedFor(config, docId)
                : typeof config.lastUpdated === 'string'
                  ? config.lastUpdated
                  : 'dated',
        ),
    };
}
type Fact = keyof ReturnType<typeof said>;

/** How a missing value is called on the page. Two that read the same are said once. */
const NAMES: Record<Fact, string> = {
    companyName: 'the company’s name',
    siteUrl: 'the site’s address',
    governingLaw: 'the governing law',
    jurisdiction: 'the governing law',
    contactEmail: 'a contact address',
    privacyEmail: 'a contact address',
    companyAddress: 'a postal address',
    lastUpdated: 'the date',
};

const uses = (section: LegalSection, fact: Fact) =>
    new RegExp(`\\{\\{\\s*${fact}\\s*\\}\\}`).test(`${section.title ?? ''}${section.body}`);

/** A clause about whose law and which courts says nothing without them: it is left out until both are known. */
export function canStand(section: LegalSection, config: LegalConfig): boolean {
    const known = said(config);
    return (['jurisdiction', 'governingLaw'] as const).every((fact) => known[fact] || !uses(section, fact));
}

/** The clause's text without what is not known: "contact us at <address>" becomes "contact us". */
export function withoutUnsaid(body: string, config: LegalConfig, docId?: LegalDocId): string {
    const known = said(config, docId);
    let text = body;
    for (const fact of ['contactEmail', 'privacyEmail'] as const) {
        if (known[fact]) continue;
        const link = `\\[\\{\\{${fact}\\}\\}\\]\\(mailto:\\{\\{${fact}\\}\\}\\)`;
        text = text.replace(new RegExp(` at ${link}`, 'g'), '').replace(new RegExp(link, 'g'), 'us');
    }
    if (!known.companyAddress) text = text.replace(/\{\{companyAddress\}\}/g, '');
    // Only the sentence that gives the date
    if (!known.lastUpdated) text = text.replace(/ ?[^.]*\{\{lastUpdated\}\}\./g, '');
    return text;
}

/** "a, b and c" */
const list = (words: string[]): string =>
    words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/**
 * What is not set, in words for a person: "the governing law and a contact address", or an empty string when nothing is
 * missing. With `sections`, only what those clauses would name. A postal address counts only where the law asks for one.
 */
export function missingFromLegalConfig(config: LegalConfig, docId?: LegalDocId, sections?: LegalSection[]): string {
    const known = said(config, docId);
    const missing = (Object.keys(NAMES) as Fact[])
        .filter((fact) => !known[fact] && (fact !== 'companyAddress' || config.features?.eu))
        .filter((fact) => fact === 'lastUpdated' || !sections || sections.some((section) => uses(section, fact)));
    return list([...new Set(missing.map((fact) => NAMES[fact]))]);
}

/** The line under a document's title while something it needs is not set. */
export function draftNote(config: LegalConfig, docId: LegalDocId, sections: LegalSection[]): string | undefined {
    const missing = missingFromLegalConfig(config, docId, sections);
    if (!missing) return undefined;
    return `Draft: ${missing} ${missing.includes(' and ') ? 'are' : 'is'} not set.`;
}
