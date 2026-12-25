import { describe, it, expect } from 'vitest';
import { renderExpiredShortlinkPage, renderShortlinkInterstitialPage, renderShortlinkNotFoundPage } from '../index.js';
import { sanitizeJsonForScript } from '@ottabase/utils/sanitize';

describe('Shortlink Page Renderers', () => {
    describe('renderShortlinkNotFoundPage', () => {
        it('is the expired page as a 404, never cached', async () => {
            const response = renderShortlinkNotFoundPage();
            expect(response.status).toBe(404);
            expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
            expect(response.headers.get('Cache-Control')).toBe('no-store');
            const html = await response.text();
            expect(html).toContain('<title>There is no link here</title>');
            expect(html).toContain('<h1>There is no link here</h1>');
            expect(html).not.toContain('expired');
        });
    });

    describe('renderExpiredShortlinkPage', () => {
        it('should return a Response object', () => {
            const response = renderExpiredShortlinkPage();
            expect(response).toBeInstanceOf(Response);
        });

        it('should return status 410 (Gone)', () => {
            const response = renderExpiredShortlinkPage();
            expect(response.status).toBe(410);
        });

        it('should set Content-Type header to text/html', () => {
            const response = renderExpiredShortlinkPage();
            const contentType = response.headers.get('Content-Type');
            expect(contentType).toBe('text/html; charset=utf-8');
        });

        it('should set Cache-Control header to no-store', () => {
            const response = renderExpiredShortlinkPage();
            const cacheControl = response.headers.get('Cache-Control');
            expect(cacheControl).toBe('no-store');
        });

        it('should contain valid HTML structure', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<!doctype html>');
            expect(html).toContain('<html lang="en">');
            expect(html).toContain('</html>');
        });

        it('should include meta charset UTF-8', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<meta charset="utf-8" />');
        });

        it('should include viewport meta tag', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1" />');
        });

        it('says it has expired in the title', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<title>This link has expired</title>');
        });

        it('should include theme detection script', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('localStorage.getItem("ottabase.theme")');
            expect(html).toContain('data-theme');
        });

        it('should include system theme preference detection', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('prefers-color-scheme');
        });

        it('should include CSS styles', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<style>');
            expect(html).toContain('</style>');
        });

        it('should include expiration message', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<h1>This link has expired</h1>');
            // What to do about it, not only what is wrong.
            expect(html).toContain('Ask whoever sent it for a new one.');
        });

        it('draws the line that stops short', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<svg');
            expect(html).toContain('</svg>');
        });

        it('should have proper content structure', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<div class="wrap">');
            expect(html).toContain('<div class="content">');
            expect(html).toContain('<h1>');
            expect(html).toContain('<p class="message">');
        });

        it('is locked down like the interstitial, and escapes the theme key', async () => {
            const response = renderExpiredShortlinkPage({
                themeStorageKey: '");alert(1)//</script><script>alert(2)</script>',
            });
            expect(response.headers.get('Content-Security-Policy')).toBe(
                renderShortlinkInterstitialPage({ url: 'https://example.com' }).headers.get('Content-Security-Policy'),
            );
            expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
            const html = await response.text();
            expect(html).not.toContain('getItem("");alert(1)');
            expect(html).not.toContain('</script><script>alert(2)');
        });

        it('should include proper body structure', async () => {
            const response = renderExpiredShortlinkPage();
            const html = await response.text();

            expect(html).toContain('<body>');
            expect(html).toContain('</body>');
        });

        it('should not be cached', () => {
            const response = renderExpiredShortlinkPage();
            const cacheControl = response.headers.get('Cache-Control');

            expect(cacheControl).toContain('no-store');
        });
    });

    describe('renderShortlinkInterstitialPage', () => {
        it('should return a Response object', () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            expect(response).toBeInstanceOf(Response);
        });

        it('should return status 200 (OK)', () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            expect(response.status).toBe(200);
        });

        it('should set Content-Type header to text/html', () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const contentType = response.headers.get('Content-Type');
            expect(contentType).toBe('text/html; charset=utf-8');
        });

        it('should set Cache-Control header to no-store', () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const cacheControl = response.headers.get('Cache-Control');
            expect(cacheControl).toBe('no-store');
        });

        it('should contain the target URL in HTML', async () => {
            const targetUrl = 'https://example.com/page';
            const response = renderShortlinkInterstitialPage({
                url: targetUrl,
            });
            const html = await response.text();

            expect(html).toContain(targetUrl);
        });

        it('should use default countdown of 10 seconds', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('var remaining = 10');
        });

        it('should respect custom countdown seconds', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
                seconds: 5,
            });
            const html = await response.text();

            expect(html).toContain('var remaining = 5');
        });

        it('should clamp countdown to minimum of 1 second', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
                seconds: 0,
            });
            const html = await response.text();

            expect(html).toContain('var remaining = 1');
        });

        it('should clamp countdown to maximum of 60 seconds', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
                seconds: 120,
            });
            const html = await response.text();

            expect(html).toContain('var remaining = 60');
        });

        it('should include countdown display element', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('<span id="countdown">');
        });

        it('should include theme detection script', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('localStorage.getItem("ottabase.theme")');
        });

        it('should include redirect functionality script', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('window.location.href');
            expect(html).toContain('setTimeout');
        });

        it('should truncate long URLs', async () => {
            const longUrl = `https://example.com/${'very/long/'.repeat(40)}`;
            const response = renderShortlinkInterstitialPage({
                url: longUrl,
            });
            const html = await response.text();

            // Shortened to read, whole to follow.
            expect(html).toMatch(/very\/[a-z/]*…<\/a>/);
            expect(html).toContain(`href="${longUrl}"`);
        });

        it('should not truncate short URLs', async () => {
            const shortUrl = 'https://example.com';
            const response = renderShortlinkInterstitialPage({
                url: shortUrl,
            });
            const html = await response.text();

            expect(html).toContain(shortUrl);
        });

        it('should include noopener and noreferrer on link', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('rel="noopener noreferrer"');
        });

        it('should have title "Opening link…"', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('<title>Opening link…</title>');
        });

        it('should include proper content structure', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('<div class="wrap">');
            expect(html).toContain('<div class="content">');
            expect(html).toContain('<h1>');
        });

        it('should include countdown in initial display', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
                seconds: 15,
            });
            const html = await response.text();

            expect(html).toContain('<span id="countdown">15</span>');
        });

        it('should have valid HTML structure', async () => {
            const response = renderShortlinkInterstitialPage({
                url: 'https://example.com',
            });
            const html = await response.text();

            expect(html).toContain('<!doctype html>');
            expect(html).toContain('<html lang="en">');
            expect(html).toContain('</html>');
        });

        it('should properly escape URL for JavaScript', async () => {
            const url = 'https://example.com/test?param=value&other=123';
            const response = renderShortlinkInterstitialPage({
                url,
            });
            const html = await response.text();

            // URL should be JSON-stringified in JavaScript
            expect(html).toContain(sanitizeJsonForScript(url));
        });

        it('should handle URLs with special characters', async () => {
            const url = 'https://example.com/path?query=value&other=test#anchor';
            const response = renderShortlinkInterstitialPage({
                url,
            });
            const html = await response.text();

            expect(html).toContain(sanitizeJsonForScript(url));
        });

        it('never emits a javascript: target into href or the redirect script', async () => {
            const html = await renderShortlinkInterstitialPage({ url: 'javascript:alert(1)' }).text();

            expect(html).not.toContain('javascript:');
            // Nothing to follow and nothing that follows by itself.
            expect(html).toContain('<h1>This link cannot be opened</h1>');
            expect(html).not.toContain('<a ');
            expect(html).not.toContain('window.location.href');
        });

        it.each([
            ['https://www.docs.example.com/guide', 'docs.example.com'],
            ['https://example.com:8443/x', 'example.com:8443'],
            // The part before an @ is a user name: the host is what comes after it.
            ['https://your-bank.example@evil.test/login', 'evil.test'],
            // A Cyrillic "a" is not the letter it looks like, and does not get to look like it.
            ['https://ex\u0430mple.com/', 'xn--'],
            ['mailto:ada@example.com', 'ada@example.com'],
        ])('says where %s really leads', async (url, name) => {
            const html = await renderShortlinkInterstitialPage({ url }).text();
            expect(/<h1>(.*?)<\/h1>/.exec(html)![1]).toContain(name);
        });

        it('can be stopped, and says so', async () => {
            const html = await renderShortlinkInterstitialPage({ url: 'https://example.com' }).text();
            expect(html).toContain('Stay here');
            expect(html).toContain('clearTimeout(timer)');
        });

        it('escapes markup in the target URL and theme key', async () => {
            const html = await renderShortlinkInterstitialPage({
                url: 'https://example.com/"><img src=x onerror=alert(1)>',
                themeStorageKey: '</script><script>alert(1)</script>',
            }).text();

            expect(html).not.toContain('"><img');
            expect(html).not.toContain('</script><script>alert(1)');
        });
    });
});
