/**
 * Server-side rendering: the assembled Markdown to HTML, and a complete standalone page. Dependency-free and safe by
 * construction: every piece of text is escaped, and a link is kept only when its address is relative, an anchor,
 * http(s) or mailto. The grammar is exactly what the templates use, the same one the React renderer understands:
 * `##`/`###` headings with anchor ids matching the TOC, paragraphs, lists, blockquotes, rules, and inline bold, italic,
 * code and links.
 */

import { assembleLegalDocument, listLegalDocuments } from './assemble';
import { legalBaseOf, makeHeadingSlugger } from './interpolate';
import type { AssembledLegalDocument, LegalConfig, LegalDocId, LegalDocMeta } from './types';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (ch) => ESC[ch]);

/** A link address the page may carry: relative, an anchor, http(s) or mailto. Anything else is dropped. */
export const safeHref = (href: string): string | null =>
    /^(\/(?!\/)|#|https?:\/\/|mailto:)/i.test(href.trim()) ? href.trim() : null;

/** Inline Markdown (links, bold, italic, code) to escaped HTML. */
export function inlineToHtml(text: string): string {
    let out = '';
    let pos = 0;
    while (pos < text.length) {
        const rest = text.slice(pos);
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
        const bold = !link ? /^\*\*([^*]+)\*\*/.exec(rest) : null;
        const ital = !link && !bold ? /^(?:\*([^*\n]+)\*|_([^_\n]+)_)/.exec(rest) : null;
        const code = !link && !bold && !ital ? /^`([^`]+)`/.exec(rest) : null;
        if (link) {
            const href = safeHref(link[2]);
            const label = inlineToHtml(link[1]);
            if (href) {
                const external = /^https?:\/\//i.test(href);
                out += `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`;
            } else out += label;
            pos += link[0].length;
        } else if (bold) {
            out += `<strong>${inlineToHtml(bold[1])}</strong>`;
            pos += bold[0].length;
        } else if (ital) {
            out += `<em>${inlineToHtml(ital[1] ?? ital[2])}</em>`;
            pos += ital[0].length;
        } else if (code) {
            out += `<code>${escapeHtml(code[1])}</code>`;
            pos += code[0].length;
        } else {
            // Escape one character at a time so a `<` in prose can never open a tag.
            out += escapeHtml(text[pos]);
            pos += 1;
        }
    }
    return out;
}

const BLOCK_START = /^(#{2,3}\s|>\s?|\s*[-*]\s+|\s*\d+\.\s+|(?:-{3,}|\*{3,}|_{3,})$)/;

/** Block-level Markdown to HTML. Heading ids come from the same slugger as the TOC. */
export function markdownToHtml(markdown: string): string {
    const slug = makeHeadingSlugger();
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const out: string[] = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) {
            i += 1;
            continue;
        }
        const heading = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
        if (heading) {
            const tag = heading[1].length === 2 ? 'h2' : 'h3';
            const id = slug(heading[2].replace(/[`*_]/g, '').trim());
            out.push(`<${tag} id="${escapeHtml(id)}">${inlineToHtml(heading[2])}</${tag}>`);
            i += 1;
            continue;
        }
        if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
            out.push('<hr>');
            i += 1;
            continue;
        }
        if (/^>\s?/.test(line)) {
            const quote: string[] = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''));
            out.push(`<blockquote>${inlineToHtml(quote.join(' '))}</blockquote>`);
            continue;
        }
        const list = /^\s*[-*]\s+/.test(line) ? 'ul' : /^\s*\d+\.\s+/.test(line) ? 'ol' : null;
        if (list) {
            const re = list === 'ul' ? /^\s*[-*]\s+/ : /^\s*\d+\.\s+/;
            const items: string[] = [];
            while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''));
            out.push(`<${list}>${items.map((it) => `<li>${inlineToHtml(it)}</li>`).join('')}</${list}>`);
            continue;
        }
        // A paragraph: consecutive lines that do not start a block. Two trailing spaces end a line (an address).
        const para: string[] = [];
        while (i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i])) para.push(lines[i++]);
        out.push(
            `<p>${para.map((l) => (/ {2}$/.test(l) ? `${inlineToHtml(l.trimEnd())}<br>` : inlineToHtml(l.trim()))).join(' ')}</p>`,
        );
    }
    return out.join('\n');
}

