// Server-rendered HTML with no framework: a template string and an escaper. Reach for a
// renderer the day a page needs state; most operator pages never do.

export function escapeHtml(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// The operator page belongs to the family of Ottabase's setup pages (apps/otta-web/worker/bootstrap):
// the mark on its own dark ground, the work beside it, light and dark from the OS and no outbound
// request. The mark is one unbroken stroke, and it is drawn whole because this worker is answering.
const MARK =
    'M15.5 66A16 16 0 1 1 47.5 66A16 16 0 1 1 15.5 66A48 48 0 0 1 63.5 18A21 16 0 0 1 63.5 50A21 16 0 0 1 63.5 82';

const STYLES = `
:root { color-scheme: light dark;
  --bg: hsl(150 14% 95.6%); --card: #ffffff; --fg: hsl(158 30% 7%); --muted: hsl(154 8% 36%); --line: hsl(150 13% 87%); --input: hsl(152 10% 73%); --ring: hsl(156 72% 35%);
  --stage: hsl(158 62% 9.5%); --stage-text: hsl(152 16% 74%); --stage-line: hsl(153 56% 62%); --term: hsl(158 30% 7.5%); --term-text: hsl(150 20% 92%); --term-dim: hsl(152 8% 64%);
  --green: hsl(157 78% 22%); --amber: hsl(39.1 100% 27.1%); --red: hsl(3.2 71.3% 41%);
  --sans: "Inter", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace; }
@media (prefers-color-scheme: dark) { :root { --bg: hsl(156 22% 5.2%); --card: hsl(154 18% 8.4%); --fg: hsl(150 20% 93%); --muted: hsl(152 7% 62%); --line: hsl(154 12% 16%); --input: hsl(152 10% 27%); --ring: hsl(154 62% 57%);
  --green: hsl(153 56% 68%); --amber: hsl(41.4 83.1% 65.1%); --red: hsl(5.5 83.2% 76.7%); } }
* { box-sizing: border-box; }
body { margin: 0; font: 0.9375rem/1.6 var(--sans); color: var(--fg); background: var(--bg); -webkit-font-smoothing: antialiased; }
h1, h2, p { margin: 0; }
h1 { font-size: clamp(2rem, 1.5rem + 1.6vw, 2.75rem); font-weight: 700; letter-spacing: -0.04em; line-height: 1.04; text-wrap: balance; overflow-wrap: anywhere; }
h2 { font-size: 1.25rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.2; }
p { text-wrap: pretty; }
code { font-family: var(--mono); font-size: 0.925em; overflow-wrap: anywhere; }
a { color: inherit; font-weight: 500; text-decoration-color: var(--input); text-underline-offset: 0.25em; }
a:hover { text-decoration-color: currentColor; }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: 4px; }
.lede { margin-top: 0.875rem; max-width: 36rem; font-size: 1.0625rem; color: var(--muted); }
.muted { color: var(--muted); }
.stage { display: grid; grid-template-columns: 4.5rem minmax(0, 1fr); align-items: center; gap: 0.125rem 1.25rem; padding: 1.25rem; background: var(--stage); color: var(--stage-text); }
.stage svg { display: block; width: 100%; grid-row: 1 / span 2; fill: none; stroke: var(--stage-line); stroke-width: 11; stroke-linecap: round; stroke-linejoin: round; }
.brand { align-self: end; font-size: 1.25rem; font-weight: 700; letter-spacing: -0.035em; color: #ffffff; }
.stage p { align-self: start; font-size: 0.875rem; }
.stage strong { display: block; font-weight: 600; color: #ffffff; }
main { min-width: 0; padding: 2rem 1.25rem 3rem; }
section { margin-top: 2.25rem; padding-top: 1.75rem; border-top: 1px solid var(--line); }
@media (min-width: 62rem) {
  body { display: grid; grid-template-columns: minmax(18rem, 3fr) minmax(0, 9fr); }
  .stage { position: sticky; top: 0; height: 100vh; height: 100dvh; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; padding: 2rem 2.5rem 2.25rem; }
  .stage svg { grid-row: auto; width: min(100%, 15rem, 48vh); justify-self: center; }
  .brand { align-self: start; font-size: 1.375rem; }
  .stage p { font-size: 1rem; } .stage strong { font-size: 1.25rem; letter-spacing: -0.02em; }
  main { padding: 5.5rem 3.5rem 4rem; }
}
@media (forced-colors: active) { .stage { border: 1px solid CanvasText; } .stage svg { stroke: CanvasText; } }
.list { margin-top: 1.25rem; width: 100%; border-collapse: collapse; font-size: 0.875rem; }
.list th { padding: 0 1rem 0.625rem 0; text-align: left; font-size: 0.8125rem; font-weight: 500; color: var(--muted); white-space: nowrap; }
.list td { padding: 0.875rem 1rem 0.875rem 0; border-top: 1px solid var(--line); vertical-align: top; }
.list td:last-child, .list th:last-child { padding-right: 0; }
.list b { font-size: 0.9375rem; font-weight: 600; }
.list td code { font-size: 0.8125rem; white-space: nowrap; }
.list td[data-label] code { display: block; }
.none { color: var(--muted); }
.state { font-weight: 600; }
.state-active { color: var(--green); } .state-grace { color: var(--amber); } .state-expired, .state-invalid { color: var(--red); } .state-unlicensed, .state-disabled { color: var(--muted); }
@media (max-width: 47.999rem) {
  .list thead { display: none; }
  .list tr { display: grid; gap: 0.5rem; padding: 1rem 0; border-top: 1px solid var(--line); }
  .list td { padding: 0; border: 0; }
  .list td[data-label]::before { content: attr(data-label); display: block; font-size: 0.8125rem; color: var(--muted); }
  .list td.none { display: none; }
}
`;

export function page(options: { title: string; body: string; note?: string }): string {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(options.title)}</title>
<style>${STYLES}</style>
</head>
<body>
<div class="stage">
    <span class="brand">Ottabase</span>
    <svg viewBox="4 6 92 88" aria-hidden="true" focusable="false"><path d="${MARK}"/></svg>
    <p><strong>Running</strong>${escapeHtml(options.note ?? '')}</p>
</div>
<main>${options.body}</main>
</body>
</html>
`;
}

export function html(body: string, status = 200): Response {
    return new Response(body, {
        status,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
}
