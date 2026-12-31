// ============================================================
// Ottabase Bootstrap - HTML Pages
// ============================================================
//
// Self-contained HTML pages served directly from the worker. At this point the
// platform has no database, no brand engine and no asset pipeline, so every
// style and script is inline and the page makes no outbound request.
//
// DESIGN: the palette, radius, shadow and motion tokens below are Design System v1
// (packages/brand-engine/src/themes/verdant.json, the framework default) and the component
// recipes mirror @ottabase/ui. First-run setup should look like the product it is installing.
// Light and dark come from prefers-color-scheme: there is no theme store to read yet.
//
// THE LINE: Ottabase's mark is one unbroken stroke ("otta" is Malayalam for one). Setup draws it.
// The four steps sit on the stroke, and it is drawn exactly as far as the last step the API
// confirmed, never on a timer and never ahead of the work. Every other page here shows the same
// stroke in the state the platform is in: whole, reaching, or not begun.
//
// IMPORTANT — the inline <script> lives inside a TS template literal, so it must
// never contain a backtick or a ${...} sequence; use string concatenation there.
// `__tests__/pages.test.ts` asserts no '${' survives into the rendered HTML.
// ============================================================

import type { PlatformStateResult } from './types';

const BRAND = 'Ottabase';

// ============================================================
// Design system
// ============================================================

/**
 * Dark-scheme token overrides. Declared once and interpolated into BOTH the
 * prefers-color-scheme block and the explicit `[data-theme='dark']` selector,
 * so the theme toggle can never drift from the system default.
 */
const DARK_TOKENS = `
      /* Design System v1 dark, verbatim: card sits above the page (10% vs 7%),
         so cards read as raised without a lift. */
      --background: 156 22% 5.2%;
      --foreground: 150 20% 93%;
      --card: 154 18% 8.4%;
      --muted: 154 14% 12.2%;
      --muted-foreground: 152 7% 62%;
      --border: 154 12% 16%;
      --input: 152 10% 27%;
      --ring: 154 62% 57%;
      /* 500 is the fill on dark; 400 (hover) brightens, 600 (active) deepens. */
      --primary: 155 54% 47%;
      --primary-foreground: 157 70% 6%;
      --primary-hover: 154 62% 57%;
      --primary-active: 156 62% 40%;
      --danger: 5.5 83.2% 76.7%;
      --success: 153 56% 68%;
      --warning: 41.4 83.1% 65.1%;
      --shadow-xs: inset 0 1px 0 rgb(255 255 255 / 0.05), 0 1px 2px rgb(0 0 0 / 0.4);
      --shadow-sm: inset 0 1px 0 rgb(255 255 255 / 0.05), 0 6px 14px -4px rgb(0 0 0 / 0.5);
      --shadow-md: inset 0 1px 0 rgb(255 255 255 / 0.06), 0 16px 32px -10px rgb(0 0 0 / 0.7);
`;

