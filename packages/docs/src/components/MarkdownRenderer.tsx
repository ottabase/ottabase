import { TableOfContents as UiTableOfContents, useClipboard, type TableOfContentsItem } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import { parseMarkdown, plainText, type Block, type CalloutKind } from '../markdown';
import type { DocsCodeRenderMode, TocItem } from '../types';
import { extractToc, headingId } from '../utils';
import { renderInline, type InlineContext } from './Inline';

export interface MarkdownRendererProps {
    content: string;
    className?: string;
    /** Code block rendering: 'simple' (copy + lang) or 'ui-code-highlight' for syntax highlighting */
    codeRenderMode?: DocsCodeRenderMode;
    /** Where a link and a picture lead. Left out, addresses are used as they are written. */
    links?: Partial<InlineContext>;
}

/** Moves to a heading by the hash of a link to it, and leaves the address pointing at it. */
export function goToHeading(hash: string, smooth = true): boolean {
    const wanted = decodeURIComponent(hash.replace(/^#/, ''));
    // GitHub keeps underscores and doubled dashes in an anchor, this viewer's ids do not
    const target = document.getElementById(wanted) ?? document.getElementById(headingId(wanted.replace(/-/g, ' ')));
    if (!target) return false;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView?.({ behavior: smooth && !calm ? 'smooth' : 'instant', block: 'start' });
    window.history.replaceState(window.history.state, '', `#${target.id}`);
    return true;
}

/** Links to a heading stay on the page; anything with a protocol opens beside it. */
export const plainLinks: InlineContext = {
    link: (href) => {
        if (href.startsWith('#')) {
            return {
                href,
                onClick: (event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    // Handled here so a client router never takes the hash for a navigation
                    event.preventDefault();
                    goToHeading(href);
                },
            };
        }
        return { href, external: /^https?:\/\//i.test(href) };
    },
    image: (src) => src,
};

interface RenderContext {
    inline: InlineContext;
    mode: DocsCodeRenderMode;
}

/**
 * A markdown document as React elements: tables in their own scrolling frame, code in the terminal, notices, task
 * lists, folded details, and a link on every heading. No part of it goes through an HTML string.
 */
export const MarkdownRenderer = memo(function MarkdownRenderer({
    content,
    className = '',
    codeRenderMode = 'ui-code-highlight',
    links,
}: MarkdownRendererProps) {
    const blocks = useMemo(() => parseMarkdown(content), [content]);
    const context: RenderContext = {
        mode: codeRenderMode,
        inline: { link: links?.link ?? plainLinks.link, image: links?.image ?? plainLinks.image },
    };
    return <div className={`otta-docs-content ${className}`.trim()}>{renderBlocks(blocks, context)}</div>;
});

function renderBlocks(blocks: Block[], context: RenderContext): ReactNode[] {
    return blocks.map((block, index) => <BlockView key={index} block={block} context={context} />);
}

function BlockView({ block, context }: { block: Block; context: RenderContext }) {
    const inline = (text: string) => renderInline(text, context.inline);
    switch (block.type) {
        case 'heading':
            return <Heading block={block}>{inline(block.text)}</Heading>;
        case 'paragraph':
            return <p className="otta-docs-p">{inline(block.text)}</p>;
        case 'code':
            return <Code lang={block.lang} code={block.code} mode={context.mode} />;
        case 'quote':
            return <blockquote className="otta-docs-blockquote">{renderBlocks(block.blocks, context)}</blockquote>;
        case 'callout':
            return (
                <aside className="otta-docs-callout" data-kind={block.kind} aria-label={block.title}>
                    <CalloutMark kind={block.kind} />
                    <div className="otta-docs-callout-body">
                        <p className="otta-docs-callout-title">{inline(block.title)}</p>
                        {renderBlocks(block.blocks, context)}
                    </div>
                </aside>
            );
        case 'details':
            return (
                <details className="otta-docs-details">
                    <summary>{inline(block.summary)}</summary>
                    <div>{renderBlocks(block.blocks, context)}</div>
                </details>
            );
        case 'rule':
            return <hr className="otta-docs-hr" />;
        case 'table':
            return <Table block={block} inline={inline} />;
        case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            const tasks = block.items.some((item) => item.task);
            return (
                <Tag
                    className={`${block.ordered ? 'otta-docs-ol' : 'otta-docs-ul'}${tasks ? ' otta-docs-tasks' : ''}`}
                    data-loose={block.tight ? undefined : ''}
                    start={block.ordered && block.start !== 1 ? block.start : undefined}
                >
                    {block.items.map((item, index) => {
                        const [first, ...others] = item.blocks;
                        return (
                            <li key={index} data-task={item.task}>
                                {item.task && (
                                    <span
                                        className="otta-docs-box"
                                        role="img"
                                        aria-label={item.task === 'done' ? 'Done' : 'Not done'}
                                    >
                                        <svg viewBox="0 0 16 16" aria-hidden="true">
                                            <path d="M4 8.5 7 11.5 12 5" />
                                        </svg>
                                    </span>
                                )}
                                {/* A one-line item is a line, not a paragraph in a list */}
                                {first?.type === 'paragraph' && block.tight ? (
                                    <>
                                        {inline(first.text)}
                                        {renderBlocks(others, context)}
                                    </>
                                ) : (
                                    renderBlocks(item.blocks, context)
                                )}
                            </li>
                        );
                    })}
                </Tag>
            );
        }
    }
}

function Heading({ block, children }: { block: Extract<Block, { type: 'heading' }>; children: ReactNode }) {
    const { copy, copied } = useClipboard({ timeout: 1600 });
    const Tag = `h${block.level}` as 'h2';
    return (
        <Tag id={block.id} className={`otta-docs-h${block.level}`}>
            {children}
            {/* The "#" is drawn by the stylesheet, so the heading's text stays the heading */}
            {block.level > 1 && block.id && (
                <a
                    className="otta-docs-anchor"
                    href={`#${block.id}`}
                    aria-label={`Link to section: ${plainText(block.text)}`}
                    title="Copy a link to this section"
                    data-copied={copied || undefined}
                    onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        goToHeading(block.id);
                        void copy(window.location.href);
                    }}
                />
            )}
        </Tag>
    );
}

