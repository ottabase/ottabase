import { sanitizeJsonForScript } from '@ottabase/utils/sanitize';

/** Default localStorage key for theme (must match app's theme provider) */
export const DEFAULT_THEME_STORAGE_KEY = 'ottabase.theme';

/**
 * What every standalone shortlink page is served with. The strict CSP is the second lock behind the
 * escaping: the page may run its own inline script and style, and reach nothing else.
 */
export const SHORTLINK_PAGE_HEADERS = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
} as const;

export function escapeHtml(value: string): string {
    return value.replace(
        /[&<>"']/g,
        (character) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            })[character] as string,
    );
}

/** The whole document of a shortlink page. `body` and `css` are trusted markup: escape what goes into them. */
export function shortlinkDocument(page: {
    title: string;
    body: string;
    css?: string;
    themeStorageKey?: string;
}): string {
    const themeKeyJson = sanitizeJsonForScript(page.themeStorageKey ?? DEFAULT_THEME_STORAGE_KEY);
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${escapeHtml(page.title)}</title>
    <script>
      (function () {
        try {
          var theme = localStorage.getItem(${themeKeyJson});
          if (theme === "dark" || theme === "light") {
            document.documentElement.setAttribute("data-theme", theme);
          } else if (theme === "system") {
            document.documentElement.setAttribute(
              "data-theme",
              window.matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light",
            );
          }
        } catch (e) {
          // ignore
        }
      })();
    </script>
    <style>
${getShortlinkPageCss()}${page.css ?? ''}
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="content">
${page.body}
      </div>
    </div>
  </body>
</html>`;
}

/**
 * Self-contained CSS for the standalone shortlink pages (interstitial + expired).
 *
 * The page is served before any app has loaded, so it carries the few Design System v1 values it
 * needs (ink, paper, the green) rather than the tokens. Dark mode uses an explicit `data-theme` on
 * <html> (set by the inline theme script) with a `prefers-color-scheme` fallback.
 */
export function getShortlinkPageCss(): string {
    const dark = `--bg: hsl(156 22% 5.2%);
  --text: hsl(150 20% 93%);
  --muted: hsl(152 7% 64%);
  --border: hsl(154 12% 20%);
  --input: hsl(152 10% 30%);
  --accent: hsl(155 54% 47%);
  --accent-hover: hsl(154 62% 57%);
  --on-accent: hsl(157 70% 6%);`;
    return `:root {
  color-scheme: light dark;
  --bg: hsl(150 14% 95.6%);
  --text: hsl(158 30% 7%);
  --muted: hsl(154 8% 36%);
  --border: hsl(150 13% 84%);
  --input: hsl(152 10% 70%);
  --accent: hsl(157 82% 26%);
  --accent-hover: hsl(158 84% 21%);
  --on-accent: #ffffff;
}
[data-theme="light"] { color-scheme: light; }
[data-theme="dark"] {
  color-scheme: dark;
  ${dark}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    ${dark}
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font: 1rem/1.6 "Inter", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
  background: var(--bg);
  color: var(--text);
  -webkit-font-smoothing: antialiased;
}
.wrap { min-height: 100vh; min-height: 100dvh; display: grid; align-items: center; padding: 2rem 1.5rem; }
.content { width: 100%; max-width: 40rem; margin: 0 auto; }
h1 {
  margin: 0;
  font-size: clamp(2rem, 1.25rem + 3.6vw, 3.5rem);
  font-weight: 700;
  line-height: 1.04;
  letter-spacing: -0.045em;
  text-wrap: balance;
  overflow-wrap: anywhere;
}
p { margin: 0; color: var(--muted); text-wrap: pretty; }
a { color: inherit; text-decoration-color: var(--input); text-underline-offset: 0.25em; }
a:hover { text-decoration-color: currentColor; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }
.message { margin-top: 1rem; max-width: 34rem; font-size: 1.125rem; }
`;
}