const STYLES = `
  *, *::before, *::after { box-sizing: border-box; }
  * { margin: 0; padding: 0; }

  :root {
    color-scheme: light dark;

    /* Design System v1 light (the verdant preset, the framework default): see
       brand-engine/src/defaults.ts and the themePresetId: 'verdant' that
       ensureAppBrandDefaults seeds in step two. */
    --background: 150 14% 95.6%;
    --foreground: 158 30% 7%;
    --card: 0 0% 100%;
    --muted: 150 13% 93.2%;
    --muted-foreground: 154 8% 36%;
    --border: 150 13% 87%;
    --input: 152 10% 73%;
    --ring: 156 72% 35%;
    /* 600 is the action fill, 700 hover, 800 pressed: explicit stops rather
       than bg-primary/90, which composites toward the card and drops the
       label under 4.5:1. */
    --primary: 157 82% 26%;
    --primary-foreground: 0 0% 100%;
    --primary-hover: 158 84% 21%;
    --primary-active: 159 86% 17%;

    /* The tones' text colours (AA on a surface), not their fills. */
    --danger: 3.2 71.3% 41%;
    --success: 157 78% 22%;
    --warning: 39.1 100% 27.1%;

    --radius: 12px;
    --radius-md: 10px;
    --radius-sm: 8px;

    --shadow-xs: 0 1px 2px rgb(12 22 18 / 0.07);
    --shadow-sm: 0 1px 2px rgb(12 22 18 / 0.05), 0 6px 14px -4px rgb(12 22 18 / 0.08);
    --shadow-md: 0 2px 6px -1px rgb(12 22 18 / 0.08), 0 16px 32px -10px rgb(12 22 18 / 0.18);

    --fast: 120ms;
    --normal: 200ms;
    --ease: cubic-bezier(0.16, 1, 0.3, 1);

    /* The stage (the line's own ground) and the terminal: the same in both schemes. */
    --stage: 158 62% 9.5%;
    --stage-text: 152 16% 74%;
    --stage-line: 153 56% 62%;
    --stage-ghost: 157 38% 17.5%;
    --stage-alarm: 5.5 83.2% 76.7%;
    --term: 158 30% 7.5%;
    --term-text: 150 20% 92%;
    --term-dim: 152 8% 64%;
    --term-ok: 153 56% 68%;
    --term-err: 5.5 83.2% 76.7%;

    --text-xs: 0.75rem;
    --text-sm: 0.875rem;
    --text-base: 1rem;
    --text-lg: 1.0625rem;
    --text-2xl: 1.75rem;

    /* Inter for everything read, JetBrains Mono for everything copied. Bootstrap
       pages may not make outbound requests, so the families are listed FIRST and
       used only when installed locally; everyone else gets the system stack. */
    --font-sans: 'Inter', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Ubuntu, Cantarell, 'Noto Sans', Arial, sans-serif;
    --font-heading: var(--font-sans);
    --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', 'Cascadia Mono', Menlo, Consolas, 'Liberation Mono', monospace;
  }

  /* The system preference decides, unless the reader picked light explicitly. */
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) {${DARK_TOKENS}    }
  }

  /* An explicit choice always wins, in either direction. */
  :root[data-theme='dark'] {${DARK_TOKENS}    }
  :root[data-theme='dark'] { color-scheme: dark; }
  :root[data-theme='light'] { color-scheme: light; }

  body {
    min-height: 100vh; min-height: 100dvh;
    background: hsl(var(--background));
    color: hsl(var(--foreground));
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }

  /* Focus: the app's single global focus-visible rule (@ottabase/ui styles/ui.css) */
  :where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid hsl(var(--ring));
    outline-offset: 2px;
  }
  :where([tabindex='-1']):focus { outline: none; }

  .sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }

  a { color: inherit; font-weight: 500; text-decoration: underline; text-decoration-color: hsl(var(--input)); text-underline-offset: 0.25em; }
  a:hover { text-decoration-color: currentColor; }
  code { font-family: var(--font-mono); font-size: 0.925em; overflow-wrap: anywhere; }
  strong { font-weight: 600; }
  h1, h2, h3 { text-wrap: balance; }
  p { text-wrap: pretty; }

  /* ── The frame: the line on its own ground, the work beside it ── */
  .frame { min-height: 100vh; min-height: 100dvh; display: grid; grid-template-rows: auto 1fr; }
  .work { display: flex; flex-direction: column; min-width: 0; padding: 0 1.25rem 2.5rem; }
  .column { width: 100%; max-width: 38rem; margin: 0 auto; }
  .column > main { display: block; }
  .masthead { display: flex; align-items: center; justify-content: flex-end; gap: 0.5rem; min-height: 4rem; }
  .chip { display: inline-flex; align-items: center; gap: 0.5rem; margin-right: auto; color: hsl(var(--muted-foreground)); font-size: 0.8125rem; font-weight: 500; white-space: nowrap; }
  .chip .dot { width: 0.5rem; height: 0.5rem; border-radius: 9999px; background: hsl(var(--input)); flex: none; }
  .chip-ready { color: hsl(var(--success)); } .chip-danger { color: hsl(var(--danger)); } .chip-warn { color: hsl(var(--warning)); }
  .chip-ready .dot, .chip-danger .dot, .chip-warn .dot { background: currentColor; }
  @media (min-width: 62rem) {
    .frame { grid-template-rows: none; grid-template-columns: minmax(22rem, 5fr) 7fr; }
    .work { padding: 0 3.5rem 3rem; }
    .column { margin: 0; }
    .masthead { min-height: 5.5rem; max-width: 38rem; width: 100%; }
  }

  /* ── The stage ─────────────────────────────────────────
     The mark is one unbroken stroke, and setup is that stroke: each step sits on it, and it is
     drawn as far as the last thing that really finished. The same deep green in both schemes. */
  .stage {
    position: relative; display: grid; align-items: center; overflow: hidden;
    grid-template-columns: 6.5rem minmax(0, 1fr); gap: 0 1.25rem; padding: 1.25rem;
    background: hsl(var(--stage)); color: hsl(var(--stage-text));
  }
  .stage :focus-visible { outline-color: hsl(var(--stage-line)); }
  .brand { font-family: var(--font-heading); font-size: 1.25rem; font-weight: 700; letter-spacing: -0.035em; color: #ffffff; }
  .figure { position: relative; width: 6.5rem; aspect-ratio: 1; grid-row: 1 / span 2; }
  .figure svg { display: block; width: 100%; height: 100%; overflow: visible; }
  .figure path { fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-width: 11; }
  .line-ghost { stroke: hsl(var(--stage-ghost)); }
  .line-drawn { stroke: hsl(var(--stage-line)); stroke-dasharray: 1.02 1.02; stroke-dashoffset: calc(1.02 * (1 - var(--drawn, 0))); transition: stroke-dashoffset 1100ms var(--ease), opacity var(--normal); }
  .figure[data-empty='true'] .line-drawn { opacity: 0; }
  .line-next { stroke: hsl(var(--stage-line)); opacity: 0; }
  .figure[data-busy='true'] .line-next { animation: ob-reach 1.5s ease-in-out infinite; }
  @keyframes ob-reach { 0%, 100% { opacity: 0.08; } 50% { opacity: 0.42; } }
  .stage-note { color: hsl(var(--stage-text)); font-size: 0.9375rem; line-height: 1.5; align-self: start; }
  .stage-note strong { display: block; color: #ffffff; font-size: 1.0625rem; letter-spacing: -0.01em; }
  .stage-count { display: block; margin-bottom: 0.25rem; font-size: 0.8125rem; font-variant-numeric: tabular-nums; }
  .stage > .brand { align-self: end; }

  .rail-list { list-style: none; }
  .rail-step {
    position: absolute; left: calc(var(--x) * 1%); top: calc(var(--y) * 1%); width: 1.5rem; height: 1.5rem; margin: -0.75rem 0 0 -0.75rem;
    padding: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; border-radius: 9999px;
  }
  .rail-step:disabled { cursor: default; }
  .rail-marker {
    display: grid; place-items: center; width: 100%; height: 100%; border-radius: 9999px;
    background: hsl(var(--stage)); color: hsl(var(--stage-line)); box-shadow: inset 0 0 0 1.5px hsl(var(--stage-line) / 0.55);
    font-size: 0.6875rem; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums;
    transition: background-color var(--normal) var(--ease), color var(--normal) var(--ease), box-shadow var(--normal) var(--ease), transform var(--normal) var(--ease);
  }
  .rail-step.is-current .rail-marker { background: #ffffff; color: hsl(var(--stage)); box-shadow: 0 0 0 4px hsl(0 0% 100% / 0.22); }
  .rail-step.is-done .rail-marker { background: hsl(var(--stage)); color: hsl(var(--stage-line)); box-shadow: none; }
  .rail-step.is-done.is-current .rail-marker { background: #ffffff; color: hsl(var(--stage)); box-shadow: 0 0 0 4px hsl(0 0% 100% / 0.22); }
  .rail-step.is-error .rail-marker, .rail-step.is-error.is-current .rail-marker { background: hsl(var(--stage-alarm)); color: hsl(var(--stage)); box-shadow: 0 0 0 4px hsl(var(--stage-alarm) / 0.25); }
  .rail-step:not(:disabled):hover .rail-marker { transform: scale(1.12); }
  .rail-text {
    position: absolute; white-space: nowrap; font-size: 0.9375rem; font-weight: 500; line-height: 1.2;
    color: hsl(var(--stage-text)); transition: color var(--fast) var(--ease);
  }
  .rail-step.is-current .rail-text, .rail-step:not(:disabled):hover .rail-text { color: #ffffff; }
  @media (max-width: 61.999rem) {
    .rail-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .rail-step::after { content: ''; position: absolute; inset: -0.375rem; }
    /* Too small a drawing for discs on the line: what is done is ticked on the stroke itself. */
    .rail-step.is-done:not(.is-current):not(.is-error) .rail-marker { background: none; color: hsl(var(--stage)); }
    .brand { margin-bottom: 0.375rem; }
  }
  @media (min-width: 62rem) {
    .stage { position: sticky; top: 0; height: 100vh; height: 100dvh; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; padding: 2rem 2.5rem 2.25rem; }
    .stage > .brand { align-self: start; font-size: 1.375rem; }
    .figure { grid-row: auto; justify-self: center; align-self: center; width: min(100%, 23rem, 48vh); }
    .stage-note { max-width: 22rem; font-size: 1rem; }
    .stage-note strong { font-size: 1.25rem; letter-spacing: -0.02em; }
    .rail-step { width: 2.125rem; height: 2.125rem; margin: -1.0625rem 0 0 -1.0625rem; }
    .rail-marker { font-size: 0.8125rem; }
    .rail-step[data-label='below'] .rail-text { top: calc(100% + 0.75rem); left: 50%; transform: translateX(-50%); }
    .rail-step[data-label='left'] .rail-text { right: calc(100% + 1.25rem); top: 50%; transform: translateY(-50%); }
    .rail-step[data-label='right'] .rail-text { left: calc(100% + 0.625rem); top: 50%; transform: translateY(-50%); }
  }

  /* ── Theme toggle ─────────────────────────────────────── */
  .theme-toggle {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 2.25rem; height: 2.25rem; padding: 0;
    border: 0; border-radius: var(--radius-md);
    background: transparent; color: hsl(var(--muted-foreground)); cursor: pointer;
    transition: background-color var(--fast) var(--ease), color var(--fast) var(--ease);
  }
  .theme-toggle:hover { background: hsl(var(--border) / 0.7); color: hsl(var(--foreground)); }
  .theme-toggle svg { display: block; width: 1.125rem; height: 1.125rem; }
  /* The icon shows the destination, not the current state. Swapping it in CSS
     means it is already correct on first paint, before the script runs. */
  .theme-toggle .icon-sun { display: none; }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) .theme-toggle .icon-sun { display: block; }
    :root:not([data-theme='light']) .theme-toggle .icon-moon { display: none; }
  }
  :root[data-theme='dark'] .theme-toggle .icon-sun { display: block; }
  :root[data-theme='dark'] .theme-toggle .icon-moon { display: none; }

  /* ── Words ────────────────────────────────────────────── */
  .page-head { margin: 0.5rem 0 2.25rem; }
  h1 { font-family: var(--font-heading); font-size: clamp(2rem, 1.5rem + 1.6vw, 2.75rem); font-weight: 700; letter-spacing: -0.04em; line-height: 1.04; }
  .lede { margin-top: 0.875rem; color: hsl(var(--muted-foreground)); font-size: 1.0625rem; max-width: 34rem; }
  h2 { font-family: var(--font-heading); font-size: 1.5rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
  h3 { font-family: var(--font-heading); font-size: 0.9375rem; font-weight: 600; letter-spacing: -0.01em; }
  .display { font-size: clamp(2rem, 1.5rem + 1.6vw, 2.75rem); letter-spacing: -0.04em; line-height: 1.04; }
  .prose { color: hsl(var(--muted-foreground)); font-size: 0.9375rem; line-height: 1.6; }
  .hint { font-size: 0.8125rem; color: hsl(var(--muted-foreground)); line-height: 1.5; }

  /* ── A step, or a page's one block, under a hairline ──── */
  .block { display: grid; gap: 1.375rem; padding-top: 1.75rem; border-top: 1px solid hsl(var(--border)); }
  .block > * { min-width: 0; }
  .block + .block { margin-top: 2rem; }
  .block-head { display: grid; gap: 0.5rem; }
  .step { animation: ob-in 360ms var(--ease) both; }
  @keyframes ob-in { from { opacity: 0; transform: translateY(6px); } }

  /* ── Setup token: it gates every step, so it sits above them ── */
  .token-card { display: grid; gap: 0.5rem; margin-bottom: 2rem; }
  .tokenbar { display: grid; gap: 0.5rem; }
  .token-card.is-open .tokenbar { display: none; }

  /* ── Buttons (the recipes of @ottabase/ui) ────────────── */
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.625rem;
    min-height: 2.75rem; padding: 0.5rem 1.125rem; flex: none;
    border: 1px solid transparent; border-radius: var(--radius-md);
    font-family: var(--font-sans); font-size: 0.9375rem; font-weight: 500; line-height: 1.2;
    text-decoration: none; cursor: pointer;
    transition: background-color var(--fast) var(--ease), border-color var(--fast) var(--ease), color var(--fast) var(--ease), transform var(--fast) var(--ease);
  }
  .btn:active { transform: translateY(1px); }
  .btn:disabled { opacity: 0.5; pointer-events: none; }
  .btn[aria-busy='true'] { opacity: 1; pointer-events: none; }
  .btn-primary { background: hsl(var(--primary)); color: hsl(var(--primary-foreground)); font-weight: 600; }
  .btn-primary:hover { background: hsl(var(--primary-hover)); }
  .btn-primary:active { background: hsl(var(--primary-active)); }
  .btn-outline { border-color: hsl(var(--input)); background: hsl(var(--card)); color: hsl(var(--foreground)); }
  .btn-outline:hover { border-color: hsl(var(--muted-foreground)); }
  .btn-ghost { background: transparent; color: hsl(var(--muted-foreground)); }
  .btn-ghost:hover { background: hsl(var(--border) / 0.7); color: hsl(var(--foreground)); }
  .btn-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.625rem; }
  .btn-row .push { margin-left: auto; }

  /* The one spinner: the line drawing itself round. */
  .spinner { width: 1.125rem; height: 1.125rem; flex: none; animation: ob-turn 1.6s linear infinite; }
  .spinner circle { fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 1 1; animation: ob-round 1.6s ease-in-out infinite; }
  @keyframes ob-turn { to { transform: rotate(360deg); } }
  @keyframes ob-round { 0% { stroke-dashoffset: 0.92; } 50% { stroke-dashoffset: 0.25; } 100% { stroke-dashoffset: 0.92; } }

  /* ── Fields ───────────────────────────────────────────── */
  .form { display: grid; gap: 1.25rem; }
  .field { display: grid; gap: 0.4375rem; }
  .field-label { font-size: var(--text-sm); font-weight: 500; }
  .field-input {
    display: block; width: 100%; height: 2.75rem; padding: 0 0.875rem;
    border: 1px solid hsl(var(--input)); border-radius: var(--radius-md);
    background: hsl(var(--card)); color: hsl(var(--foreground));
    font-family: var(--font-sans); font-size: 1rem;
    transition: border-color var(--fast) var(--ease);
  }
  .field-input::placeholder { color: hsl(var(--muted-foreground)); opacity: 1; }
  .field-input:hover:not(:disabled) { border-color: hsl(var(--muted-foreground)); }
  .field-input:disabled { opacity: 0.6; cursor: not-allowed; }
  .field-input[aria-invalid='true'] { border-color: hsl(var(--danger)); }
  .field-with-action { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; }
  .field-with-action .btn { width: 4.75rem; }
  .field-error { font-size: 0.8125rem; color: hsl(var(--danger)); font-weight: 500; }
  .field-error:empty { display: none; }

  .reqs { list-style: none; display: flex; flex-wrap: wrap; gap: 0.25rem 1.125rem; }
  .req { display: inline-flex; gap: 0.4375rem; align-items: center; font-size: 0.8125rem; color: hsl(var(--muted-foreground)); }
  .req-mark { width: 0.875rem; text-align: center; line-height: 1; }
  .req[data-met='true'] { color: hsl(var(--success)); }

  /* ── Alerts ───────────────────────────────────────────── */
  .alert {
    display: grid; grid-template-columns: 1.125rem minmax(0, 1fr); gap: 0.25rem 0.75rem;
    padding: 0.9375rem 1.125rem; border-radius: var(--radius-md); font-size: 0.9375rem;
  }
  .alert:empty { display: none; }
  .alert-mark { line-height: 1.5; font-weight: 700; text-align: center; }
  .alert-title { font-weight: 600; }
  .alert-body { grid-column: 2; font-size: var(--text-sm); color: hsl(var(--foreground)); overflow-wrap: anywhere; }
  .alert-body > * + * { margin-top: 0.625rem; }
  .alert-danger { color: hsl(var(--danger)); background: hsl(var(--danger) / 0.1); }
  .alert-warn { color: hsl(var(--warning)); background: hsl(var(--warning) / 0.12); }
  .alert-success { color: hsl(var(--success)); background: hsl(var(--success) / 0.1); }

  .icon { width: 1.125rem; height: 1.125rem; display: block; flex: none; }

  /* ── Bindings ─────────────────────────────────────────── */
  .bindings { display: grid; }
  .binding {
    display: grid; grid-template-columns: 1.125rem minmax(0, 1fr) auto;
    align-items: start; gap: 0.125rem 0.875rem; min-width: 0; padding: 0.8125rem 0;
  }
  .binding + .binding { border-top: 1px solid hsl(var(--border)); }
  .binding-icon { display: grid; place-items: center; height: 1.375rem; color: hsl(var(--muted-foreground)); }
  .binding-text { display: grid; gap: 0.0625rem; min-width: 0; }
  .binding-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.125rem 0.5rem; }
  .binding-name { font-size: 0.9375rem; font-weight: 600; }
  .binding code { font-size: var(--text-xs); color: hsl(var(--muted-foreground)); }
  .binding-product { font-size: var(--text-xs); color: hsl(var(--muted-foreground)); }
  .binding-desc { font-size: 0.8125rem; color: hsl(var(--muted-foreground)); }
  .binding .dot { width: 0.4375rem; height: 0.4375rem; border-radius: 9999px; background: currentColor; flex: none; }
  .binding-status { display: inline-flex; align-items: center; gap: 0.4375rem; height: 1.375rem; color: hsl(var(--tone)); font-size: 0.8125rem; font-weight: 500; white-space: nowrap; }
  .binding-ok { --tone: var(--success); }
  .binding-optional { --tone: var(--muted-foreground); }
  .binding-missing { --tone: var(--danger); }
  .binding-missing .binding-icon { color: hsl(var(--danger)); }

  /* ── Role list: identifier plus what it means in practice ── */
  .rolelist { list-style: none; border-top: 1px solid hsl(var(--border)); }
  .rolelist li { display: grid; gap: 0.0625rem 1rem; padding: 0.625rem 0; border-bottom: 1px solid hsl(var(--border)); }
  @media (min-width: 34rem) { .rolelist li { grid-template-columns: 9.5rem minmax(0, 1fr); align-items: baseline; } }
  .rolelist code { font-size: 0.8125rem; }
  .rolelist span { font-size: var(--text-sm); color: hsl(var(--muted-foreground)); }

  /* ── Definition rows ──────────────────────────────────── */
  .deflist { display: grid; }
  .defrow { display: grid; gap: 0.25rem; padding: 0.75rem 0; border-top: 1px solid hsl(var(--border)); }
  .defterm { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.25rem 0.75rem; font-family: var(--font-mono); font-size: 0.8125rem; font-weight: 500; overflow-wrap: anywhere; }
  .defdesc { font-size: 0.8125rem; line-height: 1.55; color: hsl(var(--muted-foreground)); }
  .deftag { font-family: var(--font-sans); font-size: var(--text-xs); font-weight: 500; color: hsl(var(--muted-foreground)); }

  /* ── The terminal: the one dark room, the same in both schemes ── */
  .code, .console {
    background: hsl(var(--term)); color: hsl(var(--term-text)); border-radius: var(--radius-md);
    font-family: var(--font-mono); font-size: 0.8125rem; line-height: 1.7;
  }
  .code { display: block; overflow-x: auto; padding: 0.875rem 1.125rem; white-space: pre; }
  .code .dim { color: hsl(var(--term-dim)); }
  .console { max-height: 16rem; overflow-y: auto; padding: 0.875rem 1.125rem; }
  .console:empty { display: none; }
  .console-line { display: grid; grid-template-columns: 0.75rem minmax(0, 1fr); gap: 0.75rem; color: hsl(var(--term-dim)); overflow-wrap: anywhere; }
  .console-line .mark { text-align: center; }
  .console-ok { color: hsl(var(--term-ok)); }
  .console-err { color: hsl(var(--term-err)); }
  .console-info { color: hsl(var(--term-text)); }

  /* ── Disclosure ───────────────────────────────────────── */
  .disclosures { border-bottom: 1px solid hsl(var(--border)); }
  .disclosure { border-top: 1px solid hsl(var(--border)); }
  .disclosure > summary {
    display: flex; align-items: center; gap: 0.75rem; list-style: none; padding: 0.875rem 0;
    font-size: 0.9375rem; font-weight: 500; cursor: pointer; border-radius: var(--radius-sm);
  }
  .disclosure > summary::-webkit-details-marker { display: none; }
  .disclosure > summary::before {
    content: ''; width: 0.4375rem; height: 0.4375rem; flex: none; margin: 0 0.1875rem;
    border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor;
    transform: rotate(-45deg); transition: transform var(--fast) var(--ease);
  }
  .disclosure[open] > summary::before { transform: rotate(45deg); }
  .tally { margin-left: auto; font-size: 0.8125rem; font-weight: 500; color: hsl(var(--muted-foreground)); font-variant-numeric: tabular-nums; }
  .disclosure-body { display: grid; gap: 1rem; padding: 0 0 1.25rem 1.5625rem; }

  /* ── Pre-flight checks ────────────────────────────────── */
  .checks { display: grid; min-height: 19rem; align-content: start; border-top: 1px solid hsl(var(--border)); }
  .check { display: grid; grid-template-columns: 1.125rem minmax(0, 1fr); gap: 0.75rem; align-items: start; padding: 0.625rem 0; border-bottom: 1px solid hsl(var(--border)); font-size: 0.9375rem; animation: ob-in 280ms var(--ease) both; }
  .check-mark { font-weight: 700; text-align: center; }
  .check-pass .check-mark { color: hsl(var(--success)); }
  .check-warn .check-mark { color: hsl(var(--warning)); }
  .check-fail .check-mark { color: hsl(var(--danger)); }
  .checks-loading { display: flex; align-items: center; gap: 0.75rem; padding: 0.875rem 0; color: hsl(var(--muted-foreground)); font-size: 0.9375rem; }

  /* ── What setup made ──────────────────────────────────── */
  .stats { display: flex; flex-wrap: wrap; gap: 1.25rem 2.5rem; padding-bottom: 1.375rem; border-bottom: 1px solid hsl(var(--border)); }
  .stats:empty { display: none; }
  .stat-value { font-size: 1.5rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .stat-label { font-size: 0.8125rem; color: hsl(var(--muted-foreground)); margin-top: 0.125rem; }

  .linklist { display: grid; gap: 0.875rem; }
  .linkrow { display: grid; gap: 0.125rem; justify-items: start; }
  .linkrow span { font-size: 0.8125rem; color: hsl(var(--muted-foreground)); }

  .is-hidden { display: none !important; }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
    .spinner circle { animation: none; stroke-dashoffset: 0.3; }
    .figure[data-busy='true'] .line-next { animation: none; opacity: 0.3; }
  }

  @media (forced-colors: active) {
    .stage, .console, .code, .alert, .field-input, .btn, .theme-toggle { border: 1px solid CanvasText; }
    .rail-marker { border: 1px solid CanvasText; }
    .line-drawn { stroke: Highlight; } .line-ghost { stroke: GrayText; }
  }
`;