/** What each document answers, in a line, for a list of them. */
const SUMMARIES: Record<LegalDocId, string> = {
    terms: 'What you agree to by using the service, and what you can expect from us.',
    privacy: 'What we collect, why, who sees it, how long we keep it, and what you can ask us to do.',
    cookies: 'What we store in your browser and how to control it.',
    'acceptable-use': 'What the service may not be used for, and what happens when it is.',
    refunds: 'How to cancel, and when a payment is returned.',
    subprocessors: 'The companies that process data for us, and what each one does.',
};

/** One line on what a document answers. */
export const legalSummary = (id: LegalDocId): string => SUMMARIES[id];

/** The HTML for one document's article: title, date, what is not set yet, table of contents, body and copyright. */
export function documentToHtml(doc: AssembledLegalDocument): string {
    const toc = doc.toc.filter((t) => t.level === 2);
    return [
        '<article class="otta-legal">',
        `<h1 class="otta-legal-title">${escapeHtml(doc.title)}</h1>`,
        doc.lastUpdated ? `<p class="otta-legal-meta">Last updated ${escapeHtml(doc.lastUpdated)}</p>` : '',
        doc.draft ? `<p class="otta-legal-draft">${escapeHtml(doc.draft)}</p>` : '',
        '<div class="otta-legal-body">',
        toc.length > 1
            ? `<details class="otta-legal-contents"><summary>On this page</summary><nav class="otta-legal-toc" aria-label="On this page"><p>On this page</p><ol>${toc
                  .map((t) => `<li><a href="#${escapeHtml(t.id)}">${escapeHtml(t.text)}</a></li>`)
                  .join('')}</ol></nav></details>`
            : '',
        `<div class="otta-legal-content">${markdownToHtml(doc.markdown)}</div>`,
        '</div>',
        `<footer class="otta-legal-footer"><p>${escapeHtml(doc.copyright)}</p></footer>`,
        '</article>',
    ]
        .filter(Boolean)
        .join('\n');
}

/** The HTML for the index: every published document as a link. */
export function indexToHtml(config: LegalConfig, docs: LegalDocMeta[] = listLegalDocuments(config)): string {
    const base = legalBaseOf(config);
    return [
        '<div class="otta-legal otta-legal-index">',
        `<h1 class="otta-legal-title">Legal</h1>`,
        `<p class="otta-legal-meta">The policies that govern ${escapeHtml(config.appName)}, in full.</p>`,
        '<ul class="otta-legal-list">',
        ...docs.map(
            (d) =>
                `<li><a class="otta-legal-index-item" href="${escapeHtml(`${base}/${d.slug}`)}"><h2>${escapeHtml(d.title)}</h2><p>${escapeHtml(legalSummary(d.id))}</p></a></li>`,
        ),
        '</ul>',
        '</div>',
    ].join('\n');
}

