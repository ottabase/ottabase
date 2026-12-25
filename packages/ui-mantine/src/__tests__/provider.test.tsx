import {
    Button,
    DEFAULT_THEME,
    getPrimaryShade,
    luminance,
    mergeMantineTheme,
    type MantineThemeOverride,
} from '@mantine/core';
import { render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as looks from '../index';
import { ProviderUIMantine } from '../index';

const require = createRequire(import.meta.url);
const styles = path.join(path.dirname(require.resolve('@mantine/core/styles.css')), 'styles');
const provider = readFileSync(path.resolve(__dirname, '../../provider/ProviderUI.tsx'), 'utf8');
const imported = [...provider.matchAll(/^import '@mantine\/core\/styles\/(.+)\.css';$/gm)].map((match) => match[1]);

describe("Mantine's own CSS", () => {
    it('leaves out what restyles the page around it', () => {
        expect(imported).not.toContain('baseline');
        expect(provider).not.toMatch(/^import '@mantine\/core\/styles(\.layer)?\.css'/m);
    });

    it('has every part of the installed version, so a new one cannot arrive undressed', () => {
        const shipped = readdirSync(styles)
            .filter((file) => file.endsWith('.css') && !file.includes('.layer.') && file !== 'baseline.css')
            .map((file) => file.replace(/\.css$/, ''));
        expect([...imported].sort()).toEqual(shipped.sort());
    });

    it('keeps the order Mantine ships it in, which later parts rely on', () => {
        const whole = readFileSync(path.join(styles, '..', 'styles.css'), 'utf8');
        const places = imported
            .map((name) => readFileSync(path.join(styles, `${name}.css`), 'utf8').match(/\.m_[0-9a-f]+/)?.[0])
            .filter((first) => first !== undefined)
            .map((first) => whole.indexOf(first));
        expect(places).toEqual([...places].sort((a, b) => a - b));
    });
});

describe('ProviderUIMantine', () => {
    beforeAll(() => {
        // jsdom has neither, and Mantine asks for both
        window.matchMedia ??= ((query: string) => ({
            matches: false,
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
        })) as unknown as typeof window.matchMedia;
        window.ResizeObserver ??= class {
            observe() {}
            unobserve() {}
            disconnect() {}
        };
    });

    const variables = () =>
        [...document.querySelectorAll('style[data-mantine-styles]')].map((style) => style.textContent).join('\n');

    it('wears the app by default', () => {
        render(
            <ProviderUIMantine colorScheme="light">
                <Button>Save</Button>
            </ProviderUIMantine>,
        );
        expect(variables()).toContain('--mantine-primary-color-filled: hsl(var(--primary))');
        expect(variables()).toContain('--mantine-color-body: hsl(var(--card))');
        expect(document.documentElement.getAttribute('data-mantine-color-scheme')).toBe('light');
    });

    it('takes one of its own looks when asked', () => {
        render(
            <ProviderUIMantine colorScheme="dark" baseTheme="mantine-azure">
                <Button>Save</Button>
            </ProviderUIMantine>,
        );
        expect(variables()).not.toContain('hsl(var(--primary))');
        expect(variables()).not.toContain('hsl(var(--card))');
    });

    it.each(['slate', 'graphite', 'azure', 'aurora', 'artisan'])(
        '%s keeps the words on its main button readable',
        (name) => {
            const look = looks[
                `mantine${name[0].toUpperCase()}${name.slice(1)}` as keyof typeof looks
            ] as MantineThemeOverride;
            const theme = mergeMantineTheme(DEFAULT_THEME, look);
            for (const scheme of ['light', 'dark'] as const) {
                const shade = theme.colors[theme.primaryColor][getPrimaryShade(theme, scheme)];
                // White on it, 4.5:1: a label at 14 px is not large text
                expect(1.05 / (luminance(shade) + 0.05)).toBeGreaterThanOrEqual(4.5);
            }
        },
    );

    it('stays inside one element when given a scope', () => {
        document.documentElement.removeAttribute('data-mantine-color-scheme');
        const { container } = render(
            <ProviderUIMantine colorScheme="dark" scope="[data-here]">
                <div data-here="" />
            </ProviderUIMantine>,
        );
        expect(container.querySelector('[data-here]')?.getAttribute('data-mantine-color-scheme')).toBe('dark');
        expect(document.documentElement.hasAttribute('data-mantine-color-scheme')).toBe(false);
        expect(variables()).toContain('[data-here]');
    });

    it('lets your own theme win', () => {
        render(
            <ProviderUIMantine themeOverride={{ components: { Button: { defaultProps: { children: 'Mine' } } } }}>
                <Button />
            </ProviderUIMantine>,
        );
        expect(screen.getByRole('button', { name: 'Mine' })).toBeTruthy();
    });
});