// ============================================================
// Icons
// ============================================================
//
// Lucide glyphs inlined as bare path data (the repo's icon set, per AGENTS.MD).
// No package and no request: they inherit currentColor and are sized by the
// parent, so one definition serves every intent and both colour schemes.

const ICON_PATHS: Record<string, string> = {
    database:
        '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    'hard-drive':
        '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    'file-code':
        '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 13-2 2 2 2"/><path d="m14 17 2-2-2-2"/>',
};

/** Inline an icon by name. Returns an empty string for an unknown name. */
function icon(name: string): string {
    const path = ICON_PATHS[name];
    if (!path) return '';
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
}

/** localStorage key the app's next-themes provider uses (storageKey). */
const THEME_STORAGE_KEY = 'ottabase.theme';

/**
 * Read the stored theme before first paint, mirroring the app's own anti-FOUC
 * script in apps/otta-web/index.html. Without this the page would paint in the
 * system scheme and then flip once the toggle script runs at the end of <body>.
 * Uses no template literals or interpolation (see the header note).
 */
const THEME_HEAD_SCRIPT = `<script>
  (function () {
    try {
      var stored = localStorage.getItem('${THEME_STORAGE_KEY}');
      if (stored === 'dark' || stored === 'light') {
        document.documentElement.setAttribute('data-theme', stored);
      }
    } catch (e) {
      /* storage can be blocked; fall back to prefers-color-scheme */
    }
  })();
</script>`;

/**
 * Light/dark switch. It starts from the stored choice, falling back to the
 * operating system preference, and writes back to the same key and value shape
 * the app's next-themes provider uses so the choice carries into the app.
 */
const THEME_TOGGLE = `<button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch theme" title="Switch theme">
      <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
      <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
    </button>`;

/**
 * Theme-toggle behaviour. Uses no template literals and no interpolation so it
 * can live inside the outer TS template string (see the header note).
 */
const THEME_SCRIPT = `<script>
  (function () {
    var root = document.documentElement;
    var toggle = document.getElementById('theme-toggle');
    if (!toggle) return;
    var query = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function effective() {
      var chosen = root.getAttribute('data-theme');
      if (chosen === 'dark' || chosen === 'light') return chosen;
      return query && query.matches ? 'dark' : 'light';
    }

    function relabel() {
      var next = effective() === 'dark' ? 'light' : 'dark';
      var text = 'Switch to the ' + next + ' theme';
      toggle.setAttribute('aria-label', text);
      toggle.setAttribute('title', text);
    }

    relabel();

    toggle.addEventListener('click', function () {
      var next = effective() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      // Same key and raw string value next-themes writes, so /login and the rest
      // of the app open in the scheme chosen here.
      try {
        localStorage.setItem('ottabase.theme', next);
      } catch (e) {
        /* storage can be blocked; the choice then lasts for this page only */
      }
      relabel();
    });

    // Keep the label honest while the page is still following the system.
    if (query && query.addEventListener) {
      query.addEventListener('change', function () {
        if (!root.getAttribute('data-theme')) relabel();
      });
    }
  })();
  </script>`;

/** Ottabase's mark as one stroke, on a 100-unit square. `pathLength="1"` makes a share of it a plain fraction. */
const MARK =
    'M15.5 66A16 16 0 1 1 47.5 66A16 16 0 1 1 15.5 66A48 48 0 0 1 63.5 18A21 16 0 0 1 63.5 50A21 16 0 0 1 63.5 82';

/** A line put down for a while, for a page that must not carry Ottabase's mark. */
const PLAIN_LINE = 'M6 50H36M64 50H94';

interface Stage {
    /** How much of the line is drawn, 0 to 1. Set from the platform's real state. */
    drawn: number;
    /** Something is being waited for right now. */
    busy?: boolean;
    /** The one thing to know, beside the line. */
    title: string;
    note: string;
    /** Steps standing on the line (the setup wizard). */
    rail?: string;
    /** A count above the title, kept current by the wizard's script. */
    count?: string;
}

/** The line on its own ground: the same place on every page, in the state the platform is in. */
function stageHtml(stage: Stage, brand: string): string {
    const empty = stage.drawn === 0 ? ' data-empty="true"' : '';
    const busy = stage.busy ? ' data-busy="true"' : '';
    const count = stage.count ? `<span class="stage-count" id="note-count">${escapeHtml(stage.count)}</span>` : '';
    return `<div class="stage">
    <span class="brand">${escapeHtml(brand)}</span>
    <div class="figure" id="figure" style="--drawn:${stage.drawn}"${empty}${busy}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <path class="line-ghost" pathLength="1" d="${brand ? MARK : PLAIN_LINE}"/>
        <path class="line-next" id="line-next" pathLength="1" d="${brand ? MARK : PLAIN_LINE}"/>
        <path class="line-drawn" pathLength="1" d="${brand ? MARK : PLAIN_LINE}"/>
      </svg>
      ${stage.rail ?? ''}
    </div>
    <p class="stage-note">${count}<strong id="note-title">${escapeHtml(stage.title)}</strong><span id="note-text">${escapeHtml(stage.note)}</span></p>
  </div>`;
}

/**
 * What the pages with a script share: the spinner, a line of output, a button that is working.
 * Uses no template literals and no interpolation (see the header note); all text goes in through
 * textContent, so nothing a server says can become markup.
 */
const SHARED_SCRIPT = `<script>
  function obSpinner() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'spinner');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    var ring = document.createElementNS(ns, 'circle');
    ring.setAttribute('cx', '10');
    ring.setAttribute('cy', '10');
    ring.setAttribute('r', '8');
    ring.setAttribute('pathLength', '1');
    svg.appendChild(ring);
    return svg;
  }

  function obLine(area, message, tone) {
    var row = document.createElement('div');
    row.className = 'console-line' + (tone ? ' console-' + tone : '');
    var mark = document.createElement('span');
    mark.className = 'mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = tone === 'err' ? '\\u2715' : tone === 'ok' ? '\\u2713' : '\\u203A';
    var text = document.createElement('span');
    text.textContent = message;
    row.appendChild(mark);
    row.appendChild(text);
    area.appendChild(row);
    area.scrollTop = area.scrollHeight;
  }

  function obBusy(button, busy, label) {
    button.disabled = busy;
    button.textContent = '';
    if (busy) {
      button.setAttribute('aria-busy', 'true');
      button.appendChild(obSpinner());
    } else button.removeAttribute('aria-busy');
    button.appendChild(document.createTextNode(label));
  }
</script>`;

/**
 * Shared page chrome: the line on the left (above, on a phone) and the work beside it. `chip` is
 * the small status in the masthead: it carries the real platform state rather than decoration.
 */
function baseLayout(title: string, chip: string, stage: Stage, body: string, brand = BRAND): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
${THEME_HEAD_SCRIPT}
<title>${escapeHtml(title)}${brand ? ` | ${escapeHtml(brand)}` : ''}</title>
<style>${STYLES}</style>
</head>
<body>
<div class="frame">
  ${stageHtml(stage, brand)}
  <div class="work">
    <div class="masthead">
      ${chip}
      ${THEME_TOGGLE}
    </div>
    <div class="column">
  <main>
${SHARED_SCRIPT}
${body}
  </main>
    </div>
  </div>
