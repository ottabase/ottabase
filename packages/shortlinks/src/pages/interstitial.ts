import { sanitizeJsonForScript, sanitizeUrl } from '@ottabase/utils/sanitize';
import { DEFAULT_THEME_STORAGE_KEY, escapeHtml, shortlinkDocument, SHORTLINK_PAGE_HEADERS } from './styles';

export { DEFAULT_THEME_STORAGE_KEY };

type InterstitialOptions = {
    url: string;
    seconds?: number;
    /** localStorage key for theme detection (default: ottabase.theme) */
    themeStorageKey?: string;
};

function truncateUrl(url: string, maxLength: number = 60) {
    if (url.length <= maxLength) return url;
    return `${url.slice(0, maxLength - 1)}…`;
}

/**
 * Where a (sanitized) target really leads, as the reader needs to judge it: the host the browser
 * will talk to. Read by the URL parser rather than from the text, so `https://bank.com@evil.test`
 * says evil.test and a lookalike host shows in its punycode form.
 */
function destinationOf(target: string): { lead: string; name: string } {
    if (target === '#')
        return {
            lead: 'What was saved behind it is not a web address. Ask whoever sent it for a new one.',
            name: 'This link cannot be opened',
        };
    if (target.startsWith('/') && !target.startsWith('//'))
        return { lead: 'You are going to', name: 'another page here' };
    try {
        const url = new URL(target, 'https://relative.invalid');
        if (url.protocol === 'mailto:') return { lead: 'You are writing to', name: decode(url.pathname) };
        if (url.protocol === 'tel:') return { lead: 'You are calling', name: decode(url.pathname) };
        if (url.protocol === 'sms:') return { lead: 'You are texting', name: decode(url.pathname) };
        if (url.hostname && url.hostname !== 'relative.invalid') {
            return { lead: 'You are going to', name: url.host.replace(/^www\./, '') };
        }
    } catch {
        // Not a URL the parser accepts: the full text below still says what it is.
    }
    return { lead: 'You are going to', name: 'another page' };
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

const CSS = `.lead { font-size: 1.125rem; margin-bottom: 0.375rem; }
.dest { margin-top: 0.875rem; font: 0.875rem/1.6 "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
/* The line: one stroke, from here to there, in the time the countdown takes. */
.track { height: 6px; margin: 2.25rem 0 1.5rem; border-radius: 6px; background: var(--border); }
.track span { display: block; width: 6px; height: 100%; border-radius: inherit; background: var(--accent); }
.is-running .track span { animation: reach var(--seconds) linear forwards; }
.is-stopped .track span { animation-play-state: paused; }
@keyframes reach { to { width: 100%; } }
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
.timer { margin-right: auto; font-variant-numeric: tabular-nums; }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  padding: 0 1.25rem;
  border: 0;
  border-radius: 10px;
  font: inherit;
  font-size: 0.9375rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  color: var(--on-accent);
  background: var(--accent);
  transition: background-color 120ms, transform 120ms;
}
.btn:hover { background: var(--accent-hover); }
.btn:active { transform: translateY(1px); }
.btn.quiet { color: var(--text); background: none; box-shadow: inset 0 0 0 1px var(--input); }
.btn.quiet:hover { box-shadow: inset 0 0 0 1px var(--muted); }
[hidden] { display: none !important; }
@media (max-width: 34rem) {
  .timer { flex: 1 0 100%; margin-bottom: 0.25rem; }
  .btn { flex: 1; }
}
/* No sweep for readers who asked for less motion: the line moves once a second, with the number. */
@media (prefers-reduced-motion: reduce) {
  .is-running .track span { animation-timing-function: steps(var(--steps)); }
  .btn { transition: none; }
}
@media (forced-colors: active) {
  .btn { border: 1px solid ButtonText; }
  .track { background: GrayText; forced-color-adjust: none; }
  .track span { background: Highlight; }
}
`;

export function renderShortlinkInterstitialPage(options: InterstitialOptions): Response {
    const seconds = Math.max(1, Math.min(60, Math.round(options.seconds ?? 10)));
    // Scheme allowlist: a stored `javascript:`/`data:` target must never reach href or location.href.
    const targetUrl = sanitizeUrl(options.url);
    const leadsSomewhere = targetUrl !== '#';
    const displayUrl = escapeHtml(truncateUrl(targetUrl, 180));
    const targetUrlAttribute = escapeHtml(targetUrl);
    const targetUrlJson = sanitizeJsonForScript(targetUrl);
    const { lead, name } = destinationOf(targetUrl);

    const html = shortlinkDocument({
        title: leadsSomewhere ? 'Opening link…' : name,
        themeStorageKey: options.themeStorageKey,
        css: `${CSS.replace('steps(var(--steps))', () => `steps(${seconds})`)}:root { --seconds: ${seconds}s; }
`,
        body: leadsSomewhere
            ? `        <p class="lead">${escapeHtml(lead)}</p>
        <h1>${escapeHtml(name)}</h1>
        <p class="dest"><a href="${targetUrlAttribute}" rel="noopener noreferrer">${displayUrl}</a></p>
        <div class="track" aria-hidden="true"><span></span></div>
        <div class="foot">
          <p class="timer" id="timer">Opens in <span id="countdown">${seconds}</span> <span id="unit">${seconds === 1 ? 'second' : 'seconds'}</span></p>
          <button class="btn quiet" id="stay" type="button" hidden>Stay here</button>
          <a class="btn" id="open" href="${targetUrlAttribute}" rel="noopener noreferrer">Open it now</a>
        </div>
        <script>
      (function () {
        var remaining = ${seconds};
        var root = document.documentElement;
        var el = document.getElementById("countdown");
        var unit = document.getElementById("unit");
        var stay = document.getElementById("stay");
        var url = ${targetUrlJson};
        var timer = 0;
        var tick = function () {
          remaining -= 1;
          var shown = remaining < 0 ? 0 : remaining;
          if (el) el.textContent = String(shown);
          if (unit) unit.textContent = shown === 1 ? "second" : "seconds";
          if (remaining <= 0) {
            window.location.href = url;
            return;
          }
          timer = setTimeout(tick, 1000);
        };
        root.classList.add("is-running");
        timer = setTimeout(tick, 1000);
        // Nobody is carried off a page they are still reading (WCAG 2.2.1).
        stay.hidden = false;
        stay.addEventListener("click", function () {
          clearTimeout(timer);
          root.classList.add("is-stopped");
          stay.hidden = true;
          document.getElementById("open").focus();
          document.getElementById("timer").textContent = "It waits until you open it.";
        });
      })();
        </script>`
            : // No link and no countdown: what was stored is not something a browser may open.
              `        <h1>${escapeHtml(name)}</h1>
        <p class="message">${escapeHtml(lead)}</p>`,
    });

    return new Response(html, { status: 200, headers: { ...SHORTLINK_PAGE_HEADERS } });
}
