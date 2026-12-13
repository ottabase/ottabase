// ============================================================
// The Turnstile site key a page renders with
// ============================================================
// Kept free of imports: the Worker adds this tag to the pages it serves, and the Vite dev server
// (vite.turnstile-dev.ts) adds the same tag to the pages it serves in development.
// ============================================================

/** The two Turnstile names, wherever they come from: the Worker's env, or the local dev files. */
export interface TurnstileKeys {
    TURNSTILE_SITE_KEY?: string;
    TURNSTILE_SECRET_KEY?: string;
}

/** The site key pages render with, or null when bot checks are off (they need both keys). */
export function turnstileSiteKey(env: TurnstileKeys): string | null {
    return (
        (env.TURNSTILE_SITE_KEY?.trim() && env.TURNSTILE_SECRET_KEY?.trim() && env.TURNSTILE_SITE_KEY.trim()) || null
    );
}

/** The `<meta>` the widget reads its site key from, added to every HTML document when checks are on. */
export function turnstileMetaTag(env: TurnstileKeys): string | null {
    const siteKey = turnstileSiteKey(env);
    // Site keys are letters, digits, `_` and `-`; anything else is a misconfiguration, not markup.
    if (!siteKey || !/^[A-Za-z0-9_-]+$/.test(siteKey)) return null;
    return `<meta name="turnstile-site-key" content="${siteKey}">`;
}
