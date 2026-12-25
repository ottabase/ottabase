import { describe, expect, it } from 'vitest';
import { headingId, parseMarkdown, plainText, type Block } from '../markdown';

const parse = (...lines: string[]) => parseMarkdown(lines.join('\n'));
const p = (text: string): Block => ({ type: 'paragraph', text });

describe('parseMarkdown', () => {
    it('nests lists, keeps code inside its item, and carries on counting after it', () => {
        const [list, end] = parse(
            '1. Install',
            '',
            '    ```bash',
            '    pnpm add x',
            '      --save',
            '    ```',
            '',
            '2. Configure',
            '    - one',
            '        - deeper',
            '    - two',
            '',
            'After.',
        );
        expect(end).toEqual(p('After.'));
        if (list?.type !== 'list') throw new Error('not a list');
        expect([list.ordered, list.start, list.items.length]).toEqual([true, 1, 2]);
        expect(list.items[0]!.blocks).toEqual([
            p('Install'),
            { type: 'code', lang: 'bash', code: 'pnpm add x\n  --save' },
        ]);
        const nested = list.items[1]!.blocks[1];
        if (nested?.type !== 'list') throw new Error('not nested');
        expect(nested.items.map((item) => item.blocks[0])).toEqual([p('one'), p('two')]);
        expect(nested.items[0]!.blocks[1]).toMatchObject({ type: 'list', items: [{ blocks: [p('deeper')] }] });
    });

    it('joins an item that runs over several lines', () => {
        const [list] = parse('- first line', '  goes on', 'and on', '- second');
        expect(list).toMatchObject({ tight: true, items: [{ blocks: [p('first line\ngoes on\nand on')] }, {}] });
    });

    it('starts a numbered list where it says it starts, and reads tasks', () => {
        expect(parse('3. three', '4. four')[0]).toMatchObject({ ordered: true, start: 3 });
        expect(parse('- [x] done', '- [ ] not yet')[0]).toMatchObject({
            items: [
                { task: 'done', blocks: [p('done')] },
                { task: 'open', blocks: [p('not yet')] },
            ],
        });
    });

    it('reads a list, a table or a fence straight after a line of text', () => {
        expect(parse('Text:', '- a', '- b').map((block) => block.type)).toEqual(['paragraph', 'list']);
        expect(parse('Text:', '| a | b |', '| - | - |', '| 1 | 2 |').map((block) => block.type)).toEqual([
            'paragraph',
            'table',
        ]);
        // A year at the start of a line is not a list
        expect(parse('It was', '1986. A good year.')).toHaveLength(1);
    });

    it('keeps an escaped pipe in its cell and gives every row the same number of cells', () => {
        expect(parse('| a | b |', '| :-: | --: |', '| `X\\|null` |', '| 1 | 2 | 3 |')[0]).toEqual({
            type: 'table',
            aligns: ['center', 'right'],
            head: ['a', 'b'],
            rows: [
                ['`X|null`', ''],
                ['1', '2'],
            ],
        });
    });

    it('closes a fence only with one as long, so markdown can show markdown', () => {
        expect(parse('````md', '```js', 'x', '```', '````')[0]).toEqual({
            type: 'code',
            lang: 'md',
            code: '```js\nx\n```',
        });
    });

    it('tells a notice from a quote', () => {
        const kinds = (line: string, ...rest: string[]) => {
            const [block] = parse(`> ${line}`, ...rest.map((more) => `> ${more}`));
            return block?.type === 'callout' ? [block.kind, block.title, block.blocks[0]] : block?.type;
        };
        expect(kinds('[!WARNING]', 'Mind the gap.')).toEqual(['warning', 'Warning', p('Mind the gap.')]);
        expect(kinds('**Note:** use the other one.')).toEqual(['note', 'Note', p('Use the other one.')]);
        expect(kinds('**Note** use the other one.')).toEqual(['note', 'Note', p('Use the other one.')]);
        expect(kinds('**\u25B2 Important:** yours.')).toEqual(['important', 'Important', p('Yours.')]);
        expect(kinds('**Rows travel:** after a sort.')).toEqual(['note', 'Rows travel', p('After a sort.')]);
        expect(kinds('Note: short.')).toEqual(['note', 'Note', p('Short.')]);
        // Bold words that run on into the sentence, or that are a link, are not a label
        expect(kinds('**Layout types** live elsewhere.')).toBe('quote');
        expect(kinds('**[Get started](./QUICKSTART.md)** - in five minutes.')).toBe('quote');
    });

    it('folds <details>, drops comments and centring tags, and leaves any other tag as text', () => {
        expect(
            parse(
                '<!-- a',
                'b -->',
                '<p align="center">',
                'Hi',
                '</p>',
                '<details>',
                '<summary>By hand</summary>',
                '',
                '- a',
                '',
                '</details>',
            ),
        ).toEqual([
            p('Hi'),
            { type: 'details', summary: 'By hand', blocks: [expect.objectContaining({ type: 'list' })] },
        ]);
        expect(parse('<script>alert(1)</script>')).toEqual([p('<script>alert(1)</script>')]);
    });

    it('numbers headings that say the same thing, and reads underlined ones', () => {
        const ids = parse('# Auth', '## Auth', 'Setup', '---', '### Auth').map((block) =>
            block.type === 'heading' ? [block.level, block.id] : block.type,
        );
        expect(ids).toEqual([
            [1, 'auth'],
            [2, 'auth-1'],
            [2, 'setup'],
            [3, 'auth-2'],
        ]);
    });

    it('never hangs or throws on broken input', () => {
        for (const text of ['```', '>', '- ', '|', '| a |\n| - |', '<details>', '<!--', '1.', '#', '**', '- - - x']) {
            expect(() => parseMarkdown(text), text).not.toThrow();
        }
    });
});

describe('plainText and headingId', () => {
    it('keep the words and lose the marks', () => {
        expect(plainText('Use `db:push` with **care** and [the guide](./x.md)')).toBe(
            'Use db:push with care and the guide',
        );
        expect(plainText('`OBCF_ANALYTICS_CORE` and _em_')).toBe('OBCF_ANALYTICS_CORE and em');
        expect(plainText('createCronHandler<Env>(options?)')).toBe('createCronHandler<Env>(options?)');
        expect(headingId('\u{1F680} Quick Start')).toBe('quick-start');
        expect(headingId('[The guide](./x.md) & more')).toBe('the-guide-more');
    });
});
