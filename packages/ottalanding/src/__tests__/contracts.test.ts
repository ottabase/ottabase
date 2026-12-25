import { BUILTIN_THEME_NAMES } from '@ottabase/brand-engine';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGES, DEFAULT_SITE } from '../defaults';
import * as root from '../index';
import {
    newSection,
    PageInputSchema,
    readableOn,
    themeAccent,
    SECTION_TYPES,
    SectionSchema,
    SiteSettingsSchema,
    themeFonts,
    THEMES,
    themeStyles,
} from '../index';
import type { SectionData } from '../sections';

describe('content contracts', () => {
    it('the starter content is valid', () => {
        expect(SiteSettingsSchema.safeParse(DEFAULT_SITE).success).toBe(true);
        for (const page of DEFAULT_PAGES) expect(PageInputSchema.safeParse(page).success, page.path).toBe(true);
    });

    it('the starter pages show off every section type', () => {
        const used = new Set(DEFAULT_PAGES.flatMap((p) => p.sections?.map((s) => s.type) ?? []));
        for (const type of SECTION_TYPES) expect(used.has(type), type).toBe(true);
    });

    it('a new section is a draft: valid shape, required fields still empty', () => {
        const draft = newSection('cta');
        expect(draft).toMatchObject({ type: 'cta', data: {} });
        expect(SectionSchema.safeParse(draft).success).toBe(false);
    });

    it('accepts the href forms people actually use and nothing else', () => {
        const hero = (href: string) => ({
            id: 'h',
            type: 'hero',
            data: { title: 't', actions: [{ label: 'l', href }] },
        });
        for (const ok of ['https://x.dev', '/about', '#pricing', 'mailto:a@b.co', 'tel:+1']) {
            expect(SectionSchema.safeParse(hero(ok)).success, ok).toBe(true);
        }
        for (const bad of [
            'javascript:alert(1)',
            'data:text/html,x',
            'ftp://x',
            'about',
            '//evil.com',
            '/\\evil.com',
        ]) {
            expect(SectionSchema.safeParse(hero(bad)).success, bad).toBe(false);
        }
    });

    it('rejects pages D1 could not store, duplicate section ids and absurd paths, with readable errors', () => {
        const answer = 'x'.repeat(4000);
        const faq = (i: number) => ({
            id: `s${i}`,
            type: 'faq',
            data: { items: Array.from({ length: 20 }, () => ({ question: 'q', answer })) },
        });
        const huge = PageInputSchema.safeParse({
            path: '/big',
            title: 't',
            sections: Array.from({ length: 10 }, (_, i) => faq(i)),
        });
        expect(huge.success).toBe(false);
        expect(huge.error!.issues[0]).toMatchObject({
            path: ['sections'],
            message: expect.stringMatching(/too much content/),
        });

        const text = { type: 'text', data: { body: 'x' } };
        const dup = PageInputSchema.safeParse({
            path: '/a',
            title: 't',
            sections: [
                { id: 'same', ...text },
                { id: 'same', ...text },
            ],
        });
        expect(dup.success).toBe(false);

        expect(PageInputSchema.safeParse({ path: '/' + 'a'.repeat(300), title: 't' }).success).toBe(false);
    });

    it('only accepts a full http(s) address as the public site URL', () => {
        const withUrl = (siteUrl: string) => SiteSettingsSchema.safeParse({ ...DEFAULT_SITE, siteUrl }).success;
        for (const ok of ['', 'https://acme.dev', 'http://localhost:3000']) expect(withUrl(ok), ok).toBe(true);
        for (const bad of ['/about', '#top', 'mailto:a@b.co', 'tel:+1', 'https://', 'javascript:alert(1)']) {
            expect(withUrl(bad), bad).toBe(false);
        }
    });

    it('accepts linked images as addresses, nothing script-like or protocol-relative', () => {
        const withLogo = (logo: unknown) => SiteSettingsSchema.safeParse({ ...DEFAULT_SITE, logo }).success;
        for (const ok of ['', '/brand/logo-1.png', 'https://cdn.acme.dev/logo.svg']) {
            expect(withLogo(ok), ok).toBe(true);
        }
        for (const bad of ['javascript:alert(1)', '//evil.dev/x.png', 'data:image/png;base64,AAA', 'logo.png']) {
            expect(withLogo(bad), bad).toBe(false);
        }
    });

    it('accepts an uploaded image as a well-formed stored file, never a half-made one', () => {
        const key = 'otta-web/media/0123456789abcdef0123456789abcdef.png';
        const parse = (image: unknown) =>
            SectionSchema.safeParse({ id: 'h', type: 'hero', data: { title: 'T', image } });
        const stored = { key, width: 2400, height: 1200, variants: ['thumb', 'card', 'full'] };
        const ok = parse(stored);
        expect(ok.success && ok.data.data).toEqual({ title: 'T', image: stored });
        expect(parse({ key }).success).toBe(true);
        for (const bad of [
            { key: 'logo.png' },
            { key: '../secrets/0123456789abcdef0123456789abcdef.png' },
            { key, width: 0 },
            { key, width: 1.5 },
            { key, variants: ['huge'] },
            { url: '/api/files/public/x.png' },
            null,
            42,
        ]) {
            expect(parse(bad).success, JSON.stringify(bad)).toBe(false);
        }
        // A broken address keeps its own message; so does an object that is not a stored file.
        const message = 'Upload an image, or use an https:// or /path address';
        for (const bad of ['javascript:alert(1)', { key: 'x' }]) {
            const r = SiteSettingsSchema.safeParse({ ...DEFAULT_SITE, logo: bad });
            expect(!r.success && r.error.issues.map((i) => [i.path.join('.'), i.message])).toEqual([['logo', message]]);
        }
    });

    it('takes a brand color as #rrggbb or empty', () => {
        const withColor = (brandColor: string) => SiteSettingsSchema.safeParse({ ...DEFAULT_SITE, brandColor }).success;
        for (const ok of ['', '#2563EB', '#0f0f0f']) expect(withColor(ok), ok).toBe(true);
        for (const bad of ['red', '#fff', '2563eb', '#2563eb;}body{']) expect(withColor(bad), bad).toBe(false);
    });

    it('creates section ids even where crypto.randomUUID is unavailable (admin over plain http)', () => {
        const original = globalThis.crypto;
        Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
        try {
            const [a, b] = [newSection('hero'), newSection('hero')];
            expect(a.id).toMatch(/^s-/);
            expect(a.id).not.toBe(b.id);
        } finally {
            Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
        }
    });

    it('derives precise types from the descriptors', () => {
        const ok: SectionData<'pricing'> = { plans: [{ name: 'Pro', price: '$9', featured: true, features: ['a'] }] };
        // @ts-expect-error — a plan needs a price
        const missing: SectionData<'pricing'> = { plans: [{ name: 'Pro' }] };
        // @ts-expect-error — featured is a boolean
        const wrong: SectionData<'pricing'> = { plans: [{ name: 'Pro', price: '$9', featured: 'yes' }] };
        expect([ok, missing, wrong]).toHaveLength(3);
    });
});