</div>
${THEME_SCRIPT}
</body>
</html>`;
}

/** Masthead status pill. `tone` is '', 'ready', 'warn' or 'danger'. */
function chipHtml(label: string, tone = ''): string {
    const cls = tone ? ` chip-${tone}` : '';
    return `<span class="chip${cls}" id="state-chip"><span class="dot" aria-hidden="true"></span><span>${escapeHtml(label)}</span></span>`;
}

/** The masthead chip for a resolved platform state. */
function stateChip(state: PlatformStateResult): string {
    if (state.state === 'READY') return chipHtml('Running', 'ready');
    if (state.state === 'BOOTSTRAPPING') return chipHtml('Setup in progress', 'warn');
    return chipHtml('Not set up yet');
}

/** Bootstrap-token field, shared by the maintenance pages. */
function tokenField(id: string, describedBy: string): string {
    return `<div class="field">
        <label class="field-label" for="${id}">Setup token</label>
        <input class="field-input" id="${id}" type="password" placeholder="BOOTSTRAP_OWNER_SECRET" autocomplete="off" spellcheck="false" aria-describedby="${describedBy}">
        <p class="hint" id="${describedBy}">The <code>BOOTSTRAP_OWNER_SECRET</code> of this worker.</p>
        <p class="field-error" id="${id}-error" role="alert"></p>
      </div>`;
}

/** Shown where a maintenance page is opened before there is anything to maintain. */
function notSetUpAlert(text: string): string {
    return `<div class="alert alert-warn"><span class="alert-mark" aria-hidden="true">!</span><span class="alert-title">Setup has not been run yet</span><div class="alert-body">${text}</div></div>`;
}

const RUNNING_STAGE = { drawn: 1, title: 'Running', note: 'The platform is up. This page is for its keeper.' };
const NOT_SET_UP_STAGE = { drawn: 0, title: 'Not set up yet', note: 'The line starts in the setup wizard.' };

// ============================================================
// Re-seed page: focused maintenance UI over POST /api/seed
// ============================================================
//
// A one-click affordance to re-run RBAC seeding after a framework upgrade that
// changed role permissions. Non-destructive: ensureDefaultRoles({ heal: true })
// reconciles the built-in `isSystem` roles to the canonical permission sets in
// place and never touches data or operator-created roles.
export function renderReseedPage(state: PlatformStateResult): string {
    const isReady = state.state === 'READY';
    // The inline <script> uses string concatenation (no template literals / no `${...}`) so it does
    // not collide with this outer template string.
    return baseLayout(
        'Repair the built-in roles',
        stateChip(state),
        isReady ? RUNNING_STAGE : NOT_SET_UP_STAGE,
        `  <div class="page-head">
    <h1>Repair the built-in roles</h1>
    <p class="lede">Puts their permissions back to exactly what the code says. Run it after an upgrade that changed them.</p>
  </div>

  <div class="block">
    ${isReady ? '' : notSetUpAlert('Run the <a href="/__bootstrap__">setup wizard</a> first: it creates the roles this page repairs.')}
    <div class="block-head">
      <h2>What changes, and what does not</h2>
      <p class="prose">The seven built-in roles (<code>platform_owner</code>, <code>owner</code>, <code>admin</code>, <code>editor</code>, <code>author</code>, <code>viewer</code> and <code>member</code>) get their own permissions again, and a missing one is added. Your data, and any role you made yourself, stay as they are. You can run it as often as you like.</p>
    </div>
    <form class="form" id="reseed-form" novalidate>
      ${tokenField('reseed-secret', 'reseed-secret-hint')}
      <div class="btn-row"><button class="btn btn-primary" id="btn-reseed" type="submit">Repair roles</button></div>
    </form>
    <div class="console" tabindex="0" id="reseed-log" role="log" aria-live="polite" aria-label="What happened"></div>
    <div class="alert alert-success is-hidden" id="reseed-relogin">
      <span class="alert-mark" aria-hidden="true">&#10003;</span>
      <span class="alert-title">The roles are right again</span>
      <div class="alert-body">Whoever is signed in keeps their old permissions until they sign out and in again. That goes for you too.</div>
    </div>
  </div>

  <script>
    (function () {
      var form = document.getElementById('reseed-form');
      var input = document.getElementById('reseed-secret');
      var inputError = document.getElementById('reseed-secret-error');
      var btn = document.getElementById('btn-reseed');
      var log = document.getElementById('reseed-log');
      var relogin = document.getElementById('reseed-relogin');

      try {
        var q = new URLSearchParams(location.search).get('secret');
        if (q) input.value = q;
      } catch (e) { /* URL parsing is best-effort */ }

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var secret = (input.value || '').trim();
        inputError.textContent = '';
        input.removeAttribute('aria-invalid');
        if (!secret) {
          inputError.textContent = 'Enter your setup token first.';
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        obBusy(btn, true, 'Repairing');
        log.innerHTML = '';
        relogin.classList.add('is-hidden');
        obLine(log, 'Comparing the built-in roles with the code', 'info');

        fetch('/__bootstrap__/api/seed', {
          method: 'POST',
          headers: { 'X-Bootstrap-Secret': secret, 'Content-Type': 'application/json' },
        })
          .then(function (r) {
            return r.text().then(function (text) {
              var body = null;
              try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
              return { ok: r.ok, status: r.status, body: body };
            });
          })
          .then(function (res) {
            if (!res.ok || !res.body || res.body.success === false) {
              if (res.status === 401 || res.status === 403) {
                inputError.textContent = 'This does not match BOOTSTRAP_OWNER_SECRET.';
                input.setAttribute('aria-invalid', 'true');
                input.focus();
                obLine(log, 'The token was not accepted. Nothing changed.', 'err');
              } else {
                obLine(log, (res.body && (res.body.error || res.body.code)) || 'Request failed (' + res.status + ')', 'err');
                obLine(log, 'It is safe to try again.', '');
              }
              obBusy(btn, false, 'Try again');
              return;
            }
            var roles = res.body.roles;
            if (roles && roles.created && roles.created.length) obLine(log, 'Created or repaired: ' + roles.created.join(', '), 'ok');
            else obLine(log, 'Every built-in role was already right.', 'ok');
            if (roles && roles.existing && roles.existing.length) obLine(log, 'Already there: ' + roles.existing.join(', '), '');
            relogin.classList.remove('is-hidden');
            obBusy(btn, false, 'Run it again');
          })
          .catch(function () {
            obLine(log, 'The worker did not answer. Check that it is running, then try again.', 'err');
            obBusy(btn, false, 'Try again');
          });
      });
    })();
  </script>
`,
    );
}

// ============================================================
// Promote-owner page: focused UI over POST /api/admin/platform-owner/promote
// ============================================================
//
// Grants the SYSTEM-scoped platform_owner role to an EXISTING account. Secret-gated (same
// BOOTSTRAP_OWNER_SECRET) so it works without a session: useful for granting or transferring
// platform ownership, or recovering when no owner can sign in.
export function renderPromoteOwnerPage(state: PlatformStateResult): string {
    const isReady = state.state === 'READY';
    return baseLayout(
        'Add a platform owner',
        stateChip(state),
        isReady ? RUNNING_STAGE : NOT_SET_UP_STAGE,
        `  <div class="page-head">
    <h1>Add a platform owner</h1>
    <p class="lede">For handing the platform over, sharing it, or getting back in when no owner can sign in.</p>
  </div>

  <div class="block">
    ${isReady ? '' : notSetUpAlert('The <a href="/__bootstrap__">setup wizard</a> creates the first owner. This page is for the next one.')}
    <div class="block-head">
      <h2>Give an existing account full control</h2>
      <p class="prose">The <code>platform_owner</code> role is the highest there is: every organization, every setting. The person must have signed up already, since this page makes no accounts. Owners you already have keep theirs.</p>
    </div>
    <form class="form" id="promote-form" novalidate>
      ${tokenField('promote-secret', 'promote-secret-hint')}
      <div class="field">
        <label class="field-label" for="promote-email">Their email address</label>
        <input class="field-input" id="promote-email" type="email" placeholder="owner@example.com" autocomplete="off" spellcheck="false" aria-describedby="promote-email-hint">
        <p class="hint" id="promote-email-hint">The one they sign in with.</p>
        <p class="field-error" id="promote-email-error" role="alert"></p>
      </div>
      <div class="btn-row"><button class="btn btn-primary" id="btn-promote" type="submit">Make them an owner</button></div>
    </form>
    <div class="console" tabindex="0" id="promote-log" role="log" aria-live="polite" aria-label="What happened"></div>
    <div class="alert alert-success is-hidden" id="promote-relogin">
      <span class="alert-mark" aria-hidden="true">&#10003;</span>
      <span class="alert-title">They are an owner now</span>
      <div class="alert-body">If they are signed in at this moment, they need to sign out and in again before it shows.</div>
    </div>
  </div>

  <script>
    (function () {
      var form = document.getElementById('promote-form');
      var secretInput = document.getElementById('promote-secret');
      var secretError = document.getElementById('promote-secret-error');
      var emailInput = document.getElementById('promote-email');
      var emailError = document.getElementById('promote-email-error');
      var btn = document.getElementById('btn-promote');
      var log = document.getElementById('promote-log');
      var relogin = document.getElementById('promote-relogin');

      try {
        var q = new URLSearchParams(location.search).get('secret');
        if (q) secretInput.value = q;
      } catch (e) { /* URL parsing is best-effort */ }

      function fail(el, errEl, message) {
        errEl.textContent = message;
        el.setAttribute('aria-invalid', 'true');
        el.focus();
      }

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        var secret = (secretInput.value || '').trim();
        var email = (emailInput.value || '').trim();
        secretError.textContent = '';
        emailError.textContent = '';
        secretInput.removeAttribute('aria-invalid');
        emailInput.removeAttribute('aria-invalid');

        if (!secret) { fail(secretInput, secretError, 'Enter your setup token first.'); return; }
        if (!email || email.indexOf('@') < 1) { fail(emailInput, emailError, 'Enter an email address, like owner@example.com.'); return; }

        obBusy(btn, true, 'Granting');
        log.innerHTML = '';
        relogin.classList.add('is-hidden');
        obLine(log, 'Looking up ' + email, 'info');

        fetch('/api/admin/platform-owner/promote', {
          method: 'POST',
          headers: { 'X-Bootstrap-Secret': secret, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email }),
        })
          .then(function (r) {
            return r.text().then(function (text) {
              var body = null;
              try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
              return { ok: r.ok, status: r.status, body: body };
            });
          })
          .then(function (res) {
            if (!res.ok) {
              if (res.status === 401 || res.status === 403) {
                fail(secretInput, secretError, 'This does not match BOOTSTRAP_OWNER_SECRET.');
                obLine(log, 'The token was not accepted. Nothing changed.', 'err');
              } else if (res.status === 404) {
                fail(emailInput, emailError, 'Nobody has signed up with this address. They need to do that first.');
                obLine(log, 'No account found for ' + email, 'err');
              } else {
                obLine(log, (res.body && (res.body.error || res.body.code)) || 'Request failed (' + res.status + ')', 'err');
              }
              obBusy(btn, false, 'Try again');
              return;
            }
            var userId = (res.body && res.body.userId) || '';
            obLine(
              log,
              'Granted ' + ((res.body && res.body.role) || 'platform_owner') + ' to ' + email +
                (userId ? ' (user ' + userId + ')' : ''),
              'ok'
            );
            relogin.classList.remove('is-hidden');
            obBusy(btn, false, 'Add another owner');
          })
          .catch(function () {
            obLine(log, 'The worker did not answer. Check that it is running, then try again.', 'err');
            obBusy(btn, false, 'Try again');
          });
      });
    })();
  </script>