/** A table keeps its own frame and scrolls inside it. Long text gets a wider column than a word or a number does. */
function Table({
    block: { head, aligns, rows },
    inline,
}: {
    block: Extract<Block, { type: 'table' }>;
    inline: (text: string) => ReactNode;
}) {
    const widths = head.map((title, column) => {
        const own = rows.map((row) => plainText(row[column]!));
        if (own.some((cell) => /\d/.test(cell)) && own.every((cell) => !/\p{L}{2}/u.test(cell))) return 'figure';
        return Math.max(...[plainText(title), ...own].map((cell) => cell.length)) > 44 ? 'long' : undefined;
    });
    const align = (column: number): CSSProperties | undefined =>
        aligns[column] === 'left' ? undefined : { textAlign: aligns[column] };
    return (
        <div className="otta-docs-table-wrapper" tabIndex={0} role="region" aria-label="Table">
            <table className="otta-docs-table">
                {/* GitHub needs a header row even where there is nothing to say in it */}
                {head.some(Boolean) && (
                    <thead>
                        <tr>
                            {head.map((cell, column) => (
                                <th key={column} scope="col" style={align(column)} data-width={widths[column]}>
                                    {inline(cell)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                )}
                <tbody>
                    {rows.map((row, index) => (
                        <tr key={index}>
                            {row.map((cell, column) => (
                                <td key={column} style={align(column)} data-width={widths[column]}>
                                    {inline(cell)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** The notice's mark, one stroke each: a loop with a word in it, a bulb, a raised hand of a line, a peak. */
function CalloutMark({ kind }: { kind: CalloutKind }) {
    const paths: Record<CalloutKind, ReactNode> = {
        note: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 7.5v.01" />
            </>
        ),
        tip: (
            <path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.5 10.9c.6.45 1 1.1 1 1.85V16h5v-.25c0-.75.4-1.4 1-1.85A6 6 0 0 0 12 3z" />
        ),
        important: <path d="M4 5h16v11H13l-4.5 4v-4H4zM12 8v3.5M12 13.4v.01" />,
        warning: <path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 16.9v.01" />,
        danger: <path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2zM12 8v5M12 16v.01" />,
    };
    return (
        <svg className="otta-docs-callout-mark" viewBox="0 0 24 24" aria-hidden="true">
            {paths[kind]}
        </svg>
    );
}

/** Normalize language aliases for consistent display and highlight.js */
const LANGUAGES: Record<string, string> = {
    ts: 'typescript',
    js: 'javascript',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    console: 'bash',
    jsonc: 'json',
    mts: 'typescript',
    yml: 'yaml',
    md: 'markdown',
};

/** Boxes and arrows drawn in characters: their lines have to touch, and there is nothing in them to copy. */
const DRAWN = /[\u2500-\u257F\u25B2\u25BC\u25BA\u25C4]/;

function Code({ lang, code, mode }: { lang: string; code: string; mode: DocsCodeRenderMode }) {
    const key = lang.toLowerCase();
    const language = LANGUAGES[key] ?? (key || 'text');
    if (mode === 'plain') {
        return (
            <div className="otta-docs-code-block">
                <pre>
                    <code className={`language-${language}`}>{code}</code>
                </pre>
            </div>
        );
    }
    if (mode === 'simple') return <SimpleCodeBlock lang={language} code={code} />;
    const drawn = (language === 'text' || language === 'plaintext') && DRAWN.test(code);
    return (
        <CodeBlock
            code={code}
            language={language}
            hideHeader={drawn}
            className={drawn ? 'otta-docs-code otta-docs-drawing' : 'otta-docs-code'}
        />
    );
}

/** Simple code block: copy button + lang label, no syntax highlighting */
function SimpleCodeBlock({ lang, code }: { lang: string; code: string }) {
    const { copy, copied } = useClipboard({ timeout: 2000 });
    return (
        <div className="otta-docs-code-block otta-docs-code-enhanced">
            <div className="otta-docs-code-header">
                <span className="otta-docs-code-lang-label">{lang === 'text' ? '' : lang}</span>
                <button type="button" className="otta-docs-code-copy" onClick={() => void copy(code)}>
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre>
                <code className={`language-${lang}`}>{code}</code>
            </pre>
        </div>
    );
}

interface TableOfContentsProps {
    content: string;
    /** The active heading id. Leave undefined and the list follows the scroll over the rendered headings. */
    activeId?: string;
    /** Called after a click scrolled to the heading. */
    onItemClick?: (id: string) => void;
    className?: string;
}

/** Past this many entries a contents list is a second document: it drops its deepest level until it fits. */
const TOC_LIMIT = 30;

function fittingToc(items: TocItem[]): TocItem[] {
    for (const deepest of [4, 3]) {
        const fits = items.filter((item) => item.level <= deepest);
        if (fits.length <= TOC_LIMIT) return fits;
    }
    return items.filter((item) => item.level === 2);
}

/**
 * "On this page" for a markdown document: @ottabase/ui's TableOfContents, unstyled and dressed by the docs
 * stylesheet (`.otta-docs-toc [data-slot=…]`).
 */
export const TableOfContents = memo(function TableOfContents({
    content,
    activeId,
    onItemClick,
    className = '',
}: TableOfContentsProps) {
    const items = useMemo<TableOfContentsItem[]>(
        () => fittingToc(extractToc(content)).map(({ id, text, level }) => ({ id, label: text, depth: level })),
        [content],
    );
    // The scroll follows only the headings that are in the list: another one would leave the list with nothing marked
    const levels = [...new Set(items.map((item) => item.depth ?? 2))];
    const selector = levels.map((level) => `.otta-docs-content > h${level}`).join(', ');

    return (
        <UiTableOfContents
            unstyled
            items={items}
            activeId={activeId}
            selector={selector}
            rescanKey={content}
            offset={88}
            onItemClick={onItemClick}
            title="On this page"
            aria-label="On this page"
            className={`otta-docs-toc ${className}`.trim()}
        />
    );
});
