import { sanitizeUrl } from '@ottabase/utils/sanitize';
import { Fragment, type MouseEvent, type ReactNode } from 'react';

/** Where a link in a document leads once this viewer has looked at it. */
export interface ResolvedLink {
    /** Left out when it leads nowhere from here: its words stay, as text */
    href?: string;
    /** Opens in a new tab */
    external?: boolean;
    /** Taken by the viewer instead of the browser: another page, or a place on this one */
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export interface InlineContext {
    link: (href: string) => ResolvedLink;
    /** Left out when there is no such picture from here: its description stays */
    image: (src: string) => string | undefined;
}

/** Tags a document may use for what markdown has no mark for. They carry no attributes across. */
const PAIRED = new Set([
    'kbd',
    'sub',
    'sup',
    'mark',
    'small',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'del',
    'ins',
    'code',
]);
const ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    nbsp: '\u00a0',
    '#39': "'",
    copy: '©',
};

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
const attribute = (tag: string, name: string) =>
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
        .exec(tag)
        ?.slice(1)
        .find((value) => value !== undefined);

/** The end of the code span that starts at `at`, or -1 when nothing closes it. */
function codeEnd(text: string, at: number): number {
    const marks = /^`+/.exec(text.slice(at))![0].length;
    for (let i = at + marks; i < text.length; i++) {
        if (text[i] !== '`') continue;
        const run = /^`+/.exec(text.slice(i))![0].length;
        if (run === marks) return i + run;
        i += run - 1;
    }
    return -1;
}

/** Steps over an escape or a code span, whose contents are never markup. Returns the next place to look. */
function skip(text: string, at: number): number {
    if (text[at] === '\\') return at + 2;
    if (text[at] === '`') {
        const end = codeEnd(text, at);
        if (end > 0) return end;
    }
    return at + 1;
}

