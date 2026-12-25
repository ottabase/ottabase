'use client';

import { useEffect, useState } from 'react';
import { SCHEME_STORAGE_KEY } from '../scheme';
import { focusRing } from './shared';

const ICON = 'col-start-1 row-start-1 h-[18px] w-[18px] transition duration-300 ease-out motion-reduce:transition-none';

/** The visitor's saved choice, or null: none made, or storage is blocked. */
function savedScheme(): 'light' | 'dark' | null {
    try {
        const saved = localStorage.getItem(SCHEME_STORAGE_KEY);
        return saved === 'light' || saved === 'dark' ? saved : null;
    } catch {
        return null;
    }
}

/**
 * Light/dark switch for the live site: flips `data-scheme` on <html> and remembers the choice.
 * Icons follow the nearest `data-scheme` through CSS, so the server render is already right —
 * including inside the admin preview, whose frame carries its own `data-scheme`. Both stand in one
 * place and turn past each other, so the button never changes size.
 */
export function SchemeToggle({ className = '' }: { className?: string }) {
    const [dark, setDark] = useState(false);
    useEffect(() => {
        const root = document.documentElement;
        // The layout's script applied a saved choice before the first paint. React puts the server's
        // attribute back when it has to draw the page again in the browser, so it is applied once more.
        const saved = savedScheme();
        if (saved) root.setAttribute('data-scheme', saved);
        setDark(root.getAttribute('data-scheme') === 'dark');
    }, []);

    const toggle = () => {
        const next = document.documentElement.getAttribute('data-scheme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-scheme', next);
        setDark(next === 'dark');
        try {
            localStorage.setItem(SCHEME_STORAGE_KEY, next);
        } catch {
            // private mode / blocked storage: the switch still works for this page view
        }
    };

    return (
        <button
            type="button"
            onClick={toggle}
            aria-label="Dark mode"
            aria-pressed={dark}
            title="Switch between light and dark"
            className={`inline-grid size-11 shrink-0 place-items-center rounded-full @3xl:size-9 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${focusRing} ${className}`}
        >
            {/* Sun (shown in dark mode: "switch to light") */}
            <svg
                viewBox="0 0 24 24"
                className={`${ICON} -rotate-90 scale-50 opacity-0 [[data-scheme=dark]_&]:rotate-0 [[data-scheme=dark]_&]:scale-100 [[data-scheme=dark]_&]:opacity-100`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden
            >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
            {/* Moon (shown in light mode: "switch to dark") */}
            <svg
                viewBox="0 0 24 24"
                className={`${ICON} [[data-scheme=dark]_&]:rotate-90 [[data-scheme=dark]_&]:scale-50 [[data-scheme=dark]_&]:opacity-0`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
            >
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            </svg>
        </button>
    );
}