describe('themes', () => {
    it('every theme is backed by a built-in Brand Engine preset', () => {
        for (const theme of THEMES) expect(BUILTIN_THEME_NAMES).toContain(theme.preset);
    });

    it('emits both palettes: the theme default on the selector, either one pinnable via data-scheme', () => {
        const { css } = themeStyles('bold', '[data-preview]');
        expect(css.startsWith('[data-preview],[data-preview][data-scheme="dark"]{color-scheme:dark;')).toBe(true);
        expect(css).toContain('}[data-preview][data-scheme="light"]{color-scheme:light;');
        // The two palettes really differ (light and dark backgrounds).
        const backgrounds = [...css.matchAll(/--background:([^;]+);/g)].map((m) => m[1]);
        expect(new Set(backgrounds).size).toBe(2);
        expect(themeStyles('unknown').css.startsWith(':root,:root[data-scheme="light"]{color-scheme:light;')).toBe(
            true,
        );
    });

    it('swaps in a brand color in both schemes, with readable text on it', () => {
        const { css } = themeStyles('launch', ':root', '#facc15'); // a light yellow → dark text
        const primaries = [...css.matchAll(/--primary:([^;]+);/g)].map((m) => m[1]);
        expect(primaries).toHaveLength(2);
        expect(new Set(primaries)).toEqual(new Set(['48 96% 53%']));
        expect([...css.matchAll(/--primary-foreground:([^;]+);/g)].map((m) => m[1])).toEqual(['0 0% 7%', '0 0% 7%']);
        expect(themeStyles('launch', ':root', '#1e3a8a').css).toContain('--primary-foreground:0 0% 100%');
        // Empty or invalid input keeps the theme's own accent.
        expect(themeStyles('launch', ':root', '').css).toBe(themeStyles('launch').css);
        expect(themeStyles('launch', ':root', 'nope').css).toBe(themeStyles('launch').css);
    });

    it('gives every theme its own faces and its own page color, whatever preset it starts from', () => {
        const faces = THEMES.map((t) => themeFonts(t.id).heading);
        expect(new Set(faces).size).toBe(THEMES.length);
        const pages = THEMES.map((t) => /--background:([^;]+);/.exec(themeStyles(t.id).css)?.[1]);
        expect(new Set(pages).size).toBe(THEMES.length);
        // Only the faces a theme draws with are fetched, not the preset's handwriting and mono ones.
        for (const t of THEMES) expect(themeStyles(t.id).fonts).toEqual(themeFonts(t.id).urls);
    });

    it('keeps text readable on every ground a theme sets it on, in both schemes', () => {
        const luminance = (hsl: string) => {
            const [h, s, l] = hsl.match(/[\d.]+/g)!.map(Number);
            const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
            const channel = (n: number) => {
                const k = (n + h / 30) % 12;
                const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
                return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
        };
        const contrast = (a: string, b: string) => {
            const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
            return (hi + 0.05) / (lo + 0.05);
        };
        for (const theme of THEMES) {
            for (const rule of themeStyles(theme.id).css.split('}').filter(Boolean)) {
                const token = (name: string) => new RegExp(`--${name}:([^;]+)`).exec(rule)![1];
                for (const [ink, ground] of [
                    ['foreground', 'background'],
                    ['foreground', 'muted'],
                    ['muted-foreground', 'background'],
                    ['muted-foreground', 'muted'],
                    ['primary-foreground', 'primary'],
                    ['destructive', 'background'],
                    ['destructive', 'card'],
                ]) {
                    const label = `${theme.id}: ${ink} on ${ground}, ${/color-scheme:\w+/.exec(rule)}`;
                    expect(contrast(token(ink), token(ground)), label).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
    });

    it('knows each theme’s heading and body fonts, for drawing the social image', () => {
        const fonts = themeFonts('launch');
        expect(fonts.heading).toBe('Bricolage Grotesque');
        expect(fonts.body).toBe('Instrument Sans');
        expect(fonts.urls.every((u) => u.startsWith('https://fonts.googleapis.com/'))).toBe(true);
        expect(themeAccent('launch')).toBe('#0052f5'); // the look's 220 100% 48%, not the preset's blue
        expect(themeAccent('nope')).toBe(themeAccent('launch'));
        expect(readableOn('#ffffff')).toBe('#111111');
        expect(readableOn('#000000')).toBe('#ffffff');
    });
});

describe('package boundary', () => {
    it('the root entry exports no React components', () => {
        for (const [name, value] of Object.entries(root)) {
            const looksLikeComponent =
                typeof value === 'function' && /^[A-Z]/.test(name) && !/^Landing(Site|Page|Lead)$/.test(name);
            expect(looksLikeComponent, name).toBe(false);
        }
    });

    it('keeps the canvas renderer off the root (Workers import it for SHARE_FIELDS)', () => {
        expect(root).not.toHaveProperty('drawShareCard');
        expect(root).not.toHaveProperty('wrapLines');
        expect(root).toHaveProperty('SHARE_FIELDS');
    });
});
