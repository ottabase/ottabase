import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CodeBlock } from '../CodeBlock';

/** Every coloured word of a snippet, with the name of its colour. */
function coloured(code: string, language: string) {
    const { container } = render(<CodeBlock code={code} language={language} />);
    return [...container.querySelectorAll('code [class*="hljs-"]')].map((el) => [
        el.className.replace('hljs-', ''),
        el.textContent,
    ]);
}

describe('shell commands', () => {
    it('does not colour a word because a program has the same name', () => {
        expect(coloured('pnpm env:secrets\npnpm dev:kill\ngit clone repo\ncd app', 'bash')).toEqual([]);
    });

    it('still colours what the shell itself reads', () => {
        const words = coloured('# start\nif true; then echo "hello $USER"; fi', 'sh');
        expect(words).toContainEqual(['comment', '# start']);
        expect(words.filter(([colour]) => colour === 'keyword').map(([, word]) => word)).toEqual(['if', 'then', 'fi']);
        expect(words.some(([colour, word]) => colour === 'string' && word?.includes('hello'))).toBe(true);
        expect(words).toContainEqual(['variable', '$USER']);
    });

    it('leaves other languages as they were', () => {
        expect(coloured("const env = 'x';", 'ts')).toContainEqual(['keyword', 'const']);
    });
});
