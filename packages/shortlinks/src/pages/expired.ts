import { escapeHtml, shortlinkDocument, SHORTLINK_PAGE_HEADERS } from './styles';

export type ExpiredPageOptions = {
    /** localStorage key for theme detection (default: ottabase.theme) */
    themeStorageKey?: string;
};

/** The one page both dead ends share: an expired link (410) and a code that was never a link (404). */
function renderUnavailablePage(
    page: { status: 404 | 410; title: string; message: string },
    options?: ExpiredPageOptions,
): Response {
    const html = shortlinkDocument({
        title: page.title,
        themeStorageKey: options?.themeStorageKey,
        css: `.line { display: block; width: 100%; max-width: 22rem; margin: 0 0 2rem; }
.line path, .line circle { fill: none; stroke-width: 6; stroke-linecap: round; }
.line .ghost { stroke: var(--input); }
.line .ink { stroke: var(--accent); }
`,
        // The same line the interstitial draws, stopped short of where it was going.
        body: `        <svg class="line" viewBox="0 0 352 24" aria-hidden="true" focusable="false">
          <path class="ink" d="M4 12H176" />
          <path class="ghost" d="M212 12H214M250 12H252M288 12H290" />
          <circle class="ghost" cx="338" cy="12" r="8" />
        </svg>
        <h1>${escapeHtml(page.title)}</h1>
        <p class="message">${escapeHtml(page.message)}</p>`,
    });
    return new Response(html, { status: page.status, headers: { ...SHORTLINK_PAGE_HEADERS } });
}

export function renderExpiredShortlinkPage(options?: ExpiredPageOptions): Response {
    return renderUnavailablePage(
        {
            status: 410,
            title: 'This link has expired',
            message: 'It had an end date, and that has passed. Ask whoever sent it for a new one.',
        },
        options,
    );
}

/** For a code no shortlink has: the same page as an expired link, as a 404. */
export function renderShortlinkNotFoundPage(options?: ExpiredPageOptions): Response {
    return renderUnavailablePage(
        {
            status: 404,
            title: 'There is no link here',
            message:
                'Check the address for a missing or extra letter; capitals count. If it is right, ask whoever sent it for a new one.',
        },
        options,
    );
}