/** styles.css, minified. Not edited here: a test compares the two and prints this line anew when they differ. */
// prettier-ignore
export const LEGAL_STYLE = `.otta-legal{--legal-ink:hsl(var(--foreground,158 30% 7%));--legal-text:var(--reading-ink,hsl(var(--subtle-foreground,155 13% 25%)));--legal-quiet:hsl(var(--muted-foreground,154 8% 36%));--legal-line:hsl(var(--border,150 13% 87%));--legal-stroke:hsl(var(--input,152 10% 73%));--legal-green:hsl(var(--primary,157 82% 26%));--legal-link:var(--reading-link,hsl(var(--accent-foreground,158 80% 19%)));--legal-link-line:var(--reading-link-line,hsl(var(--accent-line,152 42% 75%)));--legal-marker:var(--reading-marker,hsl(var(--faint-foreground,152 6% 46%)));--legal-heading:var(--font-heading,var(--font-body,ui-sans-serif,system-ui,sans-serif));container:legal / inline-size;max-width:82rem;margin-inline:auto;padding:1.5rem 1rem 3rem;font-family:var(--font-body,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif);font-size:var(--reading-text,1.0625rem);line-height:var(--reading-leading,1.65);color:var(--legal-text)}.otta-legal a{color:inherit}.otta-legal :is(a,summary):focus-visible{border-radius:0.25rem;outline:2px solid hsl(var(--ring,156 72% 35%));outline-offset:3px}.otta-legal-title{margin:0;font-family:var(--legal-heading);font-size:clamp(2.5rem,9cqi,5.5rem);font-weight:600;line-height:0.98;letter-spacing:-0.055em;color:var(--legal-ink);text-wrap:balance}.otta-legal-index .otta-legal-title{font-size:clamp(3.75rem,13cqi,9rem);line-height:0.88;letter-spacing:-0.07em}.otta-legal-meta{max-width:36rem;margin:1.25rem 0 0;color:var(--legal-quiet);text-wrap:pretty}.otta-legal-draft{max-width:36rem;margin:0.5rem 0 0;font-weight:500;color:hsl(var(--warning-text,33 90% 30%));text-wrap:balance}.otta-legal-body{margin-top:clamp(2rem,6cqi,4rem)}.otta-legal-content{counter-reset:clause}.otta-legal-content > *{margin-block:0}.otta-legal-content > * + *{margin-top:1.25rem}.otta-legal-content > :is(p,ul,ol,blockquote,h3){max-width:var(--reading-measure,38rem)}.otta-legal-content > p:has(~ h2):not(h2 ~ p){font-size:1.125em;line-height:1.6}.otta-legal-content h2{counter-increment:clause;font-family:var(--legal-heading);font-size:1.625rem;font-weight:600;line-height:1.2;letter-spacing:-0.035em;color:var(--legal-ink);text-wrap:balance;scroll-margin-top:0.5rem}.otta-legal-content > h2{margin-top:3rem;padding-top:1.375rem;border-top:1px solid var(--legal-line)}.otta-legal-content > h2 + *{margin-top:0.875rem}.otta-legal-content h2::before{content:counter(clause);margin-right:0.75rem;font-weight:500;font-variant-numeric:tabular-nums;color:var(--legal-quiet)}.otta-legal-content h2:target::before{color:var(--legal-link)}.otta-legal-content h3{font-family:var(--legal-heading);font-size:1.25rem;font-weight:600;line-height:1.3;letter-spacing:-0.025em;color:var(--legal-ink);scroll-margin-top:0.5rem}.otta-legal-content > h3{margin-top:1.75rem}.otta-legal-content > h3 + *{margin-top:0.375rem}.otta-legal-content :is(p,li){text-wrap:pretty;overflow-wrap:break-word}.otta-legal-content strong{font-weight:600;color:var(--legal-ink)}.otta-legal-content a{padding-bottom:0.06em;color:var(--legal-link);text-decoration:none;background:linear-gradient(currentColor,currentColor) 0 100% / 0 1.5px no-repeat,linear-gradient(var(--legal-link-line),var(--legal-link-line)) 0 100% / 100% 1.5px no-repeat;overflow-wrap:anywhere;transition:background-size 300ms cubic-bezier(0.16,1,0.3,1)}.otta-legal-content a:is(:hover,:focus-visible){background-size:100% 1.5px,100% 1.5px}.otta-legal-content :is(ul,ol){padding-left:1.375em}.otta-legal-content ul{list-style:none}.otta-legal-content ol{list-style:decimal}.otta-legal-content li{position:relative}.otta-legal-content li + li{margin-top:0.5rem}.otta-legal-content ul > li::before{content:'–';position:absolute;left:-1.25em;color:var(--legal-marker)}.otta-legal-content blockquote{position:relative;margin-inline:0;padding-left:1.375rem;color:var(--legal-quiet)}.otta-legal-content blockquote::before{content:'';position:absolute;inset:0.35rem auto 0.35rem 0.375rem;width:1.5px;max-height:4rem;background:var(--legal-stroke);transform:rotate(8deg)}.otta-legal-content hr{border:0;border-top:1px solid var(--legal-line)}.otta-legal-content > hr{margin-block:2.5rem 0}.otta-legal-content code{padding:0.12em 0.3em;border-radius:0.3125rem;font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:0.875em;font-variant-ligatures:none;color:var(--legal-ink);background:var(--reading-code-fill,hsl(var(--muted,150 13% 93.2%)))}.otta-legal-contents{margin-bottom:2rem;border-block:1px solid var(--legal-line);font-size:0.875rem;line-height:1.4}.otta-legal-contents > summary{display:flex;align-items:center;justify-content:space-between;min-height:3rem;font-weight:600;color:var(--legal-ink);list-style:none;cursor:pointer}.otta-legal-contents > summary::-webkit-details-marker{display:none}.otta-legal-contents > summary::after{content:'';width:0.5rem;height:0.5rem;margin-right:0.25rem;border:solid var(--legal-quiet);border-width:0 1.75px 1.75px 0;transform:translateY(-25%) rotate(45deg);transition:transform 200ms}.otta-legal-contents[open] > summary::after{transform:translateY(25%) rotate(-135deg)}.otta-legal-toc > p{display:none}.otta-legal-toc ol{margin:0;padding:0 0 1rem;counter-reset:entry;list-style:none}.otta-legal-toc a{display:flex;gap:0.625rem;padding:0.5rem 0.5rem 0.5rem 0;color:var(--legal-quiet);text-decoration:none;transition:color 120ms}.otta-legal-toc a::before{counter-increment:entry;content:counter(entry);flex-shrink:0;min-width:1.25rem;font-variant-numeric:tabular-nums}.otta-legal-toc a:is(:hover,[data-active]){color:var(--legal-ink)}@container legal (min-width:40rem){.otta-legal-content{padding-left:3.5rem}.otta-legal-content h2{position:relative}.otta-legal-content > h2{margin-left:-3.5rem;padding-left:3.5rem}.otta-legal-content > h2::before{position:absolute;left:0;margin:0}}@container legal (min-width:60rem){.otta-legal-body:has(> .otta-legal-contents){display:grid;grid-template-columns:minmax(0,1fr) 14rem;column-gap:clamp(2.5rem,6cqi,6rem);align-items:start}@supports selector(::details-content){.otta-legal-contents{position:sticky;top:calc(var(--header-h,0rem) + 2rem);order:2;max-height:calc(100dvh - var(--header-h,0rem) - 4rem);margin:0;overflow-y:auto;overscroll-behavior:contain;border:0;font-size:0.8125rem;scrollbar-width:none}.otta-legal-contents::details-content{content-visibility:visible}.otta-legal-contents > summary{display:none}.otta-legal-toc > p{display:block;margin:0 0 0.625rem;font-family:var(--legal-heading);font-weight:600;letter-spacing:-0.01em;color:var(--legal-ink)}.otta-legal-toc ol{position:relative;padding:0;box-shadow:inset 1px 0 0 var(--legal-line);anchor-scope:--legal-now}.otta-legal-toc a{padding:0.3125rem 0.5rem 0.3125rem 1rem}.otta-legal-toc a[data-active]{font-weight:500;anchor-name:--legal-now}.otta-legal-toc ol:has([data-active])::after{content:'';position:absolute;position-anchor:--legal-now;top:anchor(top);left:0;width:2px;height:anchor-size(height);background:var(--legal-green);transition:top 320ms cubic-bezier(0.16,1,0.3,1),height 320ms cubic-bezier(0.16,1,0.3,1)}}}.otta-legal-footer{margin-top:4rem;padding-top:1.25rem;border-top:1px solid var(--legal-line);font-size:0.875rem;color:var(--legal-quiet)}.otta-legal-footer p{margin:0}.otta-legal-list{margin:clamp(2.5rem,7cqi,4.5rem) 0 0;padding:0;border-top:1px solid var(--legal-stroke);list-style:none}.otta-legal-index-item{position:relative;display:grid;gap:0.25rem 3rem;padding-block:1.375rem;border-bottom:1px solid var(--legal-line);text-decoration:none}.otta-legal-index-item::after{content:'';position:absolute;inset:auto 0 -1px;height:2px;background:var(--legal-green);transform:scaleX(0);transform-origin:left;transition:transform 420ms cubic-bezier(0.16,1,0.3,1)}.otta-legal-index-item :is(h2,p){margin:0}.otta-legal-index-item h2{font-family:var(--legal-heading);font-size:clamp(1.375rem,3.4cqi,2rem);font-weight:600;line-height:1.2;letter-spacing:-0.04em;color:var(--legal-ink);transition:color 120ms}.otta-legal-index-item p{max-width:30rem;line-height:1.55;color:var(--legal-quiet);text-wrap:pretty}@container legal (min-width:48rem){.otta-legal-index-item{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:baseline}}@media (hover:hover){.otta-legal-index-item:hover::after{transform:scaleX(1)}.otta-legal-index-item:hover h2{color:var(--legal-link)}}@media (min-width:40rem){.otta-legal{padding:2.5rem 2.5rem 4rem}}@media (prefers-reduced-motion:reduce){.otta-legal *,.otta-legal *::before,.otta-legal *::after{transition-duration:1ms !important}}@media print{.otta-legal{--legal-ink:#000;--legal-text:#222;--legal-quiet:#555;--legal-line:#ccc;--legal-stroke:#999;--legal-link:#000;padding:0;font-size:10.5pt}.otta-legal-title{font-size:26pt}.otta-legal-contents{display:none}.otta-legal-content h2{break-after:avoid}.otta-legal-content a{text-decoration:underline}}`;

