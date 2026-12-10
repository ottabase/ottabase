import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_AUTH_REDIRECT, rememberReturnPath, resolveAuthRedirect, safeAuthRedirect } from '../auth-redirect';

// Where login and registration send the person: the page they were stopped at, once, else their profile.
const visit = (path: string) => window.history.replaceState(null, '', path);

describe('the post-auth redirect', () => {
    afterEach(() => {
        sessionStorage.clear();
        visit('/');
    });

    it('lands on the profile when nothing was remembered', () => {
        expect(DEFAULT_AUTH_REDIRECT).toBe('/profile');
        expect(resolveAuthRedirect()).toBe('/profile');
    });

    it('returns to the page a guard stopped, query and hash included, exactly once', () => {
        visit('/billing?plan=team#invoices');
        rememberReturnPath();
        visit('/login');

        expect(resolveAuthRedirect()).toBe('/billing?plan=team#invoices');
        expect(resolveAuthRedirect()).toBe('/profile');
    });

    it('keeps an OAuth authorize request whole, so "Connect" goes on after sign-in', () => {
        const authorize =
            '/oauth/authorize?response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Foauth%2Fmeta.json' +
            '&redirect_uri=http%3A%2F%2F127.0.0.1%3A33418%2Fcallback&state=s1&code_challenge=abc&code_challenge_method=S256';
        visit(authorize);
        rememberReturnPath();
        visit('/login');

        expect(resolveAuthRedirect()).toBe(authorize);
    });

    it('survives the hop from login to register when the link hands the target on', () => {
        visit('/demo/cloudflare/realtime');
        rememberReturnPath();
        visit('/login');
        const loginTarget = resolveAuthRedirect(); // consumed on mount
        rememberReturnPath(loginTarget); // "Create one now"
        visit('/register');

        expect(resolveAuthRedirect()).toBe('/demo/cloudflare/realtime');
    });

    it('refuses a handed-on target that leaves the site', () => {
        rememberReturnPath('//evil.example');
        expect(resolveAuthRedirect()).toBe('/profile');
    });

    it('never returns to an auth page', () => {
        visit('/login?next=1');
        rememberReturnPath();
        expect(resolveAuthRedirect()).toBe('/profile');
    });

    it('refuses a stored target that leaves the site', () => {
        for (const target of ['https://evil.example', '//evil.example', '/\\evil.example', 'evil.example']) {
            sessionStorage.setItem('ottabase.auth.returnTo', target);
            expect(resolveAuthRedirect(), target).toBe('/profile');
        }
    });
});

describe('safeAuthRedirect (the second-factor page callbackUrl)', () => {
    it('keeps a local path and falls back to the profile for anything else', () => {
        expect(safeAuthRedirect('/admin/users?page=2')).toBe('/admin/users?page=2');
        for (const unsafe of [
            null,
            '',
            'https://evil.example',
            '//evil.example',
            '/\\evil.example',
            '/login',
            '/login/two-factor',
        ]) {
            expect(safeAuthRedirect(unsafe)).toBe('/profile');
        }
    });
});
