import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { MarkdownRenderer } from '../components/MarkdownRenderer';

describe('MarkdownRenderer — blockquote code block reindexing', () => {
    it('renders correct code in blockquotes when outer code blocks exist (simple mode)', () => {
        const md = ['```js', 'const outer = 1;', '```', '', '> ```py', '> inner_val = 2', '> ```'].join('\n');

        const { container } = render(<MarkdownRenderer content={md} codeRenderMode="simple" />);

        // Simple mode: code blocks are rendered as React components with otta-docs-code-enhanced class
        const codeBlocks = container.querySelectorAll('.otta-docs-code-enhanced code');
        expect(codeBlocks).toHaveLength(2);
        expect(codeBlocks[0].textContent).toBe('const outer = 1;');
        expect(codeBlocks[1].textContent).toBe('inner_val = 2');
    });

    it('renders correct code in blockquotes when outer code blocks exist (plain mode)', () => {
        const md = ['```js', 'const outer = 1;', '```', '', '> ```py', '> inner_val = 2', '> ```'].join('\n');

        const { container } = render(<MarkdownRenderer content={md} codeRenderMode="plain" />);

        // Plain mode: code blocks in regular divs
        const codeElements = container.querySelectorAll('.otta-docs-code-block code');
        expect(codeElements).toHaveLength(2);
        expect(codeElements[0].textContent).toBe('const outer = 1;');
        expect(codeElements[1].textContent).toBe('inner_val = 2');
    });

    it('handles multiple code blocks before and inside a blockquote', () => {
        const md = [
            '```js',
            'first();',
            '```',
            '',
            '```ts',
            'second();',
            '```',
            '',
            '> ```bash',
            '> echo "third"',
            '> ```',
        ].join('\n');

        const { container } = render(<MarkdownRenderer content={md} codeRenderMode="simple" />);

        const codeBlocks = container.querySelectorAll('.otta-docs-code-enhanced code');
        expect(codeBlocks).toHaveLength(3);
        expect(codeBlocks[0].textContent).toBe('first();');
        expect(codeBlocks[1].textContent).toBe('second();');
        expect(codeBlocks[2].textContent).toBe('echo "third"');
    });
});

describe('MarkdownRenderer — inline code protects markdown syntax', () => {
    it('does not italicize underscores inside inline code', () => {
        const md = 'Bindings: `OBCF_ANALYTICS_CORE`, `OBCF_ANALYTICS_SHORTLINKS`.';

        const { container } = render(<MarkdownRenderer content={md} />);

        const codes = container.querySelectorAll('.otta-docs-inline-code');
        expect(codes).toHaveLength(2);
        expect(codes[0].textContent).toBe('OBCF_ANALYTICS_CORE');
        expect(codes[1].textContent).toBe('OBCF_ANALYTICS_SHORTLINKS');
        // The underscores must NOT have produced <em> inside the code spans.
        expect(container.querySelector('.otta-docs-inline-code em')).toBeNull();
    });

    it('keeps inline code intact inside table cells', () => {
        const md = ['| Binding | Note |', '| --- | --- |', '| `OBCF_ANALYTICS_CORE` | Event tracking |'].join('\n');

        const { container } = render(<MarkdownRenderer content={md} />);

        const code = container.querySelector('.otta-docs-table .otta-docs-inline-code');
        expect(code?.textContent).toBe('OBCF_ANALYTICS_CORE');
        expect(code?.querySelector('em')).toBeNull();
    });

    it('still applies emphasis outside inline code', () => {
        const md = 'Set _the_ `X_Y` value.';

        const { container } = render(<MarkdownRenderer content={md} />);

        // Prose emphasis still works…
        expect(container.querySelector('em')?.textContent).toBe('the');
        // …but the underscore inside the code is preserved.
        expect(container.querySelector('.otta-docs-inline-code')?.textContent).toBe('X_Y');
    });
});

describe('MarkdownRenderer: inline text', () => {
    const html = (md: string) => render(<MarkdownRenderer content={md} />).container.querySelector('.otta-docs-p')!;

    it('never turns a document into markup it did not ask for', () => {
        const p = html(
            '<script>alert(1)</script> <img src="x.png" onerror="alert(1)"> [x](javascript:alert(1)) <b onclick="x()">bold</b>',
        );
        expect(p.querySelector('script')).toBeNull();
        expect(p.textContent).toContain('<script>alert(1)</script>');
        expect(p.querySelector('img')).not.toHaveAttribute('onerror');
        expect(p.querySelector('a')).toHaveAttribute('href', '#');
        expect(p.querySelector('b')).not.toHaveAttribute('onclick');
    });

    it('reads links with brackets and parentheses in them, bare addresses, and pictures inside links', () => {
        const p = html(
            '[the [inner] one](https://a.test/x_(y)) https://b.test/z. [![badge](https://img.shields.io/x)](./LICENSE)',
        );
        const [first, second, third] = p.querySelectorAll('a');
        expect(first).toHaveAttribute('href', 'https://a.test/x_(y)');
        expect(first).toHaveTextContent('the [inner] one');
        expect(first).toHaveAttribute('rel', 'noopener noreferrer');
        expect(second).toHaveAttribute('href', 'https://b.test/z');
        expect(p.textContent).toContain('b.test/z.');
        expect(third!.querySelector('img.otta-docs-badge')).toHaveAttribute('alt', 'badge');
    });

    it('tells emphasis from the characters it is written with', () => {
        const p = html('**bold *and* more** snake_case_name 2 * 3 * 4 ~~gone~~ OBCF\\_\\* **a `**` b**');
        expect(p.querySelector('strong')).toHaveTextContent('bold and more');
        expect(p.querySelector('strong em')).toHaveTextContent('and');
        expect(p.querySelectorAll('em')).toHaveLength(1);
        expect(p.querySelector('del')).toHaveTextContent('gone');
        expect(p.textContent).toContain('snake_case_name 2 * 3 * 4');
        expect(p.textContent).toContain('OBCF_*');
        expect(p.querySelectorAll('strong')[1]).toHaveTextContent('a ** b');
    });
});

describe('MarkdownRenderer: blocks', () => {
    it('gives a notice a name, a task a state, a table a frame and a drawing no header', () => {
        const { container, getByRole, getAllByRole } = render(
            <MarkdownRenderer
                content={[
                    '> **Warning:** mind it.',
                    '',
                    '- [x] one',
                    '- [ ] two',
                    '',
                    '| a | b |',
                    '| --- | --: |',
                    '| 1 | 2 |',
                    '',
                    '```',
                    '┌──┐',
                    '└──┘',
                    '```',
                ].join('\n')}
            />,
        );
        expect(getByRole('complementary', { name: 'Warning' })).toHaveAttribute('data-kind', 'warning');
        expect(getAllByRole('img').map((mark) => mark.getAttribute('aria-label'))).toEqual(['Done', 'Not done']);
        expect(getByRole('region', { name: 'Table' })).toHaveAttribute('tabindex', '0');
        expect(getByRole('columnheader', { name: 'b' }).style.textAlign).toBe('right');
        expect(container.querySelector('.otta-docs-drawing .code-block-header')).toBeNull();
    });

    it('puts a link on every heading but the first level, and copies the section’s address', () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
        const { getByRole, container } = render(<MarkdownRenderer content={'# Page\n\n## Set it up\n\nText.'} />);
        expect(container.querySelector('h1 a')).toBeNull();
        fireEvent.click(getByRole('link', { name: 'Link to section: Set it up' }));
        expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#set-it-up'));
        window.history.replaceState(null, '', '/');
        vi.unstubAllGlobals();
    });
});