/** What only the page of its own needs: the tokens an app's brand kit would set, the frame, and the way between pages. */
export const PAGE_STYLE = [
    ':root{color-scheme:light dark;--background:150 14% 95.6%;--card:0 0% 100%}',
    '@media(prefers-color-scheme:dark){:root{--background:156 22% 5.2%;--card:154 18% 8.4%;--foreground:150 20% 93%;--subtle-foreground:150 9% 76%;--muted-foreground:152 7% 62%;--muted:154 14% 12.2%;--border:154 12% 16%;--input:152 10% 27%;--primary:155 54% 47%;--accent-foreground:154 56% 63%;--accent-line:155 42% 25%;--ring:154 62% 57%}}',
    'html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}',
    '*,*::before,*::after{box-sizing:border-box}',
    'body{margin:0;background:hsl(var(--background));color:hsl(var(--foreground,158 30% 7%));font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}',
    '.otta-legal-bar{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1.75rem;padding:.75rem 1rem;font-size:.875rem}.otta-legal-bar a{display:inline-flex;align-items:center;min-height:2rem;color:hsl(var(--muted-foreground,154 8% 36%));text-decoration:none;box-shadow:inset 0 -2px 0 transparent;transition:color 120ms,box-shadow 120ms}.otta-legal-bar a:hover{color:hsl(var(--foreground,158 30% 7%))}.otta-legal-bar a[aria-current]{color:hsl(var(--foreground,158 30% 7%));box-shadow:inset 0 -2px 0 hsl(var(--primary,157 82% 26%))}.otta-legal-bar .otta-legal-home{margin-right:auto;font-size:1rem;font-weight:650;letter-spacing:-.02em;color:hsl(var(--foreground,158 30% 7%))}.otta-legal-bar a:focus-visible{outline:2px solid hsl(var(--ring,156 72% 35%));outline-offset:3px;border-radius:.25rem}',
    '.otta-legal-sheet{min-height:calc(100dvh - 3.5rem);border-top:1px solid hsl(var(--border,150 13% 87%));border-radius:1rem 1rem 0 0;background:hsl(var(--card))}@media(min-width:48rem){.otta-legal-bar{padding-inline:1.5rem}.otta-legal-sheet{margin:0 .75rem 2rem;border:1px solid hsl(var(--border,150 13% 87%));border-radius:1rem}}',
    // Marks the clause in view without a script, where the browser can
    '@supports(scroll-target-group:auto){.otta-legal-toc ol{scroll-target-group:auto}.otta-legal-toc a:target-current{color:var(--legal-ink);box-shadow:inset 2px 0 0 var(--legal-green)}}',
    '@media print{:root{color-scheme:light}body{background:none}.otta-legal-bar{display:none}.otta-legal-sheet{border:0;background:none}}',
].join('');

