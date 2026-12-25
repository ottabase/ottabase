/**
 * Markdown to blocks: the part of the viewer that knows what a document is made of. Pure, no React, no HTML strings.
 * The text inside a block is still raw inline markdown; components/Inline.tsx turns that into elements.
 *
 * It reads what a repository's docs use: GitHub's tables, task lists, callouts and `<details>`, lists nested to any
 * depth with code inside them, and the few HTML tags a README opens with. Any other HTML stays visible as text.
 */

export type CalloutKind = 'note' | 'tip' | 'important' | 'warning' | 'danger';
export type Align = 'left' | 'center' | 'right';

export interface ListItem {
    /** Set on a task: `- [x]` is done */
    task?: 'done' | 'open';
    blocks: Block[];
}

export type Block =
    | { type: 'heading'; level: number; id: string; text: string }
    | { type: 'paragraph'; text: string }
    | { type: 'code'; lang: string; code: string }
    | { type: 'quote'; blocks: Block[] }
    | { type: 'callout'; kind: CalloutKind; title: string; blocks: Block[] }
    | { type: 'list'; ordered: boolean; start: number; tight: boolean; items: ListItem[] }
    | { type: 'table'; aligns: Align[]; head: string[]; rows: string[][] }
    | { type: 'details'; summary: string; blocks: Block[] }
    | { type: 'rule' };

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^(\s*)(`{3,}|~{3,})\s*([^`]*)$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}>[ \t]?/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*)|)$/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
/** Tags a README centres its pictures with. They mean nothing here, so their lines are passed over. */
const WRAPPER = /^\s*<\/?(?:p|div|center|picture|source|br)(?:\s[^<>]*)?\/?>\s*$/i;

const isBlank = (line: string | undefined) => line === undefined || line.trim() === '';
const indentOf = (line: string) => line.length - line.trimStart().length;
const dedent = (line: string, by: number) => line.slice(Math.min(by, indentOf(line)));

/** The words of an inline text without its markdown: for a heading's id, a table of contents, a page title. */
export function plainText(text: string): string {
    return text
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/<\/?[a-z][^<>]*>/gi, (tag) =>
            /^<\/?(?:a|img|br|kbd|sub|sup|b|i|em|strong|code)\b/i.test(tag) ? '' : tag,
        )
        .replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, '$1')
        .replace(/[*`]|~~|(^|\s)_+(?=\S)|(?<=\S)_+(?=\s|$)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * The id the renderer gives a heading (before de-duplication): markdown markers stripped, lowercased, dashed.
 * One routine for the renderer, the table of contents and search hits, so all three point at the same element.
 */
export function headingId(text: string): string {
    return plainText(text)
        .replace(/[*_`[\]]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/^-+|-+$/g, ''); // strip leading/trailing dashes (e.g. from emoji prefixes)
}

