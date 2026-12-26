# Design System v1

One set of tokens, components, words and navigation for every Ottabase surface: the admin (`otta-web`), the operator
Worker page (`otta-worker`), the `otta` command line, the bootstrap pages and the docs. The spec and the live demo are
the `ottabase.design` hub; this page is where it lives in the code.

The one rule: **green means the next step or a healthy thing. Everything else earns a tone only by needing someone. If a
person will copy it, it is mono. If a license lapses, the page stays.**

The one gesture: **a single line.** "Otta" is Malayalam for one and the mark is one unbroken stroke, so motion in the
app is that line and little else: one marker slides between the items of a list, an icon redraws its stroke when its
control is touched, and the mark draws itself while a page loads. Nothing moves on its own once it has arrived.

The line is said once and in one place. It never runs down a page, through its content or across the whole width as an
ornament: what divides is a hairline.

**Packages are neutral.** Other people's brands wear them, so a component takes the shape readers know from everywhere:
a bar beside a quote, three dots for a break, a blur over a spoiler, a band of the brand's colour on a share picture, a
soft panel with a sign for a warning, a bar that fills for a password, a badge and a bar per day on a status page. It
gets its character from the tokens. The line as a drawing, its loops and curls, belongs to Ottabase: the app's own pages
and the demos may draw it, `packages/*` may not. (A chart on its way is a grey line running through its frame: that is a
chart's own shape, not ours.) Where a package shows a picture an app might want as its own, it takes a prop with a plain
default (`EmailSent` and its `picture`). The sign-in panel, the home page's hero and the loading screen are the app's
own, so they keep the drawing; an app made with `otta new` starts with a plain spinner and the first letter of its name
(`AppMark`, `--first-mark` in `index.html`).

The front of the demos shows the packages' own components at work, as somebody would use them. Nothing is made for that
page alone: no set piece, no story of its own.

## Where it lives

| Layer              | File                                                  | What                                                                                     |
| ------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Engine defaults    | `packages/brand-engine/src/defaults.ts`               | The system as the values every theme merges on top of                                    |
| The preset         | `packages/brand-engine/src/themes/verdant.json`       | The same values as the seeded brand kit (`themePresetId: 'verdant'`)                     |
| Static fallbacks   | `packages/ui/styles/ui.css`                           | `:root` / `.dark`, the tone map (`[data-tone]`), the terminal room, the focus halo       |
| Tailwind utilities | `packages/ui-tailwind/styles/tailwind.base.css`       | `text-subtle-foreground`, `bg-success-soft`, `hover:bg-primary-hover`, `animate-page-in` |
| Components         | `packages/ui/components/ui/*`                         | The recipes, each stamping `data-slot` for theme CSS                                     |
| Status language    | `packages/ui/components/ui/status-language.ts`        | Every enum → tone, label, icon (`statusOf('license', 'grace')`)                          |
| Operator page, CLI | `apps/otta-worker/worker/lib/html.ts`, `packages/cli` | The same words, no chrome; `Done.` / `Next:` / `Failed:`                                 |

## Tokens

Colours are HSL channels (`--primary: 157 82% 26%`) so every Tailwind utility takes `/alpha`. The design system's names
map onto the engine's shadcn vocabulary:

| Design system                                | Engine token                                                                                                             | Utility                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| bg / surface                                 | `background` / `card`, `popover`, `sidebar-background`                                                                   | `bg-background`, `bg-card`                                     |
| surface-2 / surface-3                        | `muted` / `secondary`                                                                                                    | `bg-muted` (hover, table head), `bg-secondary` (pressed)       |
| border / border-strong                       | `border` / `input`                                                                                                       | `border`, `border-input`                                       |
| text, text-2, text-3, text-4                 | `foreground`, `subtle-foreground`, `muted-foreground`, `faint-foreground`                                                | `text-subtle-foreground`, `text-faint-foreground`              |
| primary, hover, active                       | `primary`, `primary-hover`, `primary-active`                                                                             | `bg-primary hover:bg-primary-hover`                            |
| accent-soft / accent / accent-border         | `accent` / `accent-foreground` / `accent-line`                                                                           | `bg-accent text-accent-foreground`                             |
| focus                                        | `ring`                                                                                                                   | the global `:focus-visible` rule                               |
| green · amber · red · blue · smoke · neutral | `success` · `warning` · `destructive` · `info` · `smoke` · `neutral`, each with `-text`, `-soft`, `-line`, `-foreground` | `bg-success-soft text-success-text border-success-line`        |
| c1 … c8, grid, axis, label                   | `chart-1` … `chart-8`, `chart-grid`, `chart-axis`, `chart-label`                                                         | `fill-chart-1`                                                 |
| term-\*                                      | the `terminal` scope                                                                                                     | `<BrandScope name="terminal">` / `data-brand-scope="terminal"` |

A kit that sets only `primary` still gets correct `primary-hover`, `primary-active`, `accent-line`, and the text ladder:
`deriveColorExtras` (resolve-core) shifts them from what the kit defines. Tones never follow the brand hue; healthy
stays green.

Type: Sora for headings (the marketing site's voice, set tight), Inter for everything read, JetBrains Mono for
everything copied. Labels are sentence case: no all-caps, no letter-spaced micro-labels. Radius: 8px menu rows, 10px
controls, 12px cards, 16px dialogs and panels, all from the one `--radius`. Elevation says what is above what: a card
has a hairline and the smallest shadow, a menu a real one, a dialog the largest; in the dark a raised surface also
catches light on its top edge.

Motion: 120ms controls, 200ms switches, 280ms for the marker, 360ms entrances. A pressed button gives a little
(`interaction.activeTransform` in the preset). When the theme flips, the new one opens as a circle from the switch where
the browser has view transitions, and every colour eases for 320ms (`.theming` on `<html>`) where it does not. All of it
goes through the duration tokens, so reduced motion turns it off.

`--header-h` is the height of the app's sticky header. Anything that sticks below it offsets by the variable, never by a
number: `top-[var(--header-h)]`, or `top-[var(--page-top)]` inside an area with a rail.

## The frame

One navigation per page, and one line across the top.

- **Header.** Public pages (home, blog, docs, demos) carry the public links. Inside an area with pages of its own the
  same place holds the trail instead, `Admin / Infrastructure / Scheduled tasks`, and the trail is the way back: a page
  draws no "Back to" link.
- **Rail.** An area (admin, demos, account, studio) brings one list of its pages. `components/SectionShell.tsx` is the
  only thing that draws it; under 1024px the same list opens from a bar under the header, so a page beside the rail
  always has at least 776px. What sticks to the top of a page sticks to `--page-top`, which counts that bar. An area is
  a pathless layout route in `router.tsx`, so the rail stays put and its marker slides while pages change.
- **Sheet.** The frame is tinted (`bg-background`); the work lies on one plain sheet (`bg-card`) with a rounded corner.
- **Sign-in pages** take the whole window (`components/auth/AuthFrame.tsx`).

On the sheet, divide with space, type and hairlines. A card is for an object of its own. A page cut into equal cards, or
a grey box inside a white one, says nothing about what matters.

| Page           | Shape                                                                                                                                                           | Look at                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| List           | Header, `StatGroup` if the numbers matter, one toolbar row, table; a row opens a `Sheet`                                                                        | `pages/admin/infrastructure/CronPage` |
| Form, settings | `PageSection split` blocks: words left, controls right                                                                                                          | `components/SettingsPage`             |
| Overview       | The headline is the answer ("Two things need you"), then what to do, the numbers, a `Directory`                                                                 | `pages/admin/AdminIndexPage`          |
| Notice         | Stands where a page would have been: gone, broken, closed to this person, or no answer. The line shows which, then what happened in plain words and the ways on | `components/PageNotice`               |
| Demo           | `Stage`: the real thing, its controls docked, its code written from the controls' state; then three short `Facts`                                               | `pages/demo/split-pane`               |
| Reading        | Type does the work: 62 to 72 characters a line, hairlines, room above                                                                                           | a blog post, the docs                 |
| Tool           | The canvas is the page; the chrome is thin and docked                                                                                                           | the editor, the cropper               |

Code, commands, JSON and logs lie in the terminal: the one dark room, the same in both themes. `CodeBlock`
(`@ottabase/ui-code-highlight`) is always in it; anything else enters with `data-brand-scope="terminal"`.

## Components

| Piece                                                         | Use                                                                                                                                                                                    |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button` variant                                              | `default` the one primary per view · `outline` secondary · `ghost` toolbars · `danger` outline in place · `destructive` solid, only inside a confirm · `loading` shows the one spinner |
| `Status domain value`                                         | A record's state from the map; `withIcon` for tight cells. `StatusChip tone` when there is no enum                                                                                     |
| `Badge`                                                       | `default` the brand chip · `secondary` a quiet tag · `outline` a neutral pill                                                                                                          |
| `Tag mono`, `EnvName`, `CountBadge`, `PremiumMark`, `LiveDot` | Metadata, an exact variable name, a count, the lock, an app answering                                                                                                                  |
| `PageHeader title description actions`                        | The page head; one description line, actions on the right                                                                                                                              |
| `useGlide` + `GlideMarker variant`                            | One marker for a list: `pill` navigation · `rail` sidebars · `line` tabs · `tile` segmented controls. It reads the current item from `aria-current` or `data-state`                    |
| `PageSection title description actions split`                 | A part of a page under a hairline; `split` puts the words left and the controls right                                                                                                  |
| `StatGroup`                                                   | `Stat`s in one strip, divided by lines instead of set in separate cards                                                                                                                |
| `SearchField`, `Pager`                                        | The two ends of a long list: the search box in its toolbar, and where you are with the way on                                                                                          |
| `SheetSteps noun previous next`                               | Inside a `Sheet` whose record came from a list: the one before and the one after, beside the cross, and J and K. A record's actions stay in the `SheetFooter`                          |
| `usePageBleed(ref)`                                           | A tool that needs the whole page, edge to edge: an editor, a database grid                                                                                                             |
| `SaveBar`                                                     | What has changed and is not saved, in words; it rises from the foot of the page with the first change                                                                                  |
| `Verdict title tone actions`                                  | A status page's answer, in one sentence under the header. Colour only when somebody must act (`bad`) or soon should (`warn`)                                                           |
| `SetupSteps` + `SetupStep`                                    | A feature that is not set up: what it will be, and the steps to it on one thread. It takes the place of the page's content                                                             |
| `LoadFailed what reason onRetry`                              | Stands where the content would be. Its request then shows no toast                                                                                                                     |
| `ChoiceTiles` + `ChoiceTile`                                  | One of several looks, chosen by its picture                                                                                                                                            |
| `IconTips`                                                    | Names every icon button from its `aria-label`; mounted once. No `title` on icon buttons                                                                                                |
| `TickLine`                                                    | A set drawn as one line of ticks, one for each thing: permissions a role covers, deliveries that failed                                                                                |
| `SkeletonRows`                                                | The rows a list is about to have, with the same frame and hairlines                                                                                                                    |
| `RollingNumber value`                                         | A figure whose digits roll to the new value. `Stat` uses it                                                                                                                            |
| `Table` with `TableRow interactive`                           | A row that opens something: a stroke is drawn down its edge under the pointer. `Item` as a link does the same                                                                          |
| `Kbd live="Escape"`                                           | A key cap that goes down when the real key does                                                                                                                                        |
| `Card interactive`                                            | A card that is itself a link or a button: it rises one step under the pointer. No other card moves                                                                                     |
| `draw-in` (a class on an icon)                                | It draws itself once, when it appears: a check, a copied mark                                                                                                                          |
| `draw-line` (a class on an icon)                              | The icon redraws its stroke when the link or button around it is touched                                                                                                               |
| `Stat label value unit foot tone`                             | Numbers before narrative; an `onClick` makes it a filter tile with `pressed`                                                                                                           |
| `Alert variant`                                               | `info` · `success` · `warning` · `destructive` · `smoke`: soft fill, hairline, tone icon                                                                                               |
| `Empty tone variant`                                          | Five kinds, one shape; `plain` inside a card, `dashed` on its own                                                                                                                      |
| `Tabs` / `TabsList variant="segmented"`                       | Underline tabs for saved views with counts; the track for ranges and views. The marker slides to the one you pick                                                                      |
| `Table`                                                       | Sticky head on the subtle fill, 44px rows, hover, `data-state="selected"`                                                                                                              |
| `Card`, `Dialog`, `Sheet`, `DropdownMenu`                     | Surface + hairline; dialogs 16px corners; a drawer up to 560px that floats off the edge, for records; `DropdownMenuItem variant="destructive"`                                         |
| `LineChart`, `BarChart`, `DonutChart`… (`@ottabase/charts`)   | The chart spec applied: 2px lines, square bars with 2px gaps, recessive grid, one y-axis, slots in order, tones for status. `Sparkline` + `Delta` go in a `Stat` foot                  |

Every piece stamps `data-slot`; a theme restyles it through `[data-slot=…]` CSS (Tier 1) or replaces the DOM through
`BrandComponentsProvider` (Tier 2). Nothing below a component names a hex.

## Pages of the same kind

Two lists are built alike, and so are two forms. Whoever adds a page takes these as they are:

- **A list**: search left, 288px wide; filters next to it as a segmented track; the count at the right end; the table
  under it. Columns say "State", not "Status".
- **Creating**: "New X" opens it, "Create X" makes it, "Save changes" ends an edit. The button is in the page header, or
  in the section's when a page has two lists. While the list is empty, only the empty state has it.
- **Where it opens**: a short record in a sheet, a long one on a page of its own. Both end in Cancel, then the button
  that does it, on the right.
- **Refresh**: an icon button on a list. "Check again" in words only where something is really checked.
- **Chips are for exceptions.** Published, active, succeeded and verified are plain text.
- **Names somebody copies** (tasks, tables, slugs, ids) are in mono.
- **Deleting** asks first, and its way out says "Cancel". What takes other people's work with it asks for its name.
- **An area's tabs** are links under the page header, without icons.

## Reading

Text of any length is set from one set of tokens, `--reading-*` in `apps/otta-web/src/components/reading.css`: size and
leading (17px at 1.65), measure (38rem), ink, link, link line, code fill and list marker. The docs, legal, the renderer
and the editor's canvas read them and fall back to the same values. An article sets `--otta-text` to 18px and changes
nothing else.

## Examples

- **People** in the demos and on the home page are famous, from all over the world and long gone, each where they fit:
  Michelangelo bills the Pope for a ceiling, Gutenberg runs the first press, Linnaeus will not have a fern called
  Gerald. Never somebody living, whose name would read as praise for the product, and never a made-up quote about it.
- **The home page's sample is a product like the reader's**: one app that businesses sign up to, not a shop. It is an
  invoicing app, and its two customers are rivals (Michelangelo's studio and Leonardo's), so nobody has to be told why
  their rows are kept apart. What it shows the app doing is what the app does: an audit row is one it really writes.
- **What only looks like a finished app** carries "Sample implementation" on its top edge (`pages/home/SampleTag`).
- **A chart** shows data worth reading, and true: worked out, or with its source beside it.
- **A sequence** somebody steps through has a button back and a button on, 44px on a phone and always in the same place.

## Heights

A button, a field, a select and a segmented control stand in one row, so they share one height: `--control`, 36px, and
44px on a phone. The small ones share `--control-sm`: 32px, and 36px on a phone. Both are in
`packages/ui/styles/ui.css`. Do not write `h-9` or a phone height on them; something of your own that stands beside them
takes `h-(--control)`. On a touch screen the small ones also get an invisible edge to land on.

## Spelling

Colour, organization, license, dialog. "Sign in", "Create account", "Sign out". Code keeps the names it has: a field
called `color` stays one.

## Checks for a screen

1. Same thing, same name, same look: search the screen for synonyms and for a second colour carrying one state.
2. Exceptions get colour, normal stays quiet: squint; only what needs the operator has a tone.
3. One primary action per view: more than one green button in the viewport is a bug.
4. A save that fails keeps what was typed: answer the write with a 500 and look.
5. Every control is reached, used and left by keyboard, and at 390px by thumb.
6. Numbers before narrative: the top 300px answer "is anything wrong, and how much?".
7. Colour never works alone: every state carries a label or an icon; view in greyscale.
8. Installed is not licensed: lapse the license; the nav entry, the route and the free tier all survive.
