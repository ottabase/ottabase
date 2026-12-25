import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ANIMATIONS,
    CURVES,
    FACES,
    FAMILIES,
    RADII,
    SHADOWS,
    SIZES,
    SPACES,
    SPEEDS,
    radiusRule,
    readClass,
    readClasses,
    resolveCss,
} from '../tokens';

const theme = readFileSync(
    resolve(__dirname, '../../../../../../../packages/ui-tailwind/styles/tailwind.base.css'),
    'utf8',
);

describe('what a class reads', () => {
    it('follows a class to its variable, through a state in front of it', () => {
        expect(readClass('bg-primary')).toEqual({ className: 'bg-primary', kind: 'colour', variable: '--primary' });
        expect(readClass('hover:bg-primary-hover')).toMatchObject({ variable: '--primary-hover', when: 'hovered' });
        expect(readClass('bg-primary/20')).toMatchObject({ variable: '--primary' });
        expect(readClass('bg-sidebar')).toMatchObject({ variable: '--sidebar-background' });
        expect(readClass('font-sans')).toMatchObject({ kind: 'font', variable: '--font-body' });
        expect(readClass('p-card')).toMatchObject({ kind: 'space', variable: '--spacing-card' });
    });

    it('leaves out classes that read nothing', () => {
        expect(readClasses('flex text-sm text-center border border-t-0 px-4 h-9 text-4xl text-balance')).toEqual([]);
    });

    it('says what the theme file says', () => {
        for (const name of ['primary-hover', 'accent-line', 'success-soft', 'faint-foreground', 'chart-8']) {
            const { variable } = readClass(`bg-${name}`)!;
            expect(theme).toMatch(new RegExp(`--color-${name}: hsl\\(var\\(${variable}[,)]`));
        }
        for (const size of ['sm', 'md', 'xl', '2xl']) {
            expect(theme).toContain(`--radius-${size}: var(--radius-${size}, ${radiusRule(`rounded-${size}`)})`);
        }
    });
});

/** Every `--key: value` of one kind in the theme block, with the line breaks of the long ones closed up. */
function inTheme(kind: string): Map<string, string> {
    const block = theme.slice(theme.indexOf('@theme inline reference {'), theme.indexOf('@keyframes'));
    const found = [...block.matchAll(new RegExp(`^    --${kind}-([\\w-]+):\\s*([^;]+);`, 'gm'))];
    return new Map(found.map(([, name, value]) => [name, value.replace(/\s+/g, ' ')]));
}

describe('the wall', () => {
    it('has every colour of the theme, once', () => {
        const shown = FAMILIES.flatMap(([, tokens]) =>
            tokens.map(({ className }) => className.replace(/^[a-z]+-/, '')),
        );
        expect([...shown].sort()).toEqual([...inTheme('color').keys()].sort());
        expect(new Set(shown).size).toBe(shown.length);
    });

    it('has every other token of the theme, written as the theme writes it', () => {
        const same = (tokens: Array<{ className: string; css: string }>, kind: string) => {
            const own = [...inTheme(kind)].filter(([name]) => !name.includes('--'));
            expect(Object.fromEntries(tokens.map((t) => [t.className.replace(/^[a-z]+-/, ''), t.css]))).toEqual(
                Object.fromEntries(own),
            );
        };
        same(RADII, 'radius');
        same(SHADOWS, 'shadow');
        same(SPACES, 'spacing');
        same(SIZES, 'text');
        same(CURVES, 'ease');
        same(ANIMATIONS, 'animate');
        for (const { className, css } of FACES) {
            expect(inTheme('font').get(className.replace('font-', ''))).toContain(css);
        }
        expect(FACES).toHaveLength(inTheme('font').size);
        expect(SPEEDS.map(({ css }) => css)).toEqual([
            'var(--duration-fast)',
            'var(--duration-normal)',
            'var(--duration-slow)',
        ]);
    });

    it('works out a value from what is set, and from what the theme falls back to', () => {
        const set: Record<string, string> = {
            '--radius': '0.5rem',
            '--shadow-md': '0 1px 2px red',
            '--ease': 'linear',
        };
        const read = (variable: string) => set[variable] ?? '';
        expect(resolveCss('var(--shadow-md)', read)).toBe('0 1px 2px red');
        expect(resolveCss('var(--text-sm, 0.875rem)', read)).toBe('0.875rem');
        expect(resolveCss('var(--radius-md, calc(var(--radius) - 2px))', read)).toBe('calc(0.5rem - 2px)');
        expect(resolveCss('live 2.4s var(--ease) infinite', read)).toBe('live 2.4s linear infinite');
    });
});