`,
    );
}

// ============================================================
// Wizard page: the main setup flow
// ============================================================
//
// Four steps, each one action: Database -> Roles -> Owner -> Launch. They stand on the mark's
// one stroke, which is the only progress indicator: it is drawn as far as the last step the API
// confirmed. Reference material sits in disclosures next to the step it belongs to.

/** x, y: where the step stands on the stroke, in its 100-unit square. Its share of the line is STOPS in the script. */
const WIZARD_STEPS = [
    { title: 'Database', x: 31.5, y: 82, label: 'below' },
    { title: 'Roles', x: 29.6, y: 32.1, label: 'left' },
    { title: 'Owner', x: 84.5, y: 34, label: 'right' },
    { title: 'Launch', x: 63.5, y: 82, label: 'below' },
];

export function renderWizardPage(state: PlatformStateResult): string {
    const isReady = state.state === 'READY';
    const hasD1 = state.bindings.d1;

    const railHtml = WIZARD_STEPS.map(
        (step, i) =>
            `<li><button type="button" class="rail-step" id="rail-${i}" data-step="${i}" data-label="${step.label}" style="--x:${step.x};--y:${step.y}"${i === 0 ? ' aria-current="step"' : ' disabled'}>
            <span class="rail-marker" id="marker-${i}" aria-hidden="true">${i + 1}</span>
            <span class="rail-text">${escapeHtml(step.title)}</span>
          </button></li>`,
    ).join('\n          ');

    const probes = Object.entries(state.bindings).filter(([name]) => BINDING_META[name]);
    const connected = probes.filter(([, ok]) => ok).length;
    const bindingsHtml = probes.map(([name, ok]) => bindingRow(name, ok)).join('\n            ');

    return baseLayout(
        'Set up',
        stateChip(state),
        {
            drawn: 0,
            count: 'Step 1 of 4',
            title: 'Database',
            note: 'Tables, so the app can remember anything.',
            rail: `<nav aria-label="Setup steps">
      <ol class="rail-list">
          ${railHtml}
      </ol>
    </nav>`,
        },
        `  <div id="wizard-head">
  <div class="page-head">
    <h1>Set up ${BRAND}</h1>
    <p class="lede">Four steps, a few minutes. Each one says what it does before it does it, and nothing is written until you press its button.</p>
  </div>

  <!-- The token gates every step, so it sits above the flow rather than inside it. -->
  <div class="token-card" id="token-card">
    <div class="tokenbar">
      <label class="field-label" for="bootstrap-secret">Setup token</label>
      <div class="field-with-action">
        <input class="field-input" id="bootstrap-secret" type="password" placeholder="BOOTSTRAP_OWNER_SECRET" autocomplete="off" spellcheck="false" aria-describedby="token-hint">
        <button type="button" class="btn btn-outline" id="token-reveal" aria-pressed="false">Show</button>
      </div>
    </div>
    <p class="hint" id="token-hint">The <code>BOOTSTRAP_OWNER_SECRET</code> you gave this worker. It shows that you are the one who deployed it, so nobody else can run setup.</p>
    <p class="field-error" id="bootstrap-secret-error" role="alert"></p>
  </div>
  </div>

  <p class="sr-only" id="step-announcer" aria-live="polite"></p>

  <!-- STEP 0: Database -->
  <section class="block step" id="panel-0" aria-labelledby="head-0">
    <div class="block-head">
      <h2 id="head-0" tabindex="-1">Give it somewhere to remember</h2>
      <p class="prose">This creates the tables in your D1 database: accounts, sessions, roles, posts, files and the rest. Tables that are already there are left exactly as they are.</p>
    </div>

    <div class="alert alert-warn is-hidden" id="cache-notice">
      <span class="alert-mark" aria-hidden="true" id="cache-mark">!</span>
      <span class="alert-title" id="cache-title">This browser remembers an earlier install</span>
      <div class="alert-body">
        <p id="cache-lede">An old sign-in can get in the way of the new one. Clear it before you go on.</p>
        <button type="button" class="btn btn-outline" id="btn-clear-cache">Clear it</button>
        <p id="cache-result" role="status"></p>
      </div>
    </div>

    ${
        hasD1
            ? ''
            : `<div class="alert alert-danger">
      <span class="alert-mark" aria-hidden="true">&#10005;</span>
      <span class="alert-title">A D1 database binding is required</span>
      <div class="alert-body">
        <p>Create the database, add it to <code>wrangler.jsonc</code> as <code>OBCF_D1</code>, redeploy, and reload this page.</p>
        <code class="code">wrangler d1 create ottabase-db
<span class="dim"># then copy its database_id into wrangler.jsonc</span></code>
      </div>
    </div>`
    }
    ${
        state.bindings.kv
            ? ''
            : `<div class="alert alert-warn">
      <span class="alert-mark" aria-hidden="true">!</span>
      <span class="alert-title">There is no KV namespace</span>
      <div class="alert-body">Setup works without one, but <code>OBCF_KV</code> is what keeps sessions and setup state fast. Add it before real people arrive.</div>
    </div>`
    }

    <div class="alert alert-danger is-hidden" id="alert-0" role="alert"></div>
    <div class="btn-row">
      <button class="btn btn-primary" id="btn-init"${hasD1 ? '' : ' disabled'}>Create the tables</button>
      <button class="btn btn-primary is-hidden" id="next-0" disabled>Go on to roles</button>
    </div>
    <div class="console" tabindex="0" id="log-init" role="log" aria-live="polite" aria-label="Database output"></div>

    <div class="disclosures">
      <details class="disclosure"${connected === probes.length ? '' : ' open'}>
        <summary>What this worker can reach<span class="tally">${connected} of ${probes.length} connected</span></summary>
        <div class="disclosure-body">
          <p class="prose">A binding connects the worker to a Cloudflare resource. They are named in <code>wrangler.jsonc</code>.</p>
          <div class="bindings">
            ${bindingsHtml}
          </div>
        </div>
      </details>
      <details class="disclosure">
        <summary>Do I need a Cloudflare account for this?</summary>
        <div class="disclosure-body">
          <p class="prose">Not on your own machine: Wrangler stands in for every binding above. You need one to deploy. These two are read by the command line and by analytics, never by the running worker, so setup does not ask for them.</p>
          <dl class="deflist">
            <div class="defrow">
              <dt class="defterm">CLOUDFLARE_ACCOUNT_ID<span class="deftag">To deploy</span></dt>
              <dd class="defdesc">Read by <code>wrangler deploy</code>, <code>pnpm cf:setup</code> and CI, which takes it from the <code>CLOUDFLARE_ACCOUNT_ID</code> repository secret. Local <code>wrangler dev</code> does not need it.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">CLOUDFLARE_ANALYTICS_API_TOKEN<span class="deftag">Optional</span></dt>
              <dd class="defdesc">Lets the analytics pages query your traffic. Without it they stay empty and everything else runs.</dd>
            </div>
          </dl>
        </div>
      </details>
    </div>
  </section>

  <!-- STEP 1: Roles -->
  <section class="block step is-hidden" id="panel-1" aria-labelledby="head-1">
    <div class="block-head">
      <h2 id="head-1" tabindex="-1">Say who can do what</h2>
      <p class="prose">Every account gets a role, and the role decides what it may touch. This creates the seven built-in ones, their permissions, and the look the app starts with.</p>
    </div>
    <ul class="rolelist">
      <li><code>platform_owner</code><span>Runs the whole platform, every organization in it</span></li>
      <li><code>owner</code><span>Runs one organization and its billing</span></li>
      <li><code>admin</code><span>Manages the people and settings of an organization</span></li>
      <li><code>editor</code><span>Writes and publishes content</span></li>
      <li><code>author</code><span>Writes posts of their own; an editor publishes them</span></li>
      <li><code>viewer</code><span>Reads content, changes nothing</span></li>
      <li><code>member</code><span>Belongs to an organization, with no extra powers</span></li>
    </ul>
    <div class="alert alert-danger is-hidden" id="alert-1" role="alert"></div>
    <div class="btn-row">
      <button class="btn btn-primary" id="btn-seed">Create the roles</button>
      <button class="btn btn-primary is-hidden" id="next-1" disabled>Go on to your account</button>
      <button class="btn btn-ghost push" data-goto="0">Back</button>
    </div>
    <div class="console" tabindex="0" id="log-seed" role="log" aria-live="polite" aria-label="Roles output"></div>
    <p class="hint">You can run this again later. It repairs the built-in roles and never touches one you made.</p>
  </section>

  <!-- STEP 2: Owner -->
  <section class="block step is-hidden" id="panel-2" aria-labelledby="head-2">
    <div class="block-head">
      <h2 id="head-2" tabindex="-1">Make your account</h2>
      <p class="prose">The first account is the <code>platform_owner</code>, with control over everything here. It comes with a workspace of its own, and you are signed in as soon as it exists.</p>
    </div>
    <form class="form" id="owner-form" novalidate>
      <div class="field">
        <label class="field-label" for="owner-name">Name</label>
        <input class="field-input" id="owner-name" name="name" type="text" autocomplete="name">
      </div>
      <div class="field">
        <label class="field-label" for="owner-email">Email</label>
        <input class="field-input" id="owner-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" spellcheck="false" required>
        <p class="field-error" id="owner-email-error" role="alert"></p>
      </div>
      <div class="field">
        <label class="field-label" for="owner-password">Password</label>
        <div class="field-with-action">
          <input class="field-input" id="owner-password" type="password" autocomplete="new-password" aria-describedby="pw-reqs" required>
          <button type="button" class="btn btn-outline" id="pw-reveal" aria-pressed="false">Show</button>
        </div>
        <ul class="reqs" id="pw-reqs">
          <li class="req" data-req="len"><span class="req-mark" aria-hidden="true">&#9675;</span><span>8 characters or more</span></li>
          <li class="req" data-req="upper"><span class="req-mark" aria-hidden="true">&#9675;</span><span>An uppercase letter</span></li>
          <li class="req" data-req="special"><span class="req-mark" aria-hidden="true">&#9675;</span><span>A symbol, like ! or ?</span></li>
        </ul>
        <p class="field-error" id="owner-password-error" role="alert"></p>
      </div>
      <div class="alert alert-danger is-hidden" id="alert-2" role="alert"></div>
      <div class="btn-row">
        <button class="btn btn-primary" id="btn-owner" type="submit">Create my account</button>
        <button type="button" class="btn btn-primary is-hidden" id="next-2" disabled>Go on to launch</button>
        <button type="button" class="btn btn-ghost push" data-goto="1">Back</button>
      </div>
    </form>
    <div class="console" tabindex="0" id="log-owner" role="log" aria-live="polite" aria-label="Account output"></div>
    <p class="hint">This step works once, then locks. Another owner can be added later from the maintenance pages.</p>
  </section>

  <!-- STEP 3: Launch -->
  <section class="block step is-hidden" id="panel-3" aria-labelledby="head-3">
    <div class="block-head">
      <h2 id="head-3" tabindex="-1">One last look</h2>
      <p class="prose">This is what is really there now. A cross stops the launch. An exclamation mark does not, but see to it before other people use the app.</p>
    </div>
    <div class="checks" id="checks"></div>

    <div class="alert alert-danger is-hidden" id="alert-3" role="alert"></div>
    <div class="btn-row">
      <button class="btn btn-primary" id="btn-finalize" disabled>Launch</button>
      <button class="btn btn-ghost push" data-goto="2">Back</button>
    </div>
    <div class="console" tabindex="0" id="log-finalize" role="log" aria-live="polite" aria-label="Launch output"></div>

    <div class="disclosures">
      <details class="disclosure">
        <summary>What to set before production</summary>
        <div class="disclosure-body">
          <p class="prose">You can build locally without any of these. A real deployment needs the first two. Secrets go in with <code>wrangler secret put</code>; anything that is not secret can sit under <code>vars</code> in <code>wrangler.jsonc</code>.</p>
          <dl class="deflist">
            <div class="defrow">
              <dt class="defterm">AUTH_SECRET<span class="deftag">Required</span></dt>
              <dd class="defdesc">Signs the session cookies. Make one with <code>openssl rand -base64 32</code>.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">AUTH_URL<span class="deftag">Required</span></dt>
              <dd class="defdesc">The public address of the app, like <code>https://app.example.com</code>.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">BOOTSTRAP_OWNER_SECRET<span class="deftag">Recommended</span></dt>
              <dd class="defdesc">The setup token. It guards this page and the one that adds owners.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">MIGRATION_SECRET<span class="deftag">Recommended</span></dt>
              <dd class="defdesc">Guards <code>/api/ottaorm/init</code>, so strangers cannot start migrations.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">A mail provider<span class="deftag">Optional</span></dt>
              <dd class="defdesc">Needed for sign-in links, address checks and password resets. Use the <code>OBCF_EMAIL</code> send_email binding (Cloudflare Email Service, transactional mail only), <code>EMAIL_RESEND_API_KEY</code>, AWS SES credentials or <code>EMAIL_SERVER</code>. Campaigns and newsletters need one of the last three.</dd>
            </div>
            <div class="defrow">
              <dt class="defterm">EMAIL_FROM<span class="deftag">Optional</span></dt>
              <dd class="defdesc">The address your mail comes from.</dd>
            </div>
          </dl>
          <code class="code">wrangler secret put AUTH_SECRET
