// The landing site's light/dark switch. It lives in @ottabase/ottalanding, whose own tests render to
// strings; this app has the DOM it needs.
import { SCHEME_STORAGE_KEY } from '@ottabase/ottalanding';
import { SchemeToggle } from '@ottabase/ottalanding/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

const scheme = () => document.documentElement.getAttribute('data-scheme');

describe('SchemeToggle', () => {
    afterEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-scheme');
    });

    it('switches the page and remembers the choice', () => {
        document.documentElement.setAttribute('data-scheme', 'light');
        render(<SchemeToggle />);
        const button = screen.getByRole('button', { name: 'Dark mode' });
        expect(button).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(button);
        expect(scheme()).toBe('dark');
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(localStorage.getItem(SCHEME_STORAGE_KEY)).toBe('dark');
    });

    it('puts a saved choice back when the page came up without it', () => {
        // What React leaves behind when it draws the page again in the browser: the server's attribute.
        document.documentElement.setAttribute('data-scheme', 'light');
        localStorage.setItem(SCHEME_STORAGE_KEY, 'dark');
        render(<SchemeToggle />);
        expect(scheme()).toBe('dark');
        expect(screen.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('leaves the theme’s own scheme alone when nothing valid was saved', () => {
        document.documentElement.setAttribute('data-scheme', 'dark');
        localStorage.setItem(SCHEME_STORAGE_KEY, 'purple');
        render(<SchemeToggle />);
        expect(scheme()).toBe('dark');
    });
});
