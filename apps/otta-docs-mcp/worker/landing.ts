// ============================================================
// The page a person sees at `/`: what this server is and how to connect to it
// ============================================================
// Doubles as the connector's public documentation. Everything on it is static except the
// endpoint, which is the origin the page was asked on, and the corpus counts.
// ============================================================

import { DOC_KINDS, KIND_LABEL, type Corpus } from './corpus';

const escape = (value: string) =>
    value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// The look of Ottabase's setup and operator pages: the mark on its own ground, the words beside it.
const MARK =
    'M15.5 66A16 16 0 1 1 47.5 66A16 16 0 1 1 15.5 66A48 48 0 0 1 63.5 18A21 16 0 0 1 63.5 50A21 16 0 0 1 63.5 82';

const STYLES = `
:root { color-scheme: light dark;
  --bg: hsl(150 14% 95.6%); --card: #ffffff; --fg: hsl(158 30% 7%); --muted: hsl(154 8% 36%); --line: hsl(150 13% 87%); --input: hsl(152 10% 73%); --ring: hsl(156 72% 35%);
  --stage: hsl(158 62% 9.5%); --stage-text: hsl(152 16% 74%); --stage-line: hsl(153 56% 62%); --term: hsl(158 30% 7.5%); --term-text: hsl(150 20% 92%); --term-dim: hsl(152 8% 64%);
  --sans: "Inter", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace; }
@media (prefers-color-scheme: dark) { :root { --bg: hsl(156 22% 5.2%); --card: hsl(154 18% 8.4%); --fg: hsl(150 20% 93%); --muted: hsl(152 7% 62%); --line: hsl(154 12% 16%); --input: hsl(152 10% 27%); --ring: hsl(154 62% 57%); } }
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
  body { display: grid; grid-template-columns: minmax(22rem, 5fr) 7fr; }
  .stage { position: sticky; top: 0; height: 100vh; height: 100dvh; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; padding: 2rem 2.5rem 2.25rem; }
  .stage svg { grid-row: auto; width: min(100%, 23rem, 48vh); justify-self: center; }
  .brand { align-self: start; font-size: 1.375rem; }
  .stage p { font-size: 1rem; } .stage strong { font-size: 1.25rem; letter-spacing: -0.02em; }
  main { padding: 5.5rem 3.5rem 4rem; }
}
@media (forced-colors: active) { .stage { border: 1px solid CanvasText; } .stage svg { stroke: CanvasText; } }
main > * { max-width: 40rem; }
section > * + * { margin-top: 0.875rem; }
section p, li { color: var(--muted); }
section strong { color: var(--fg); font-weight: 600; }
.terminal { position: relative; }
pre { margin: 0; padding: 1rem 1.25rem; background: var(--term); color: var(--term-text); border-radius: 10px; font: 0.875rem/1.6 var(--mono); overflow-x: auto; }
.endpoint { margin-top: 2rem; }
.endpoint pre { padding: 1.25rem 6.5rem 1.25rem 1.375rem; font-size: 1.0625rem; }
.copy { position: absolute; right: 0.625rem; top: 50%; min-height: 2.5rem; padding: 0 0.875rem; transform: translateY(-50%); border: 0; border-radius: 8px; background: hsl(158 22% 17%); color: #ffffff; font: 600 0.875rem/1 var(--sans); cursor: pointer; }
.copy:hover { background: hsl(158 22% 23%); }
.steps { list-style: none; margin: 1.25rem 0 0; padding: 0; }
.steps > li { padding: 1rem 0; border-top: 1px solid var(--line); }
.steps > li:first-child { border-top: 0; padding-top: 0; }
.steps pre { margin-top: 0.75rem; }
dl { margin: 1.25rem 0 0; }
dl > div { display: grid; gap: 0.125rem 1.5rem; padding: 0.875rem 0; border-top: 1px solid var(--line); }
dl > div:first-child { border-top: 0; padding-top: 0; }
dt { font-weight: 500; } dd { margin: 0; color: var(--muted); }
@media (min-width: 34rem) { dl > div { grid-template-columns: 8rem minmax(0, 1fr); align-items: baseline; } }
.kinds { list-style: none; display: flex; flex-wrap: wrap; gap: 1rem 2.5rem; margin: 1rem 0 0; padding: 0; }
.kinds b { display: block; font-size: 1.75rem; font-weight: 700; letter-spacing: -0.035em; line-height: 1.2; color: var(--fg); font-variant-numeric: tabular-nums; }
@media (forced-colors: active) { pre, .copy { border: 1px solid CanvasText; } }
`;