wrangler secret put MIGRATION_SECRET</code>
        </div>
      </details>
    </div>
  </section>

  <!-- Success -->
  <section class="step is-hidden" id="panel-done" aria-labelledby="head-done">
    <div class="page-head">
      <h2 class="display" id="head-done" tabindex="-1">${BRAND} is running</h2>
      <p class="lede" id="done-lede">Everything it needs is in place. Now make it yours.</p>
    </div>
    <div class="block">
      <div class="stats" id="done-stats"></div>
      <div class="btn-row"><a class="btn btn-primary" href="/login">Open the app</a></div>
      <div class="disclosures">
        <details class="disclosure">
          <summary>Pages for later</summary>
          <div class="disclosure-body">
            <div class="linklist">
              <div class="linkrow">
                <a href="/__bootstrap__/seed">Repair the built-in roles</a>
                <span>After an upgrade that changed their permissions.</span>
              </div>
              <div class="linkrow">
                <a href="/__bootstrap__/promote-owner">Add a platform owner</a>
                <span>To hand over or share the platform, or to get back in.</span>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>
  </section>

  <script>
  (function () {
    var STEPS = 4;
    var STEP_NAMES = ['Database', 'Roles', 'Owner', 'Launch'];
    var STEP_NOTES = [
      'Tables, so the app can remember anything.',
      'Who may do what, before anyone is here.',
      'Your own account, the first one.',
      'A last look, then the doors open.',
    ];
    var NEXT_LABELS = ['Go on to roles', 'Go on to your account', 'Go on to launch'];
    // Where each step sits along the stroke. The line is drawn to the last one that finished.
    var STOPS = [0.2576, 0.4723, 0.7008, 1];
    var current = 0;
    var done = [false, false, false, false];
    var ownerEmail = '';
    // Once setup completes the flow is terminal. Without this, every rail button
    // becomes reachable (reachable() only asks whether the previous step is done)
    // and one click would re-arm the init action, which wipes the KV namespace
    // and drops a live platform back to BOOTSTRAPPING.
    var finished = false;

    var announcer = document.getElementById('step-announcer');
    var tokenInput = document.getElementById('bootstrap-secret');
    var tokenError = document.getElementById('bootstrap-secret-error');
    var tokenHint = document.getElementById('token-hint');
    var figure = document.getElementById('figure');
    var noteCount = document.getElementById('note-count');
    var noteTitle = document.getElementById('note-title');
    var noteText = document.getElementById('note-text');
    var railButtons = [];
    var i;
    for (i = 0; i < STEPS; i++) railButtons.push(document.getElementById('rail-' + i));

    try {
      var qs = new URLSearchParams(window.location.search).get('secret');
      if (qs) tokenInput.value = qs;
    } catch (e) { /* URL parsing is best-effort */ }

    // ── Reveal toggles ────────────────────────────────────
    function bindReveal(buttonId, inputId) {
      var button = document.getElementById(buttonId);
      var field = document.getElementById(inputId);
      if (!button || !field) return;
      button.addEventListener('click', function () {
        var shown = field.type === 'text';
        field.type = shown ? 'password' : 'text';
        button.textContent = shown ? 'Show' : 'Hide';
        button.setAttribute('aria-pressed', shown ? 'false' : 'true');
      });
    }
    bindReveal('token-reveal', 'bootstrap-secret');
    bindReveal('pw-reveal', 'owner-password');

    // ── Stale client state ────────────────────────────────
    // Anything under ottabase.* that is not a harmless UI preference means a
    // previous login is cached in this browser and will fight the fresh install.
    var KEEP = [
      'ottabase.sidebar-state',
      'ottabase.language',
      'ottabase.i18n',
      'ottabase.theme',
      'ottabase.ui-scale',
      'ottabase.layout-overrides',
    ];
    function staleKeys() {
      var found = [];
      try {
        for (var k = 0; k < localStorage.length; k++) {
          var key = localStorage.key(k);
          if (key && key.indexOf('ottabase.') === 0 && KEEP.indexOf(key) === -1) found.push(key);
        }
      } catch (e) { /* storage may be blocked */ }
      return found;
    }
    var cacheNotice = document.getElementById('cache-notice');
    var cacheMark = document.getElementById('cache-mark');
    var cacheTitle = document.getElementById('cache-title');
    var cacheLede = document.getElementById('cache-lede');
    var clearCacheBtn = document.getElementById('btn-clear-cache');
    var cacheResult = document.getElementById('cache-result');
    if (staleKeys().length > 0) cacheNotice.classList.remove('is-hidden');
    clearCacheBtn.addEventListener('click', function () {
      // Report the outcome in place, and change the intent with it: a warning
      // that still looks like a warning after you have fixed it reads as failed.
      var removed = 0;
      try {
        staleKeys().forEach(function (key) {
          localStorage.removeItem(key);
          removed++;
        });
      } catch (e) {
        cacheNotice.className = 'alert alert-danger';
        cacheMark.textContent = '\\u2715';
        cacheTitle.textContent = 'Could not clear browser storage';
        cacheLede.classList.add('is-hidden');
        cacheResult.textContent = 'Clear this site\\u2019s data in your browser settings, then reload this page.';
        return;
      }
      cacheNotice.className = 'alert alert-success';
      cacheMark.textContent = '\\u2713';
      cacheTitle.textContent = 'Browser cache cleared';
      cacheLede.classList.add('is-hidden');
      clearCacheBtn.classList.add('is-hidden');
      cacheResult.textContent = 'Removed ' + removed + ' saved item' + (removed === 1 ? '' : 's') + '. Setup can continue.';
    });

    // ── Networking ────────────────────────────────────────
    // Always inspects res.ok: a 401 or 500 body is not a success payload.
    function api(path, options) {
      options = options || {};
      var headers = options.headers || {};
      var token = (tokenInput.value || '').trim();
      if (token) headers['X-Bootstrap-Secret'] = token;
      options.headers = headers;
      options.credentials = 'include';
      return fetch(path, options).catch(function () {
        throw new Error('The worker did not answer. Check that it is still running, then try again.');
      }).then(function (res) {
        return res.text().then(function (text) {
          var body = null;
          try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
          if (!res.ok || (body && body.success === false)) {
            // handleInit's failure body carries a "message" field and no "error"
            // key, so without this an autoInit failure shows only its bare code.
            var message = (body && (body.error || body.message || body.code)) || 'Request failed (' + res.status + ')';
            var err = new Error(message);
            err.status = res.status;
            err.body = body;
            throw err;
          }
          return body || {};
        });
      });
    }

    function isAuthError(err) {
      return err && (err.status === 401 || err.status === 403);
    }

    function flagToken(message) {
      tokenError.textContent = message;
      tokenInput.setAttribute('aria-invalid', 'true');
      tokenInput.focus();
      tokenInput.scrollIntoView({ block: 'center' });
    }

    /** One place for "wrong token": the step says it, and the field above is where to fix it. */
    function refuseToken(step) {
      showAlert(step, 'That setup token was not accepted', 'It has to match BOOTSTRAP_OWNER_SECRET in your worker environment. Correct it in the field at the top, then try again.');
      flagToken('This does not match BOOTSTRAP_OWNER_SECRET.');
    }

    tokenInput.addEventListener('input', function () {
      tokenError.textContent = '';
      tokenInput.removeAttribute('aria-invalid');
    });

    // ── Output ────────────────────────────────────────────
    function log(areaId, message, tone) {
      obLine(document.getElementById(areaId), message, tone);
    }

    function showAlert(step, title, detail) {
      var box = document.getElementById('alert-' + step);
      box.innerHTML = '';
      var mark = document.createElement('span');
      mark.className = 'alert-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '\\u2715';
      var heading = document.createElement('span');
      heading.className = 'alert-title';
      heading.textContent = title;
      box.appendChild(mark);
      box.appendChild(heading);
      if (detail) {
        var body = document.createElement('div');
        body.className = 'alert-body';
        body.textContent = detail;
        box.appendChild(body);
      }
      box.classList.remove('is-hidden');
    }

    function clearAlert(step) {
      var box = document.getElementById('alert-' + step);
      box.innerHTML = '';
      box.classList.add('is-hidden');
    }

    var setBusy = obBusy;

    /** The next stretch of the line pulses while a request is really in flight. */
    function reaching(step) {
      if (step === null) { figure.removeAttribute('data-busy'); return; }
      var from = step > 0 ? STOPS[step - 1] : 0;
      var next = document.getElementById('line-next');
      next.style.strokeDasharray = (STOPS[step] - from) + ' 2';
      next.style.strokeDashoffset = String(-from);
      figure.setAttribute('data-busy', 'true');
    }

    // ── Step navigation ───────────────────────────────────
    function reachable(step) {
      if (step === 0) return true;
      return done[step - 1] === true;
    }

    function paintRail() {
      for (var s = 0; s < STEPS; s++) {
        var button = railButtons[s];
        var marker = document.getElementById('marker-' + s);
        button.classList.toggle('is-done', done[s]);
        button.classList.toggle('is-current', s === current);
        if (s === current) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        button.disabled = !reachable(s);
        marker.textContent = button.classList.contains('is-error') ? '!' : done[s] ? '\\u2713' : String(s + 1);
      }
      // As far as the steps finished in order, and no further. A step that finished with errors
      // holds the line halfway to it until a clean run, even if the reader went on without one.
      var drawn = 0;
      for (var d = 0; d < STEPS && done[d]; d++) {
        if (railButtons[d].classList.contains('is-error')) {
          drawn += (STOPS[d] - drawn) / 2;
          break;
        }
        drawn = STOPS[d];
      }
      figure.style.setProperty('--drawn', String(drawn));
      if (drawn > 0) figure.removeAttribute('data-empty');
      else figure.setAttribute('data-empty', 'true');
      noteCount.textContent = 'Step ' + (current + 1) + ' of ' + STEPS;
      noteTitle.textContent = STEP_NAMES[current];
      noteText.textContent = STEP_NOTES[current];
    }

    function goTo(step, focusHeading) {
      if (finished) return;
      current = step;
      for (var s = 0; s < STEPS; s++) {
        document.getElementById('panel-' + s).classList.toggle('is-hidden', s !== step);
      }
      document.getElementById('panel-done').classList.add('is-hidden');
      paintRail();
      announcer.textContent = 'Step ' + (step + 1) + ' of ' + STEPS + ': ' + STEP_NAMES[step];
      if (focusHeading !== false) document.getElementById('head-' + step).focus();
      if (step === 3) runChecks();
    }

    function markDone(step) {
      done[step] = true;
      var next = document.getElementById('next-' + step);
      if (next) {
        // Set whole, not added to: after errors this button said "Continue anyway" in outline.
        next.disabled = false;
        next.textContent = NEXT_LABELS[step];
        next.className = 'btn btn-primary';
        // One primary button at a time: the step's own steps back once it has been done.
        ACTIONS[step].classList.remove('btn-primary');
        ACTIONS[step].classList.add('btn-outline');
      }
      railButtons[step].classList.remove('is-error');
      paintRail();
    }

    function markError(step) {
      railButtons[step].classList.add('is-error');
      paintRail();
    }

    var ACTIONS = ['btn-init', 'btn-seed', 'btn-owner', 'btn-finalize'].map(function (id) {
      return document.getElementById(id);
    });

    railButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var target = Number(button.getAttribute('data-step'));
        if (reachable(target)) goTo(target);
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-goto]'), function (button) {
      button.addEventListener('click', function () {
        goTo(Number(button.getAttribute('data-goto')));
      });
    });

    for (i = 0; i < STEPS - 1; i++) {
      (function (from) {
        var next = document.getElementById('next-' + from);
        if (next) next.addEventListener('click', function () { goTo(from + 1); });
      })(i);
    }

    // ── Step 0: database ──────────────────────────────────
    var btnInit = document.getElementById('btn-init');
    btnInit.addEventListener('click', function () {
      clearAlert(0);
      setBusy(btnInit, true, 'Creating tables');
      reaching(0);
      log('log-init', 'Creating tables and running migrations', 'info');

      api('/__bootstrap__/api/init', { method: 'POST' })
        .then(function (data) {
          reaching(null);
          var kv = data.kvCleared;
          if (kv) {
            if (kv.skipped) log('log-init', 'No KV namespace, so there was no cache to clear.', '');
            else log('log-init', 'Cleared ' + kv.deleted + (kv.deleted === 1 ? ' cached key.' : ' cached keys.'), 'ok');
          }
          var auto = data.autoInit;
          if (auto) {
            if (auto.tablesCreated && auto.tablesCreated.length) log('log-init', 'Created ' + auto.tablesCreated.length + (auto.tablesCreated.length === 1 ? ' table: ' : ' tables: ') + auto.tablesCreated.join(', '), 'ok');
            if (auto.tablesSkipped && auto.tablesSkipped.length) log('log-init', 'Already present: ' + auto.tablesSkipped.join(', '), '');
            if (auto.columnsAdded && auto.columnsAdded.length) log('log-init', 'Added columns: ' + auto.columnsAdded.join(', '), 'ok');
            if (auto.columnsRenamed && auto.columnsRenamed.length) log('log-init', 'Renamed columns: ' + auto.columnsRenamed.join(', '), 'ok');
            if (auto.columnsDropped && auto.columnsDropped.length) log('log-init', 'Deleted columns: ' + auto.columnsDropped.join(', '), 'ok');
            if (auto.customMigrationsRun && auto.customMigrationsRun.length) log('log-init', 'Ran migrations: ' + auto.customMigrationsRun.join(', '), 'ok');
            if (auto.columnsKept && auto.columnsKept.length) log('log-init', 'Kept columns the code no longer has: ' + auto.columnsKept.join(', '), '');
            if (auto.columnsBlocked && auto.columnsBlocked.length) log('log-init', 'Missing columns, not added because they are NOT NULL without a default: ' + auto.columnsBlocked.join(', '), 'err');
            if (auto.columnsRefusing && auto.columnsRefusing.length) log('log-init', 'New rows are refused, because these old columns must have a value: ' + auto.columnsRefusing.join(', '), 'err');
            if (auto.failures && auto.failures.length) auto.failures.forEach(function (msg) { log('log-init', 'Warning: ' + msg, 'err'); });
          }
          var sql = data.sqlMigrations;
          if (sql) {
            if (sql.executed && sql.executed.length) log('log-init', 'Core SQL migrations: ' + sql.executed.join(', '), 'ok');
            if (sql.skipped && sql.skipped.length) log('log-init', 'Already applied: ' + sql.skipped.join(', '), '');
            if (sql.errors && sql.errors.length) sql.errors.forEach(function (msg) { log('log-init', msg, 'err'); });
          }
          // handleInit returns 200 even when individual migrations failed, so
          // never claim the schema is ready over the top of red output.
          var problems = ((sql && sql.errors) || []).length + ((auto && auto.failures) || []).length + ((auto && auto.columnsBlocked) || []).length + ((auto && auto.columnsRefusing) || []).length;
          if (problems > 0) {
            showAlert(
              0,
              'Migrations finished with ' + problems + ' error' + (problems === 1 ? '' : 's'),
              'Some tables or columns may be missing, or a table may refuse new rows. The lines in red below say which ones. Fix the cause and run it again: whatever already exists is left alone.'
            );
            setBusy(btnInit, false, 'Run again');
            // The next step opens, but this one stays flagged and the line stops short of it:
            // it did not finish, so it must not look as if it had.
            var anyway = document.getElementById('next-0');
            anyway.textContent = 'Continue anyway';
            anyway.className = 'btn btn-outline';
            anyway.disabled = false;
            done[0] = true;
            markError(0);
            return;
          }
          log('log-init', 'Database ready.', 'ok');
          setBusy(btnInit, false, 'Tables created');
          btnInit.classList.add('is-hidden');
          markDone(0);
          document.getElementById('next-0').focus();
        })
        .catch(function (err) {
          reaching(null);
          if (isAuthError(err)) refuseToken(0);
          else {
            showAlert(0, 'The tables were not all created', err.message + ' Fix that and try again: whatever already exists is left alone.');
          }
          log('log-init', err.message, 'err');
          setBusy(btnInit, false, 'Try again');
          markError(0);
        });
    });

    // ── Step 1: roles ─────────────────────────────────────
    var btnSeed = document.getElementById('btn-seed');
    btnSeed.addEventListener('click', function () {
      clearAlert(1);
      setBusy(btnSeed, true, 'Creating roles');
      reaching(1);
      log('log-seed', 'Creating roles and permissions', 'info');

      api('/__bootstrap__/api/seed', { method: 'POST' })
        .then(function (data) {
          reaching(null);
          if (data.roles) {
            if (data.roles.created && data.roles.created.length) log('log-seed', 'Created or repaired: ' + data.roles.created.join(', '), 'ok');
            else log('log-seed', 'Every built-in role is already right.', 'ok');
            if (data.roles.existing && data.roles.existing.length) log('log-seed', 'Already there: ' + data.roles.existing.join(', '), '');
          }
          log('log-seed', 'Roles and permissions ready.', 'ok');
          setBusy(btnSeed, false, 'Roles created');
          btnSeed.classList.add('is-hidden');
          markDone(1);
          document.getElementById('next-1').focus();
        })
        .catch(function (err) {
          reaching(null);
          if (isAuthError(err)) refuseToken(1);
          else showAlert(1, 'The roles were not created', err.message + ' It is safe to try again.');
          log('log-seed', err.message, 'err');
          setBusy(btnSeed, false, 'Try again');
          markError(1);
        });
    });

    // ── Step 2: owner ─────────────────────────────────────
    var ownerForm = document.getElementById('owner-form');
    var btnOwner = document.getElementById('btn-owner');
    var nameInput = document.getElementById('owner-name');
    var emailInput = document.getElementById('owner-email');
    var passInput = document.getElementById('owner-password');
    var emailError = document.getElementById('owner-email-error');
    var passError = document.getElementById('owner-password-error');

    // Mirrors the server-side rule in worker/bootstrap/routes.ts (handleCreateOwner).
    var RULES = {
      len: function (value) { return value.length >= 8; },
      upper: function (value) { return /[A-Z]/.test(value); },
      special: function (value) { return /[!@#$%^&*(),.?":{}|<>]/.test(value); },
    };

    function paintRequirements() {
      var value = passInput.value || '';
      var allMet = true;
      Array.prototype.forEach.call(document.querySelectorAll('#pw-reqs .req'), function (item) {
        var met = RULES[item.getAttribute('data-req')](value);
        item.setAttribute('data-met', met ? 'true' : 'false');
        item.querySelector('.req-mark').textContent = met ? '\\u2713' : '\\u25CB';
        if (!met) allMet = false;
      });
      return allMet;
    }
    passInput.addEventListener('input', paintRequirements);

    ownerForm.addEventListener('submit', function (event) {
      event.preventDefault();
      clearAlert(2);
      emailError.textContent = '';
      passError.textContent = '';
      emailInput.removeAttribute('aria-invalid');
      passInput.removeAttribute('aria-invalid');

      var email = (emailInput.value || '').trim();
      var password = passInput.value || '';
      var name = (nameInput.value || '').trim();

      if (!email || email.indexOf('@') < 1) {
        emailError.textContent = 'Enter an email address, like you@example.com.';
        emailInput.setAttribute('aria-invalid', 'true');
        emailInput.focus();
        return;
      }
      if (!paintRequirements()) {
        passError.textContent = 'The password still needs what is not ticked above.';
        passInput.setAttribute('aria-invalid', 'true');
        passInput.focus();
        return;
      }

      setBusy(btnOwner, true, 'Creating account');
      reaching(2);
      log('log-owner', 'Creating the platform owner: ' + email, 'info');

      // A stale client session would be adopted by the app right after this
      // account is created, so clear it first. staleKeys() honours KEEP, which
      // preserves harmless UI preferences: wiping ottabase.theme here would
      // throw away the scheme the operator just picked in the masthead.
      try {
        staleKeys().forEach(function (key) { localStorage.removeItem(key); });
      } catch (e) { /* storage may be blocked */ }

      api('/__bootstrap__/api/create-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: password, name: name }),
      })
        .then(function (data) {
          reaching(null);
          ownerEmail = data.user.email;
          log('log-owner', 'Created ' + data.user.email + ' with the ' + data.user.role + ' role.', 'ok');
          // Keep the raw id in the output: an operator needs it to look the
          // row up in D1 when checking tenant scoping.
          if (data.organizationId) log('log-owner', 'Personal workspace created: ' + data.organizationId, 'ok');
          setBusy(btnOwner, false, 'Account created');
          btnOwner.classList.add('is-hidden');
          document.getElementById('pw-reveal').disabled = true;
          nameInput.disabled = true;
          emailInput.disabled = true;
          passInput.disabled = true;
          markDone(2);
          document.getElementById('next-2').focus();
        })
        .catch(function (err) {
          reaching(null);
          var fieldErrors = err.body && err.body.errors;
          if (fieldErrors) {
            if (fieldErrors.email) { emailError.textContent = fieldErrors.email; emailInput.setAttribute('aria-invalid', 'true'); }
            if (fieldErrors.password) { passError.textContent = fieldErrors.password; passInput.setAttribute('aria-invalid', 'true'); }
          } else if (isAuthError(err)) {
            refuseToken(2);
          } else if (err.status === 409) {
            showAlert(2, 'There is already an account here', 'This step only makes the very first one. To make an existing account an owner, open /__bootstrap__/promote-owner.');
          } else {
            showAlert(2, 'The account was not created', err.message);
          }
          log('log-owner', err.message, 'err');
          setBusy(btnOwner, false, 'Try again');
          markError(2);
        });
    });

    // ── Step 3: pre-flight and launch ─────────────────────
    var btnFinalize = document.getElementById('btn-finalize');
    var checksEl = document.getElementById('checks');
    var lastStatus = null;

    function checkRow(tone, label) {
      var glyph = tone === 'pass' ? '\\u2713' : tone === 'warn' ? '!' : '\\u2715';
      var word = tone === 'pass' ? 'Passed' : tone === 'warn' ? 'Warning' : 'Failed';
      var row = document.createElement('div');
      row.className = 'check check-' + tone;
      var mark = document.createElement('span');
      mark.className = 'check-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = glyph;
      var sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = word + ': ';
      var text = document.createElement('span');
      text.className = 'check-text';
      text.textContent = label;
      row.appendChild(mark);
      var wrap = document.createElement('span');
      wrap.appendChild(sr);
      wrap.appendChild(text);
      row.appendChild(wrap);
      return row;
    }

    function runChecks() {
      checksEl.innerHTML = '';
      var loading = document.createElement('div');
      loading.className = 'checks-loading';
      loading.appendChild(obSpinner());
      loading.appendChild(document.createTextNode('Looking at what is there'));
      checksEl.appendChild(loading);

      api('/__bootstrap__/api/status')
        .then(function (data) {
          lastStatus = data;
          // A READY, non-development platform gets a deliberately minimal status
          // payload (see handleStatus), so there are no counts to report on.
          if (!data.database) {
            checksEl.innerHTML = '';
            checksEl.appendChild(checkRow('pass', 'This platform is already set up, so there is nothing left to check.'));
            btnFinalize.disabled = true;
            return;
          }
          var db = data.database || {};
          var env = data.envConfig || {};
          var bindings = data.bindings || {};
          checksEl.innerHTML = '';
          checksEl.appendChild(checkRow(db.tableCount > 5 ? 'pass' : 'fail', db.tableCount + ' tables created'));
          checksEl.appendChild(checkRow(db.roleCount >= 5 ? 'pass' : 'fail', db.roleCount + ' roles created'));
          checksEl.appendChild(checkRow(db.userCount > 0 ? 'pass' : 'fail', db.userCount + (db.userCount === 1 ? ' account' : ' accounts')));
          checksEl.appendChild(checkRow(bindings.d1 ? 'pass' : 'fail', 'D1 database connected'));
          checksEl.appendChild(checkRow(bindings.kv ? 'pass' : 'warn', bindings.kv ? 'KV namespace connected' : 'No KV namespace: sessions and setup state are read from the database every time'));
          checksEl.appendChild(checkRow(env.authSecret ? 'pass' : 'warn', env.authSecret ? 'AUTH_SECRET is set' : 'AUTH_SECRET is not set: do that before real people sign in'));
          checksEl.appendChild(checkRow(env.emailProvider ? 'pass' : 'warn', env.emailProvider ? 'A mail provider is set' : 'No mail provider: sign-in links and password resets cannot be sent yet'));
          btnFinalize.disabled = !(db.tableCount > 0 && db.userCount > 0 && db.roleCount > 0);
        })
        .catch(function (err) {
          checksEl.innerHTML = '';
          checksEl.appendChild(checkRow('fail', 'The status could not be read. ' + err.message));
          if (isAuthError(err)) flagToken('This does not match BOOTSTRAP_OWNER_SECRET.');
        });
    }

    btnFinalize.addEventListener('click', function () {
      clearAlert(3);
      setBusy(btnFinalize, true, 'Launching');
      reaching(3);
      log('log-finalize', 'Checking once more, then opening the doors', 'info');

      api('/__bootstrap__/api/finalize', { method: 'POST' })
        .then(function (data) {
          reaching(null);
          log('log-finalize', 'The platform is READY.', 'ok');
          finish(data.summary);
        })
        .catch(function (err) {
          reaching(null);
          if (isAuthError(err)) refuseToken(3);
          else showAlert(3, 'It did not launch', err.message);
          // handleFinalize names the tables it could not find, so say which ones.
          // log() writes via textContent, so table names cannot inject markup.
          if (err.body && err.body.missing && err.body.missing.length) {
            log('log-finalize', 'Missing tables: ' + err.body.missing.join(', '), 'err');
          }
          log('log-finalize', err.message, 'err');
          setBusy(btnFinalize, false, 'Try again');
          markError(3);
        });
    });

    // ── Completion ────────────────────────────────────────
    function stat(value, label) {
      var box = document.createElement('div');
      box.className = 'stat';
      var v = document.createElement('div');
      v.className = 'stat-value';
      v.textContent = value;
      var l = document.createElement('div');
      l.className = 'stat-label';
      l.textContent = label;
      box.appendChild(v);
      box.appendChild(l);
      return box;
    }

    function finish(summary) {
      for (var s = 0; s < STEPS; s++) {
        done[s] = true;
        railButtons[s].classList.remove('is-error');
        document.getElementById('panel-' + s).classList.add('is-hidden');
      }
      current = STEPS - 1;
      paintRail();
      // Seal the flow: the panels stay in the DOM (every handler resolved its
      // elements at start-up) but nothing can navigate back to a live action.
      finished = true;
      for (var r = 0; r < STEPS; r++) {
        railButtons[r].disabled = true;
        railButtons[r].classList.remove('is-current');
        railButtons[r].removeAttribute('aria-current');
      }
      noteCount.textContent = 'All four steps';
      noteTitle.textContent = 'Finished';
      noteText.textContent = 'Setup has locked itself behind you.';
      document.getElementById('wizard-head').classList.add('is-hidden');
      document.getElementById('token-card').classList.add('is-hidden');

      var stats = document.getElementById('done-stats');
      stats.innerHTML = '';
      var source = summary || (lastStatus && lastStatus.database) || null;
      if (source) {
        stats.appendChild(stat(String(source.tables !== undefined ? source.tables : source.tableCount), 'tables'));
        stats.appendChild(stat(String(source.roles !== undefined ? source.roles : source.roleCount), 'roles'));
        if (ownerEmail) stats.appendChild(stat(ownerEmail, 'platform owner'));
      }

      var chip = document.getElementById('state-chip');
      chip.className = 'chip chip-ready';
      chip.lastChild.textContent = 'Running';

      var panel = document.getElementById('panel-done');
      panel.classList.remove('is-hidden');
      announcer.textContent = 'Setup complete. The platform is running.';
      document.getElementById('head-done').focus();
    }

    var ALREADY = 'It was set up before you came. Sign in with your owner account to carry on.';

    // ── Resume ────────────────────────────────────────────
    // A reload should land on the first step that still has work, not step one.
    function resume() {
      api('/__bootstrap__/api/status')
        .then(function (data) {
          lastStatus = data;
          if (data.state === 'READY') {
            document.getElementById('done-lede').textContent = ALREADY;
            finish(null);
            return;
          }
          var db = data.database || {};
          var env = data.envConfig || {};
          if (env.bootstrapOwnerSecret === false) {
            document.getElementById('token-card').classList.add('is-open');
            tokenHint.textContent = 'No setup token is set in this environment, so none is needed. Set BOOTSTRAP_OWNER_SECRET before you deploy, or anyone who finds this page could run it.';
          }
          if (db.tableCount > 5) markDone(0);
          if (db.roleCount >= 5) markDone(1);
          if (db.userCount > 0) markDone(2);
          var first = done.indexOf(false);
          goTo(first === -1 ? STEPS - 1 : first, false);
        })
        .catch(function (err) {
          if (isAuthError(err)) {
            tokenHint.textContent = 'Setup asks for the token here. Enter it to go on.';
            tokenInput.focus();
          }
          paintRail();
        });
    }

    paintRail();
    ${isReady ? 'finish(null); document.getElementById("done-lede").textContent = ALREADY;' : 'resume();'}
  })();
  </script>