/** A complete HTML page for one document, or for the index when `doc` is omitted, with the nav of every published
 *  document. */
export function pageToHtml(config: LegalConfig, doc?: AssembledLegalDocument): string {
    const docs = listLegalDocuments(config);
    const base = legalBaseOf(config);
    const title = `${doc?.title ?? 'Legal'} | ${config.appName}`;
    const here = ' aria-current="page"';
    const nav = `<nav class="otta-legal-bar" aria-label="Legal documents"><a class="otta-legal-home" href="${escapeHtml(config.siteUrl)}">${escapeHtml(config.appName)}</a><a href="${escapeHtml(base || '/')}"${doc ? '' : here}>Legal</a>${docs
        .map(
            (d) =>
                `<a href="${escapeHtml(`${base}/${d.slug}`)}"${doc?.id === d.id ? here : ''}>${escapeHtml(d.title)}</a>`,
        )
        .join('')}</nav>`;
    return (
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(doc ? `${doc.title} for ${config.appName}.` : `The policies that govern ${config.appName}.`)}">` +
        `<link rel="canonical" href="${escapeHtml(`${config.siteUrl.replace(/\/+$/, '')}${base}${doc ? `/${doc.slug}` : ''}`)}">` +
        `<style>${LEGAL_STYLE}${PAGE_STYLE}</style></head><body>${nav}<main class="otta-legal-sheet">${doc ? documentToHtml(doc) : indexToHtml(config, docs)}</main></body></html>`
    );
}

/** One document as a Markdown file: title, date and body. */
export function documentToMarkdown(doc: AssembledLegalDocument): string {
    return [
        `# ${doc.title}`,
        doc.lastUpdated ? `_Last updated ${doc.lastUpdated}_` : '',
        doc.draft ? `**${doc.draft}**` : '',
        doc.markdown,
        '---',
        doc.copyright,
    ]
        .filter(Boolean)
        .join('\n\n');
}

/** Convenience: assemble and render one document to a full page. */
export const renderLegalPage = (config: LegalConfig, docId: AssembledLegalDocument['id']): string =>
    pageToHtml(config, assembleLegalDocument(docId, config));