export function landingPage(origin: string, corpus: Corpus): string {
    const endpoint = escape(`${origin}/mcp`);
    const counts = DOC_KINDS.map((kind) => {
        const n = corpus.docs.filter((doc) => doc.kind === kind).length;
        return `<li><b>${n}</b>${escape(KIND_LABEL[kind].toLowerCase())}</li>`;
    }).join('');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ottabase Docs MCP server</title>
<meta name="description" content="The Ottabase documentation as a read-only MCP server: search, read and list the framework's docs from Claude and other MCP clients.">
<style>${STYLES}</style>
</head>
<body>
<div class="stage">
    <span class="brand">Ottabase</span>
    <svg viewBox="4 6 92 88" aria-hidden="true" focusable="false"><path d="${MARK}"/></svg>
    <p><strong>${corpus.docs.length} pages, read only</strong>No account, no key, no sign-in.</p>
</div>
<main>
<h1>The docs, inside your assistant</h1>
<p class="lede">Connect this server and your assistant can look things up in the <a href="https://ottabase.com">Ottabase</a> documentation while it helps you build, instead of guessing. Ottabase is the open source framework for apps on Cloudflare Workers.</p>
<div class="terminal endpoint">
    <pre id="endpoint">${endpoint}</pre>
    <button class="copy" id="copy" type="button" hidden>Copy</button>
</div>

<section aria-labelledby="connect">
<h2 id="connect">Connect it</h2>
<ol class="steps">
<li><strong>Claude</strong> on the web, desktop or phone: open Customize, then Connectors, add a custom connector and paste the address above.</li>
<li><strong>Claude Code</strong>: run this once.
<pre>claude mcp add --transport http ottabase-docs ${endpoint}</pre></li>
<li><strong>Any other MCP client</strong>: add a remote server with the address above. The transport is streamable HTTP.</li>
</ol>
</section>

<section aria-labelledby="ask">
<h2 id="ask">Then ask</h2>
<p>&ldquo;How do I add row level security to a model in Ottabase?&rdquo;</p>
<p>&ldquo;Which Ottabase package handles file uploads, and how do I wire it in?&rdquo;</p>
</section>

<section aria-labelledby="tools">
<h2 id="tools">What it can do</h2>
<dl>
<div><dt><code>search_docs</code></dt><dd>Finds the sections that match your words, each with its page, an excerpt and a link to the source.</dd></div>
<div><dt><code>get_doc</code></dt><dd>Reads one page as Markdown. A long page comes back as an outline first; ask for a section by its heading.</dd></div>
<div><dt><code>list_docs</code></dt><dd>Lists every page by group.</dd></div>
</dl>
<p>All three only read. Nothing can be written, changed or deleted here.</p>
</section>

<section aria-labelledby="serves">
<h2 id="serves">What it knows</h2>
<ul class="kinds">${counts}</ul>
<p>The same Markdown as in the <a href="https://github.com/ottabase/ottabase">public repository</a>${corpus.revision ? ` at commit <code>${escape(corpus.revision)}</code>` : ''}, built ${escape(corpus.generatedAt.slice(0, 10))}.</p>
</section>

<section aria-labelledby="privacy">
<h2 id="privacy">What it sees</h2>
<p>Only what your assistant sends: a search query or the name of a page. It answers and does not store them. It never sees your conversation, keeps no accounts and sets no cookies. Cloudflare, which hosts it, keeps standard request logs (time, path, status), not what was in the request. The <a href="https://ottabase.com/privacy">privacy policy</a> has the rest.</p>
</section>

<section aria-labelledby="help">
<h2 id="help">Something wrong or missing?</h2>
<p><a href="https://github.com/ottabase/ottabase/issues">Open an issue</a>. The source of this server is in the same repository, under <code>apps/otta-docs-mcp</code>.</p>
</section>
</main>
<script>
(function () {
  var button = document.getElementById('copy');
  if (!navigator.clipboard) return;
  button.hidden = false;
  button.addEventListener('click', function () {
    navigator.clipboard.writeText(document.getElementById('endpoint').textContent).then(function () {
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = 'Copy'; }, 1600);
    });
  });
})();
</script>
</body>
</html>
`;
}