`,
    );
}

// ============================================================
// Maintenance page: panic mode
// ============================================================

export function renderMaintenancePage(state: PlatformStateResult): string {
    return baseLayout(
        'Database unreachable',
        chipHtml('Not answering', 'danger'),
        { drawn: 0.6, busy: true, title: 'Reaching for the database', note: 'It answered a moment ago.' },
        `  <div class="page-head">
    <h1>The database is not answering</h1>
    <p class="lede">Nothing is written while this page shows. Most of the time the database comes back on its own.</p>
  </div>
  <div class="block">
    <div class="alert alert-danger">
      <span class="alert-mark" aria-hidden="true">&#10005;</span>
      <span class="alert-title">What the platform saw</span>
      <div class="alert-body">${escapeHtml(state.reason)}</div>
    </div>
    <p class="prose">This page looks again every 15 seconds<span id="countdown" aria-hidden="true"></span>. If it goes on for more than a few minutes, look at your database in the Cloudflare dashboard.</p>
    <div class="btn-row">
      <button type="button" class="btn btn-primary" id="btn-now">Look again now</button>
      <button type="button" class="btn btn-ghost" id="btn-stop">Stop looking</button>
    </div>
  </div>
  <script>
    (function () {
      // WCAG 2.2.1: an automatic refresh must be stoppable. The countdown is
      // aria-hidden so it does not announce once a second; the sentence above
      // carries the meaning.
      var left = 15;
      var figure = document.getElementById('figure');
      var next = document.getElementById('line-next');
      next.style.strokeDasharray = '0.4 2';
      next.style.strokeDashoffset = '-0.6';
      var countdown = document.getElementById('countdown');
      var stop = document.getElementById('btn-stop');
      var now = document.getElementById('btn-now');
      var timer = setInterval(function () {
        left--;
        if (left <= 0) { clearInterval(timer); location.reload(); return; }
        countdown.textContent = ', next in ' + left;
      }, 1000);
      countdown.textContent = ', next in ' + left;
      stop.addEventListener('click', function () {
        clearInterval(timer);
        figure.removeAttribute('data-busy');
        countdown.textContent = '';
        stop.disabled = true;
        stop.textContent = 'Stopped looking';
      });
      now.addEventListener('click', function () { location.reload(); });
    })();
  </script>
