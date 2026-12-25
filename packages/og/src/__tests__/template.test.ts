import { describe, expect, it } from 'vitest';
import { createOgTemplate, renderOgHtml, titleSize, visibleOn } from '../template';

describe('the default template', () => {
    it('escapes every field and keeps scripts out of the page', () => {
        const html = renderOgHtml({
            title: '<script>alert(1)</script>',
            subtitle: 'a "quoted" & more',
            eyebrow: "it's",
            siteName: '<b>',
            author: '<i>',
        });
        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).toContain('a &quot;quoted&quot; &amp; more');
        expect(html).toContain('it&#39;s');
        expect(html).toContain('<b>&lt;b&gt;</b>');
        expect(html).toContain('&lt;i&gt;');
    });

    it('draws only http(s) images, and switches to the shaded look over a background', () => {
        const plain = renderOgHtml({ title: 'a', logoUrl: 'javascript:alert(1)' });
        expect(plain).not.toContain('<img');
        expect(plain).not.toContain('class="shade"');
        const pictured = renderOgHtml({
            title: 'a',
            imageUrl: 'https://x.test/a.jpg?w=1&h=2',
            logoUrl: 'https://x.test/l.png',
        });
        expect(pictured).toContain('url("https://x.test/a.jpg?w=1&h=2")');
        expect(pictured).toContain('class="shade"');
        expect(pictured).toContain('<img src="https://x.test/l.png" alt="">');
        // One line in both: it is what makes a card recognisable before it is read.
        for (const html of [plain, pictured]) expect(html).toContain('<svg class="line"');
    });

    it('names the site and one thing more: the author, or else the address', () => {
        const signed = renderOgHtml({
            title: 'a',
            siteName: 'Acme',
            domain: 'acme.dev',
            author: 'Sam',
            date: 'Oct 2026',
        });
        expect(signed).toContain('<div class="byline"><span>Sam</span><span>Oct 2026</span></div>');
        expect(signed).not.toContain('acme.dev');
        expect(renderOgHtml({ title: 'a', siteName: 'Acme', domain: 'acme.dev' })).toContain('<span>acme.dev</span>');
        expect(renderOgHtml({ title: 'a', domain: 'acme.dev' })).toContain('<b>acme.dev</b>');
    });

    it('takes the brand colors, the theme, and a web font', () => {
        const html = createOgTemplate({ fontCss: '@import url("https://fonts.test/inter.css");', fontFamily: 'Inter' })(
            {
                title: 'a',
                accent: '#ff0000',
                background: '#123456',
                theme: 'light',
            },
        );
        expect(html).toContain('@import url("https://fonts.test/inter.css");');
        expect(html).toContain('font-family: Inter, -apple-system');
        expect(html).toMatch(/stroke: #[0-9a-f]{6}/);
        expect(html).toContain('background: #123456');
        expect(html).toContain('color: #0c1713');
    });

    it('draws the line in the brand color, lifted only as far as it takes to be seen', () => {
        expect(visibleOn('#6cd5a8', '#08261b', '#f1f6f3')).toBe('#6cd5a8');
        const lifted = visibleOn('#0c7951', '#08261b', '#f1f6f3');
        expect(lifted).not.toBe('#0c7951');
        expect(renderOgHtml({ title: 'a', accent: '#0c7951' })).toContain(`stroke: ${lifted}`);
        expect(renderOgHtml({ title: 'a', accent: '#0c7951', theme: 'light' })).toContain('stroke: #0c7951');
    });

    it('leaves an eyebrow out when the title needs its room', () => {
        const eyebrow = 'Engineering';
        expect(renderOgHtml({ title: 'Why we moved to D1', eyebrow })).toContain('class="eyebrow"');
        expect(renderOgHtml({ title: 'x '.repeat(100), eyebrow })).not.toContain('class="eyebrow"');
    });

    it('sizes the title to its length', () => {
        expect(titleSize('Short')).toBe(132);
        expect(titleSize('x'.repeat(30))).toBe(108);
        expect(titleSize('x'.repeat(60))).toBe(84);
        expect(titleSize('x'.repeat(100))).toBe(68);
        expect(titleSize('x'.repeat(150))).toBe(56);
        // By the room it takes, not the letters it has: full-width scripts and capitals get smaller sooner.
        expect(titleSize('一筆で描く線の物語、そして静かな港の朝について')).toBeLessThan(titleSize('x'.repeat(23)));
        expect(titleSize('WM'.repeat(16))).toBeLessThan(titleSize('x'.repeat(32)));
        expect(titleSize('線'.repeat(200))).toBe(38);
    });
});