/** `[label](address "title")` from the bracket at `at`. */
function readLink(text: string, at: number): { label: string; href: string; title?: string; end: number } | null {
    let depth = 0;
    let close = at;
    for (; close < text.length; close = skip(text, close)) {
        if (text[close] === '[') depth++;
        if (text[close] === ']' && --depth === 0) break;
    }
    if (text[close] !== ']' || text[close + 1] !== '(') return null;
    let end = close + 2;
    for (let open = 1; end < text.length; end++) {
        if (text[end] === '(') open++;
        if (text[end] === ')' && --open === 0) break;
    }
    if (text[end] !== ')') return null;
    const inside = /^\s*<?([^\s<>]*)>?(?:\s+["'](.*)["'])?\s*$/s.exec(text.slice(close + 2, end));
    if (!inside) return null;
    return { label: text.slice(at + 1, close), href: inside[1]!, title: inside[2], end: end + 1 };
}

/** Where the emphasis opened by `marks` at `at` closes, or -1. */
function emphasisEnd(text: string, at: number, marks: string): number {
    const char = marks[0]!;
    for (let i = at + marks.length; i < text.length; ) {
        if (text[i] !== char) {
            i = skip(text, i);
            continue;
        }
        let run = 1;
        while (text[i + run] === char) run++;
        const closes = !/\s/.test(text[i - 1]!) && (char !== '_' || !isWord(text[i + run]));
        if (closes && i > at + marks.length && (run === marks.length || (run > 2 && marks.length < 3))) return i;
        i += run;
    }
    return -1;
}

/**
 * Inline markdown as React elements. Nothing here is ever an HTML string: text is text, addresses go through
 * `sanitizeUrl`, and a tag this function does not know is shown as it was typed.
 */
export function renderInline(text: string, context: InlineContext, insideLink = false): ReactNode[] {
    const out: ReactNode[] = [];
    let plain = '';
    let i = 0;
    const put = (node: ReactNode) => {
        if (plain) out.push(plain);
        plain = '';
        out.push(<Fragment key={out.length}>{node}</Fragment>);
    };
    const inner = (part: string, inLink = insideLink) => renderInline(part, context, inLink);
    const anchor = (href: string, children: ReactNode, title?: string) => {
        const resolved = context.link(href);
        if (!resolved.href) return children;
        return (
            <a
                href={sanitizeUrl(resolved.href)}
                title={title}
                className="otta-docs-link"
                onClick={resolved.onClick}
                {...(resolved.external && { target: '_blank', rel: 'noopener noreferrer' })}
            >
                {children}
            </a>
        );
    };
    const image = (src: string, alt: string, width?: string) => {
        const found = context.image(src);
        if (!found) return alt;
        return (
            <img
                src={sanitizeUrl(found)}
                alt={alt}
                width={width && /^\d+$/.test(width) ? width : undefined}
                loading="lazy"
                className={/shields\.io|badge/i.test(src) ? 'otta-docs-badge' : 'otta-docs-img'}
            />
        );
    };

    while (i < text.length) {
        const char = text[i]!;
        const rest = text.slice(i);

        if (char === '\\') {
            if (text[i + 1] === '\n') put(<br />);
            else if (/[!-/:-@[-`{-~]/.test(text[i + 1] ?? '')) plain += text[i + 1];
            else {
                plain += char;
                i++;
                continue;
            }
            i += 2;
            continue;
        }
        if (char === '`') {
            const end = codeEnd(text, i);
            if (end > 0) {
                const marks = /^`+/.exec(rest)![0].length;
                const code = text.slice(i + marks, end - marks).replace(/\n/g, ' ');
                put(
                    <code className="otta-docs-inline-code">
                        {/^ .*[^ ].* $/.test(code) ? code.slice(1, -1) : code}
                    </code>,
                );
                i = end;
                continue;
            }
        }
        if (char === '!' && text[i + 1] === '[') {
            const found = readLink(text, i + 1);
            if (found) {
                put(image(found.href, found.label));
                i = found.end;
                continue;
            }
        }
        if (char === '[') {
            const found = readLink(text, i);
            if (found) {
                const children = inner(found.label, true);
                put(insideLink ? children : anchor(found.href, children, found.title));
                i = found.end;
                continue;
            }
        }
        if (char === '<') {
            const auto = /^<(https?:\/\/[^\s<>]+|[^\s<>@:/]+@[^\s<>]+\.[^\s<>]+)>/.exec(rest);
            const tag = /^<([a-z]+)(\s[^<>]*)?\/?>/i.exec(rest);
            const name = tag?.[1]!.toLowerCase();
            if (auto) {
                put(anchor(auto[1]!.includes('://') ? auto[1]! : `mailto:${auto[1]}`, auto[1]));
                i += auto[0].length;
                continue;
            }
            if (tag && name === 'br') {
                put(<br />);
                i += tag[0].length;
                continue;
            }
            if (tag && name === 'img') {
                put(image(attribute(tag[0], 'src') ?? '', attribute(tag[0], 'alt') ?? '', attribute(tag[0], 'width')));
                i += tag[0].length;
                continue;
            }
            const close = tag && (name === 'a' || PAIRED.has(name!)) ? rest.toLowerCase().indexOf(`</${name}>`) : -1;
            if (tag && close > 0) {
                const body = rest.slice(tag[0].length, close).trim();
                if (name === 'a') {
                    const href = attribute(tag[0], 'href');
                    put(href && !insideLink ? anchor(href, inner(body, true)) : inner(body));
                } else if (name === 'code') {
                    put(<code className="otta-docs-inline-code">{body}</code>);
                } else {
                    const Tag = name as 'kbd';
                    put(<Tag>{inner(body)}</Tag>);
                }
                i += close + name!.length + 3;
                continue;
            }
        }
        if (char === '*' || char === '_' || (char === '~' && text[i + 1] === '~')) {
            const marks = /^(?:\*{1,3}|_{1,3}|~~)/.exec(rest)![0];
            const opens = !/^\s|^$/.test(text.slice(i + marks.length)) && (char !== '_' || !isWord(text[i - 1]));
            const end = opens ? emphasisEnd(text, i, marks) : -1;
            if (end > 0) {
                const children = inner(text.slice(i + marks.length, end));
                if (char === '~') put(<del>{children}</del>);
                else if (marks.length === 1) put(<em>{children}</em>);
                else if (marks.length === 2) put(<strong>{children}</strong>);
                else
                    put(
                        <strong>
                            <em>{children}</em>
                        </strong>,
                    );
                i = end + marks.length;
                continue;
            }
            plain += marks;
            i += marks.length;
            continue;
        }
        if (char === 'h' && !insideLink && !isWord(text[i - 1])) {
            const url = /^https?:\/\/[^\s<>]*[^\s<>.,:;"'`)\]!?*_]/.exec(rest);
            if (url) {
                put(anchor(url[0], url[0].replace(/^https?:\/\//, '')));
                i += url[0].length;
                continue;
            }
        }
        if (char === '&') {
            const entity = /^&(#?\w+);/.exec(rest);
            const value = entity && ENTITIES[entity[1]!];
            if (value) {
                plain += value;
                i += entity[0].length;
                continue;
            }
        }
        if (char === '\n') {
            // Two spaces before the end of a line break it there; otherwise a line is only where the author wrapped
            if (/ {2}$/.test(plain)) {
                plain = plain.trimEnd();
                put(<br />);
            } else plain += ' ';
            i++;
            continue;
        }
        plain += char;
        i++;
    }
    if (plain) out.push(plain);
    return out;
}