`,
    );
}

// ============================================================
// Locked page: ENV override
// ============================================================

export function renderLockedPage(_state: PlatformStateResult): string {
    return baseLayout(
        'Locked',
        chipHtml('Locked', 'warn'),
        { drawn: 0, title: 'Held', note: 'By an environment variable, not by a fault.' },
        `  <div class="page-head">
    <h1>This platform is locked</h1>
    <p class="lede">Someone stopped it on purpose. No page opens until they take the lock off.</p>
  </div>
  <div class="block">
    <div class="block-head">
      <h2>To open it again</h2>
      <p class="prose"><code>OTTABASE_LOCKED</code> is set. Remove it in <code>wrangler.jsonc</code> or in the Cloudflare dashboard, then redeploy. The health check keeps answering all the while.</p>
    </div>
    <code class="code"><span class="dim">// wrangler.jsonc: remove the line, or set it to "false"</span>
"OTTABASE_LOCKED": "false"</code>
  </div>
`,
    );
}

// ============================================================
// Lockdown page: the KILLSWITCH_LOCKDOWN variable (worker/lib/killswitch.ts)
// ============================================================
//
// Every visitor of the app sees this one, not only the operator. So it says nothing about how it is
// done, and it carries neither Ottabase's name nor its mark: the app is called something else.

export function renderLockdownPage(): string {
    return baseLayout(
        'Closed for now',
        chipHtml('Closed', 'warn'),
        { drawn: 0, title: 'Closed for now', note: 'By the people who run it.' },
        `  <div class="page-head">
    <h1>This site is closed for now</h1>
    <p class="lede">The people who run it have shut every page on purpose. It is nothing you did, and there is nothing you need to do.</p>
  </div>
  <div class="block">
    <p class="prose">Come back a little later. If it is urgent, write to them the way you usually do.</p>
    <div class="btn-row"><a class="btn btn-primary" href="">Try this page again</a></div>
  </div>
`,
        '',
    );
}

// ============================================================
// Unauthorized page: no valid setup token outside a dev environment
// ============================================================
//
// Deliberately says nothing about bindings, environment variables or platform
// state: an anonymous visitor learns only that a token is required.

export function renderUnauthorizedPage(): string {
    return baseLayout(
        'Setup token required',
        chipHtml('Token needed'),
        { drawn: 0, title: 'For the person who deployed it', note: 'Nobody else needs this page.' },
        `  <div class="page-head">
    <h1>This page needs a setup token</h1>
    <p class="lede">It is the secret you chose when you deployed.</p>
  </div>
  <div class="block">
    <div class="block-head">
      <h2>Add it to the address</h2>
      <p class="prose">Put your <code>BOOTSTRAP_OWNER_SECRET</code> in the <code>secret</code> parameter, or send it as an <code>X-Bootstrap-Secret</code> header.</p>
    </div>
    <code class="code">https://your-app.example.com/__bootstrap__?secret=<span class="dim">YOUR_SECRET</span></code>
    <p class="hint">Never set one? Add the variable to your worker and redeploy. Repeated wrong guesses from one address are slowed down.</p>
  </div>
`,
    );
}

// ============================================================
// Bindings error page
// ============================================================

export function renderBindingsErrorPage(state: PlatformStateResult): string {
    const missing = Object.entries(state.bindings)
        .filter(([name, ok]) => !ok && REQUIRED_BINDINGS.includes(name))
        .map(([name]) => name);
    const optional = Object.entries(state.bindings)
        .filter(([name, ok]) => !ok && !REQUIRED_BINDINGS.includes(name))
        .map(([name]) => name);

    return baseLayout(
        'Connect a database',
        chipHtml('Not connected', 'danger'),
        { drawn: 0, title: 'Before the first step', note: 'The line needs somewhere to start.' },
        `  <div class="page-head">
    <h1>${BRAND} has no database yet</h1>
    <p class="lede">The worker runs, but it has nowhere to keep anything. Connect a D1 database and it can start.</p>
  </div>
  <div class="block">
    <div>
      <h3>Required</h3>
      <div class="bindings">
        ${
            missing.length
                ? missing.map((b) => bindingRow(b, false)).join('\n        ')
                : `<div class="binding binding-ok"><span class="binding-icon" aria-hidden="true">${icon('database')}</span><span class="binding-text"><span class="binding-head"><span class="binding-name">Everything required is connected</span></span></span></div>`
        }
      </div>
    </div>
    ${
        optional.length
            ? `<div>
      <h3>Recommended</h3>
      <div class="bindings">
        ${optional.map((b) => bindingRow(b, false)).join('\n        ')}
      </div>
    </div>`
            : ''
    }
  </div>
  <div class="block">
    <div class="block-head">
      <h2>Connect it</h2>
      <p class="prose">Create the resources, put their ids in <code>wrangler.jsonc</code>, and redeploy.</p>
    </div>
    <code class="code"><span class="dim"># in your terminal</span>
wrangler d1 create ottabase-db
wrangler kv namespace create OBCF_KV</code>
    <code class="code"><span class="dim">// in wrangler.jsonc</span>
"d1_databases": [{
  "binding": "OBCF_D1",
  "database_name": "ottabase-db",
  "database_id": "<span class="dim">YOUR_ID</span>"
}],
"kv_namespaces": [{
  "binding": "OBCF_KV",
  "id": "<span class="dim">YOUR_ID</span>"
}]</code>
    <!-- interceptIfNotReady re-probes the bindings on every request, so a
         plain link is a working re-check with no script. -->
    <div class="btn-row"><a class="btn btn-primary" href="/">Look again</a></div>
  </div>
`,
    );
}

// ============================================================
// Helpers
// ============================================================

/**
 * What each Cloudflare binding is, in plain language AND in the exact identifier
 * you put in wrangler.jsonc. Someone meeting Cloudflare for the first time reads
 * the name and the sentence; someone who knows it reads the code and the product.
 * Neither audience has to translate for the other.
 */
interface BindingMeta {
    /** Plain-language name for what this thing does */
    name: string;
    /** The binding identifier as written in wrangler.jsonc */
    id: string;
    /** The Cloudflare product behind it */
    product: string;
    /** One line on why the platform wants it */
    desc: string;
    icon: string;
}

const BINDING_META: Record<string, BindingMeta> = {
    d1: {
        name: 'Database',
        id: 'OBCF_D1',
        product: 'D1',
        desc: 'Holds your accounts, roles and content. Nothing works without it.',
        icon: 'database',
    },
    kv: {
        name: 'Cache and sessions',
        id: 'OBCF_KV',
        product: 'KV',
        desc: 'Keeps people signed in and remembers that setup is finished.',
        icon: 'zap',
    },
    r2: {
        name: 'Public files',
        id: 'OBCF_R2',
        product: 'R2',
        desc: 'Stores public uploads: avatars, the media library, brand assets.',
        icon: 'hard-drive',
    },
    r2Private: {
        name: 'Private files',
        id: 'OBCF_R2_PRIVATE',
        product: 'R2',
        desc: 'Stores files only their organization or uploader may open.',
        icon: 'hard-drive',
    },
    r2Vault: {
        name: 'Backups',
        id: 'OBCF_R2_VAULT',
        product: 'R2',
        desc: 'Holds Vault backups of the database and both file buckets.',
        icon: 'hard-drive',
    },
    queue: {
        name: 'Background jobs',
        id: 'OBCF_QUEUE',
        product: 'Queue',
        desc: 'Runs slow work later, like sending email.',
        icon: 'inbox',
    },
    assets: {
        name: 'Static files',
        id: 'OBCF_ASSETS',
        product: 'Assets',
        desc: 'Serves the built front-end to browsers.',
        icon: 'file-code',
    },
};

/** Bindings without which the platform cannot run. Everything else degrades gracefully. */
const REQUIRED_BINDINGS = ['d1'];

/** One binding row: icon, plain name, identifier, description and status. */
function bindingRow(key: string, ok: boolean): string {
    const meta = BINDING_META[key];
    if (!meta) return '';
    const required = REQUIRED_BINDINGS.includes(key);
    const cls = ok ? 'binding-ok' : required ? 'binding-missing' : 'binding-optional';
    const status = ok ? 'Connected' : required ? 'Required' : 'Not set';
    return `<div class="binding ${cls}">
              <span class="binding-icon" aria-hidden="true">${icon(meta.icon)}</span>
              <span class="binding-text">
                <span class="binding-head"><span class="binding-name">${escapeHtml(meta.name)}</span><code>${escapeHtml(meta.id)}</code><span class="binding-product">${escapeHtml(meta.product)}</span></span>
                <span class="binding-desc">${escapeHtml(meta.desc)}</span>
              </span>
              <span class="binding-status"><span class="dot" aria-hidden="true"></span>${status}</span>
            </div>`;
}

function escapeHtml(str: string): string {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
