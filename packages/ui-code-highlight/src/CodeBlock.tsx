'use client';
import { useClipboard } from '@ottabase/ui';
import { sanitizeBlockHtml } from '@ottabase/utils/sanitize';
import hljs from 'highlight.js/lib/core';
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { memo, useMemo, useState } from 'react';

// Import common languages
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import ini from 'highlight.js/lib/languages/ini';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';

// Register languages (ini supports toml-like syntax)
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('tsx', typescript);
hljs.registerLanguage('jsx', typescript);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('scss', scss);
hljs.registerLanguage('json', json);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('text', plaintext);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('toml', ini);

/**
 * Shell without the grammar's list of utilities. It paints a known name wherever it stands, so `pnpm dev:kill` had a green
 * "kill" and `git clone` a green "clone". What is left is what a shell reads: its own words, strings, variables, comments.
 */
const shell: typeof bash = (highlighter) => {
    const grammar = bash(highlighter);
    const { $pattern, keyword, literal } = grammar.keywords as Record<string, unknown>;
    return { ...grammar, keywords: { $pattern, keyword, literal } as typeof grammar.keywords };
};
for (const name of ['bash', 'shell', 'sh', 'zsh']) hljs.registerLanguage(name, shell);

function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Parse "3,5-7,9" into [3,5,6,7,9] */
function parseHighlightLines(spec: string | number[] | { start: number; end: number }[]): Set<number> {
    const set = new Set<number>();
    if (Array.isArray(spec)) {
        for (const item of spec) {
            if (typeof item === 'number') set.add(item);
            else if (typeof item === 'object' && 'start' in item && 'end' in item) {
                for (let i = item.start; i <= item.end; i++) set.add(i);
            }
        }
        return set;
    }
    const s = String(spec).trim();
    if (!s) return set;
    for (const part of s.split(/[,;]/)) {
        const dash = part.indexOf('-');
        if (dash >= 0) {
            const a = parseInt(part.slice(0, dash), 10);
            const b = parseInt(part.slice(dash + 1), 10);
            for (let i = a; i <= b; i++) set.add(i);
        } else {
            const n = parseInt(part, 10);
            if (!isNaN(n)) set.add(n);
        }
    }
    return set;
}

export interface CodeBlockProps {
    code: string;
    language?: string;
    filename?: string;
    showLineNumbers?: boolean;
    lineNumberStart?: number;
    maxHeight?: string;
    wrapLongLines?: boolean;
    hideHeader?: boolean;
    hideCopyButton?: boolean;
    highlightLines?: string | number[] | { start: number; end: number }[];
    tabSize?: number;
    collapsible?: boolean;
    collapsibleThreshold?: number;
    className?: string;
}

function CodeBlockInner({
    code,
    language = 'plaintext',
    filename,
    showLineNumbers = false,
    lineNumberStart = 1,
    maxHeight,
    wrapLongLines = false,
    hideHeader = false,
    hideCopyButton = false,
    highlightLines,
    tabSize = 4,
    collapsible = false,
    collapsibleThreshold = 20,
    className = '',
}: CodeBlockProps) {
    const { copy, copied } = useClipboard({ timeout: 2000 });
    const [expanded, setExpanded] = useState(true);

    // lineNumberStart: default 1 if not set, or if 0 / alphabets / invalid
    const start = Math.max(1, Math.floor(Number(lineNumberStart)) || 1);

    const lines = code.split('\n');
    const shouldCollapse = collapsible && lines.length > collapsibleThreshold;
    const highlightSet = highlightLines ? parseHighlightLines(highlightLines) : null;

    const highlightedHtml = useMemo(() => {
        // A language nobody registered (http, cmd) is shown plain; asking for it would log an error
        return hljs.getLanguage(language) ? hljs.highlight(code, { language }).value : escapeHtml(code);
    }, [code, language]);

    // Split highlighted HTML by lines so we can render line numbers inline (scroll together)
    const lineHtmls = useMemo(() => highlightedHtml.split('\n'), [highlightedHtml]);

    const preStyle: React.CSSProperties = useMemo(() => {
        const s: React.CSSProperties = {};
        if (wrapLongLines) {
            s.whiteSpace = 'pre-wrap';
            // A token or an address is one word: without this its end is cut off
            s.overflowWrap = 'anywhere';
        }
        if (tabSize) s.tabSize = tabSize;
        if (maxHeight) s.maxHeight = maxHeight;
        return s;
    }, [wrapLongLines, tabSize, maxHeight]);

    return (
        <div
            data-slot="code-block"
            data-brand-scope="terminal"
            className={`code-block-wrapper overflow-hidden rounded-xl border ${className}`}
        >
            {!hideHeader && (
                <div className="code-block-header flex h-10 items-center justify-between border-b pl-[1.125rem] pr-1.5">
                    <div className="flex items-center gap-2">
                        {filename && <span className="text-xs font-medium text-muted-foreground">{filename}</span>}
                        {!filename && language !== 'plaintext' && (
                            <span className="text-xs text-muted-foreground">{language}</span>
                        )}
                    </div>
                    {!hideCopyButton && (
                        <button
                            type="button"
                            onClick={() => void copy(code)}
                            className="code-block-copy-btn flex h-7 items-center gap-1.5 rounded-md px-2.5 font-sans text-xs font-medium text-muted-foreground transition duration-fast ease-theme hover:bg-muted hover:text-foreground"
                            title="Copy code"
                        >
                            {copied ? (
                                <>
                                    <Check className="draw-in size-3.5 text-success" />
                                    <span>Copied</span>
                                </>
                            ) : (
                                <>
                                    <Copy className="draw-line size-3.5" />
                                    <span>Copy</span>
                                </>
                            )}
                        </button>
                    )}
                </div>
            )}

            <div className="code-block-content relative">
                {shouldCollapse && (
                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        className="code-block-collapse-btn absolute top-1 right-2 z-10 flex items-center gap-1 rounded-md px-2 py-1 font-sans text-xs text-muted-foreground transition duration-fast ease-theme hover:bg-muted hover:text-foreground"
                    >
                        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        {expanded ? 'Collapse' : `Expand (${lines.length} lines)`}
                    </button>
                )}

                {(!shouldCollapse || expanded) && (
                    <pre
                        className={`code-block-pre !m-0 overflow-x-auto overflow-y-auto ${showLineNumbers ? 'code-block-with-lines' : ''}`}
                        style={preStyle}
                    >
                        {showLineNumbers ? (
                            lineHtmls.map((lineHtml, i) => {
                                const num = start + i;
                                const isHighlighted = highlightSet?.has(num) ?? false;
                                return (
                                    <span key={i} className="code-block-line" data-marked={isHighlighted || undefined}>
                                        <span className={'code-block-line-num select-none'}>{num}</span>
                                        <span
                                            className={`hljs language-${language} !bg-transparent`}
                                            dangerouslySetInnerHTML={{
                                                __html: sanitizeBlockHtml(lineHtml || ' '),
                                            }}
                                        />
                                    </span>
                                );
                            })
                        ) : (
                            <code
                                className={`hljs language-${language} !bg-transparent`}
                                dangerouslySetInnerHTML={{ __html: sanitizeBlockHtml(highlightedHtml) }}
                            />
                        )}
                    </pre>
                )}

                {shouldCollapse && !expanded && (
                    <div className="p-4 text-xs text-muted-foreground">{lines.length} lines, folded</div>
                )}
            </div>
        </div>
    );
}

export const CodeBlock = memo(CodeBlockInner);