/** One table row's cells. A pipe is part of a cell only when it is escaped, as on GitHub. */
function cells(line: string): string[] {
    const inner = line
        .trim()
        .replace(/^\|/, '')
        .replace(/(?<!\\)\|$/, '');
    return inner.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

const isTable = (line: string, next: string | undefined) =>
    line.includes('|') && next !== undefined && next.includes('-') && next.includes('|') && DELIMITER.test(next);

/** Whether a line ends the paragraph above it without a blank line between them. */
function interrupts(line: string, next: string | undefined): boolean {
    if (HEADING.test(line) || FENCE.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
    const item = ITEM.exec(line);
    if (item?.[4]) return !/\d/.test(item[2]!) || /^1[.)]$/.test(item[2]!);
    return isTable(line, next) || /^\s*<details\b/i.test(line);
}

const CALLOUTS: [RegExp, CalloutKind][] = [
    [/\b(?:danger|caution)\b/i, 'danger'],
    [/\b(?:warning|security|breaking)\b/i, 'warning'],
    [/\b(?:important|not legal advice)\b/i, 'important'],
    [/\b(?:tip|hint)\b/i, 'tip'],
];
const kindOf = (title: string): CalloutKind => CALLOUTS.find(([word]) => word.test(title))?.[1] ?? 'note';
const sentence = (text: string) => text.replace(/^\s*[a-z]/, (letter) => letter.toUpperCase());

/**
 * A quote that is really a notice: GitHub's `[!NOTE]`, or a first line that opens with its own label ("**Note:** …",
 * "Warning: …"). Bold words that only run on into the sentence are a quote like any other.
 */
function asCallout(lines: string[]): { kind: CalloutKind; title: string; rest: string[] } | null {
    const [first = '', ...rest] = lines;
    const github = /^\s*\[!(note|tip|important|warning|caution)\]\s*$/i.exec(first);
    if (github) {
        const word = github[1]!.toLowerCase();
        return { kind: kindOf(word), title: sentence(word), rest };
    }
    const labelled =
        /^\s*[^\w\s*[]*\s*\*\*([^*[\]]{2,48}?)([:.]?)\*\*([:.]?)\s*(.*)$/.exec(first) ??
        /^\s*()(?=(?:note|tip|warning|important|caution):)(\w+):\s+(.*)$/i.exec(first);
    if (!labelled) return null;
    const plain = labelled[1] === '';
    const title = (plain ? labelled[2]! : labelled[1]!).replace(/^[^\p{L}\p{N}]+/u, '').trim();
    const text = plain ? labelled[3]! : labelled[4]!;
    const closed = plain || Boolean(labelled[2] || labelled[3]) || text === '';
    if (!title || (!closed && !/^(?:note|tip|hint|important|warning|caution|danger)$/i.test(title))) return null;
    return { kind: kindOf(title), title, rest: [sentence(text), ...rest] };
}

class Parser {
    private readonly ids = new Map<string, number>();

    parse(lines: string[]): Block[] {
        const blocks: Block[] = [];
        let i = 0;
        while (i < lines.length) {
            const line = lines[i]!;
            if (isBlank(line) || WRAPPER.test(line)) {
                i++;
                continue;
            }
            if (/^\s*<!--/.test(line)) {
                while (i < lines.length && !lines[i]!.includes('-->')) i++;
                i++;
                continue;
            }

            const fence = FENCE.exec(line);
            if (fence) {
                const [, indent, marks, info] = fence;
                const closing = new RegExp(`^\\s*${marks![0]}{${marks!.length},}\\s*$`);
                const code: string[] = [];
                for (i++; i < lines.length && !closing.test(lines[i]!); i++)
                    code.push(dedent(lines[i]!, indent!.length));
                i++;
                blocks.push({ type: 'code', lang: info!.trim().split(/[\s{]/)[0] ?? '', code: code.join('\n') });
                continue;
            }

            const heading = HEADING.exec(line);
            if (heading) {
                blocks.push(this.heading(heading[1]!.length, heading[2]!));
                i++;
                continue;
            }

            if (RULE.test(line)) {
                blocks.push({ type: 'rule' });
                i++;
                continue;
            }

            if (QUOTE.test(line)) {
                const quoted: string[] = [];
                // A plain line straight after a quoted one still belongs to it
                while (
                    i < lines.length &&
                    !isBlank(lines[i]) &&
                    (QUOTE.test(lines[i]!) || !interrupts(lines[i]!, lines[i + 1]))
                )
                    quoted.push(lines[i++]!.replace(QUOTE, ''));
                const callout = asCallout(quoted);
                blocks.push(
                    callout
                        ? {
                              type: 'callout',
                              kind: callout.kind,
                              title: callout.title,
                              blocks: this.parse(callout.rest),
                          }
                        : { type: 'quote', blocks: this.parse(quoted) },
                );
                continue;
            }

            if (/^\s*<details\b/i.test(line)) {
                const inner: string[] = [];
                let depth = 0;
                do {
                    depth +=
                        (lines[i]!.match(/<details\b/gi)?.length ?? 0) -
                        (lines[i]!.match(/<\/details>/gi)?.length ?? 0);
                    inner.push(lines[i++]!);
                } while (i < lines.length && depth > 0);
                const text = inner
                    .join('\n')
                    .replace(/^\s*<details\b[^>]*>/i, '')
                    .replace(/<\/details>\s*$/i, '');
                const summary = /<summary>([\s\S]*?)<\/summary>/i.exec(text);
                blocks.push({
                    type: 'details',
                    summary: summary?.[1]?.replace(/\s+/g, ' ').trim() || 'More',
                    blocks: this.parse(text.replace(summary?.[0] ?? '', '').split('\n')),
                });
                continue;
            }

            if (isTable(line, lines[i + 1])) {
                const head = cells(line);
                const aligns = cells(lines[i + 1]!).map(
                    (cell): Align => (cell.endsWith(':') ? (cell.startsWith(':') ? 'center' : 'right') : 'left'),
                );
                const rows: string[][] = [];
                for (i += 2; i < lines.length && !isBlank(lines[i]) && lines[i]!.includes('|'); i++) {
                    const row = cells(lines[i]!);
                    rows.push(head.map((_, column) => row[column] ?? ''));
                }
                blocks.push({ type: 'table', aligns: head.map((_, column) => aligns[column] ?? 'left'), head, rows });
                continue;
            }

            if (ITEM.test(line)) {
                const { list, next } = this.list(lines, i);
                blocks.push(list);
                i = next;
                continue;
            }

            const text: string[] = [];
            let underlined = 0;
            while (i < lines.length && !isBlank(lines[i]) && !WRAPPER.test(lines[i]!)) {
                const here = lines[i]!;
                if (text.length > 0) {
                    // A line of === or --- under text makes it a heading
                    if (/^ {0,3}(?:=+|-{2,})\s*$/.test(here)) {
                        underlined = here.trim().startsWith('=') ? 1 : 2;
                        i++;
                        break;
                    }
                    if (interrupts(here, lines[i + 1])) break;
                }
                text.push(here.trimStart());
                i++;
            }
            blocks.push(
                underlined
                    ? this.heading(underlined, text.join(' '))
                    : { type: 'paragraph', text: text.join('\n').trimEnd() },
            );
        }
        return blocks;
    }

    private heading(level: number, text: string): Block {
        const base = headingId(text);
        const seen = this.ids.get(base) ?? 0;
        this.ids.set(base, seen + 1);
        return { type: 'heading', level, id: seen ? `${base}-${seen}` : base, text };
    }

    private list(lines: string[], from: number): { list: Block; next: number } {
        const first = ITEM.exec(lines[from]!)!;
        const ordered = /\d/.test(first[2]!);
        const items: ListItem[] = [];
        let tight = true;
        let i = from;

        while (i < lines.length) {
            const match = ITEM.exec(lines[i]!);
            if (!match || /\d/.test(match[2]!) !== ordered || RULE.test(lines[i]!)) break;
            // Five or more spaces after the marker are part of the text, not of the marker
            const gap = match[3] && match[3].length <= 4 ? match[3].length : 1;
            const inset = match[1]!.length + match[2]!.length + gap;
            const own: string[] = [match[4] ?? ''];
            i++;

            let after: 'item' | 'end' = 'end';
            while (i < lines.length) {
                const line = lines[i]!;
                if (isBlank(line)) {
                    let next = i;
                    while (next < lines.length && isBlank(lines[next])) next++;
                    if (next >= lines.length) break;
                    if (indentOf(lines[next]!) >= inset) {
                        own.push('');
                        i = next;
                        continue;
                    }
                    if (ITEM.test(lines[next]!) && /\d/.test(ITEM.exec(lines[next]!)![2]!) === ordered) {
                        tight = false;
                        i = next;
                        after = 'item';
                    }
                    break;
                }
                if (indentOf(line) >= inset) own.push(line.slice(inset));
                else if (ITEM.test(line)) {
                    after = 'item';
                    break;
                } else if (!interrupts(line, lines[i + 1])) own.push(line.trimStart());
                else break;
                i++;
            }

            const task = /^\[([ xX])\]\s+/.exec(own[0]!);
            if (task) own[0] = own[0]!.slice(task[0].length);
            // A blank line between an item's own paragraphs opens the list up; one before nested code or a list does not
            const blocks = this.parse(own);
            if (blocks.filter((block) => block.type === 'paragraph').length > 1) tight = false;
            items.push({ ...(task && { task: task[1] === ' ' ? 'open' : 'done' }), blocks });
            if (after === 'end') break;
        }
        return {
            list: { type: 'list', ordered, start: ordered ? parseInt(first[2]!, 10) : 1, tight, items },
            next: i,
        };
    }
}

/** Reads a markdown document into blocks. */
export function parseMarkdown(markdown: string): Block[] {
    const lines = markdown
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.replace(/^\t+/, (tabs) => '    '.repeat(tabs.length)));
    return new Parser().parse(lines);
}
