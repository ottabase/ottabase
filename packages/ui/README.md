# @ottabase/ui

This package is the Ottabase UI kit: the components, the hooks and the stylesheet that every app and every package panel
is built from. Use it for anything a person sees or presses, so a new screen matches the rest and follows the app's
theme. It is built on [Radix](https://www.radix-ui.com/primitives), and began as a copy of shadcn/ui that now goes its
own way.

The web app shows every piece working, with its code, at `/demo/ui`. This manual covers the rest: how the kit is set up,
how it takes on a brand, the hooks, and what each component is for. [Design system](../../docs/DESIGN_SYSTEM.md) has the
rules for composing a screen.

```tsx
import { Button, Field, FieldLabel, Input, toast } from '@ottabase/ui';
import type { FormEvent } from 'react';

export function RenameProject({ name }: { name: string }) {
    function save(event: FormEvent) {
        event.preventDefault();
        toast.success('Project renamed');
    }

    return (
        <form onSubmit={save}>
            <Field>
                <FieldLabel htmlFor="name">Name</FieldLabel>
                <Input id="name" defaultValue={name} />
            </Field>
            <Button type="submit">Rename</Button>
        </form>
    );
}
```

## Set it up in an app

The web app and every app made with `otta new` have this already.

1. Add `"@ottabase/ui": "workspace:*"` and `"next-themes": "catalog:"` to the app's `package.json`. The kit and the app
   must share one copy of `next-themes`.
2. Import the styles, and tell Tailwind where the kit's classes are. Paths are relative to the CSS file:

    ```css
    @import '@ottabase/ui-tailwind/styles/tailwind.base.css';
    @import '@ottabase/ui/styles.css';

    @source '../../../../packages/ui/components';
    ```

3. Wrap the app once. `UIProviders` brings the light and dark theme and the tooltips, and toasts when you ask for them:

    ```tsx
    import { UIProviders } from '@ottabase/ui';
    import type { ReactNode } from 'react';

    export function Providers({ children }: { children: ReactNode }) {
        return <UIProviders enableToaster>{children}</UIProviders>;
    }
    ```

If the app has a `next-themes` provider of its own, pass `enableThemeProvider={false}`. The web app does.

| Import                                               | What it holds                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| `@ottabase/ui`                                       | Every component and hook, `cn`, `toast` and the providers          |
| `@ottabase/ui/button`, `/dialog` and so on           | One component, by its file name                                    |
| `@ottabase/ui/json-editor`, `@ottabase/ui/turnstile` | Two pieces that are not in the root, because few screens need them |
| `@ottabase/ui/hooks`                                 | The hooks alone                                                    |
| `@ottabase/ui/styles.css`                            | Tokens for light and dark, base styles, tones and the focus ring   |

## Components

They come in the same groups as on `/demo/ui`. A component with parts exports them under its own name: `Dialog`,
`DialogTrigger`, `DialogContent` and so on.

### Act

| Component               | Use it for                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                | Anything that does something. One `default` per view, then `outline`, `secondary`, `ghost` and `link`. `danger` for a risky action in place, `destructive` only inside a confirmation. `loading` shows the spinner |
| `ButtonGroup`           | Actions that belong together, joined at the edge                                                                                                                                                                   |
| `CopyButton`            | Copying a value, with a check to say it worked                                                                                                                                                                     |
| `Toggle`, `ToggleGroup` | On or off for one thing, or a choice of a few                                                                                                                                                                      |

### Fill in

| Component           | Use it for                                                                           |
| ------------------- | ------------------------------------------------------------------------------------ |
| `Field`             | A label, a control, a hint and an error, tied together. Wrap every form field in one |
| `Label`             | A label on its own                                                                   |
| `Input`, `Textarea` | One line of text, or several. `Textarea autosize` grows with its content             |
| `InputGroup`        | A field with something inside it: a prefix, a key, a button                          |
| `SearchField`       | The search box of a list                                                             |
| `NumberInput`       | A number, typed or stepped with the arrow keys                                       |
| `PasswordInput`     | A password that can be shown, with an optional list of rules                         |
| `InputOTP`          | A one-time code in separate boxes                                                    |
| `ColorInput`        | A hex colour, with a picker and your own presets                                     |
| `FileInput`         | Choosing a file. It shows a preview and refuses one that is too large                |
| `Form`              | The same fields on `react-hook-form`, with `useFormField` for controls of your own   |

### Choose

| Component                | Use it for                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `Checkbox`               | Any number of things. `checked="indeterminate"` when only some are picked                           |
| `RadioGroup`             | Exactly one, with room to explain each                                                              |
| `Switch`                 | A setting that takes effect at once                                                                 |
| `Select`, `NativeSelect` | One from a list. The native one opens the phone's own picker                                        |
| `Slider`                 | A number, or a range when you give it two values                                                    |
| `Rating`                 | Stars or any other mark, whole or half. `readOnly` shows an average                                 |
| `Calendar`               | A day or a range of days. For a date with a time, see [`@ottabase/ottadate`](../ottadate/README.md) |

For a list that is searched, multiple or loaded from the server, use [`@ottabase/ottaselect`](../ottaselect/README.md).

### Say

| Component                           | Use it for                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `Status`                            | A record's state, by name: `<Status domain="job" value="failed" />`. Colour, words and icon come from one map, `STATUS_LANGUAGE` |
| `StatusChip`                        | The same look when there is no state in the map                                                                                  |
| `Badge`, `Tag`, `CountBadge`        | A mark beside a name, a piece of metadata, a count                                                                               |
| `EnvName`, `LiveDot`, `PremiumMark` | The name of a variable, an app that answers, a feature that needs a license                                                      |
| `Indicator`                         | A dot or a count on the corner of something else                                                                                 |
| `Alert`                             | A message that stays: `info`, `success`, `warning`, `destructive` or `smoke`                                                     |
| `toast`, `Toaster`                  | A word in the corner after an action. Put one `Toaster` near the root                                                            |
| `Progress`, `Spinner`               | A share you know, or a wait you cannot measure                                                                                   |
| `Skeleton`, `SkeletonRows`          | The shape of what is loading. Give `SkeletonRows` a `label` for screen readers                                                   |
| `LoadingOverlay`                    | A veil over content that is being refreshed. The parent needs `relative`                                                         |
| `Empty`                             | Nothing here, why, and the way out                                                                                               |
| `MessageBox`                        | One mark and one sentence for a region that is empty, failed or locked                                                           |

### Show

| Component                   | Use it for                                                                       |
| --------------------------- | -------------------------------------------------------------------------------- |
| `Table`                     | Rows and columns. `TableRow interactive` for a row that opens something          |
| `Pager`                     | Where you are in a long list, in words, with previous and next                   |
| `Stat`, `StatGroup`         | A number with its label, and several in one strip. With `onClick` it is a filter |
| `RollingNumber`, `TickLine` | A figure whose digits roll, and a set drawn as one line of ticks                 |
| `Item`                      | A row with a picture, two lines and something to do                              |
| `Card`                      | An object of its own. `interactive` only when the card is a link or a button     |
| `DataList`                  | What is known about one record, labels beside values                             |
| `Avatar`, `AvatarGroup`     | A face or its initials, and a crowd that folds into a number                     |
| `Timeline`                  | Events in order. Give a `tone` only to one that needs someone                    |
| `TreeView`                  | Things inside things, with the keyboard of a file tree                           |
| `DiffView`                  | Before and after: two objects by field, two texts by line, or your own `parts`   |
| `Highlight`                 | The part of a text that matches a search                                         |
| `ShowMore`, `OverflowList`  | Long text that folds, and as many items as fit with a count for the rest         |
| `Carousel`, `AspectRatio`   | A strip to swipe through, and a box that keeps its shape                         |

For sorting, filters and paging from the server, use [`@ottabase/ui-datatable`](../ui-datatable/README.md).

### Open

| Component                     | Use it for                                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Tooltip`, `HoverCard`        | A word about a thing, and a person behind a name                                                     |
| `IconTips`                    | The name of every icon button, from its `aria-label`. `UIProviders` mounts it                        |
| `Popover`                     | A small task without leaving the place                                                               |
| `DropdownMenu`, `ContextMenu` | What you can do with a thing, from its button or a right click                                       |
| `Command`                     | A list you type into. For the app's own palette, see [`@ottabase/spotlight`](../spotlight/README.md) |
| `Sheet`                       | A record beside the list it came from                                                                |
| `Drawer`                      | The same from the bottom, for phones                                                                 |
| `Dialog`                      | One thing that needs all of someone's attention                                                      |
| `ConfirmDialog`               | The question before anything is lost                                                                 |
| `AlertDialog`                 | The parts `ConfirmDialog` is made of, for a layout of your own                                       |

### Move

| Component                   | Use it for                                                               |
| --------------------------- | ------------------------------------------------------------------------ |
| `Tabs`                      | Views of one thing. `TabsList variant="segmented"` for a choice of a few |
| `Breadcrumb`                | The way back                                                             |
| `Pagination`                | Pages by number                                                          |
| `NavigationMenu`, `Menubar` | A site's header, and the menus of a desktop-like app                     |
| `Sidebar`                   | The rail of an app, with `SidebarProvider` and `useSidebar`              |
| `TableOfContents`           | On this page, and which part is being read                               |
| `GlideMarker`, `useGlide`   | One marker that slides between the items of a list                       |
| `Kbd`, `KbdGroup`           | A key. `live="Escape"` makes it go down with the real one                |

### Frame

| Component                                                  | Use it for                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `PageHeader`                                               | The top of a page: title, one line, actions                                           |
| `PageSection`                                              | A part of a page under a hairline. `split` puts the words left and the controls right |
| `SaveBar`                                                  | Unsaved changes, in words, with save and discard                                      |
| `Verdict`                                                  | The answer a status page is opened for, in one sentence                               |
| `SetupSteps`, `SetupStep`                                  | A feature that is not set up yet, and the steps to it                                 |
| `LoadFailed`                                               | What did not load, why, and another try                                               |
| `Accordion`, `Collapsible`                                 | Answers under their questions, and one part that folds                                |
| `SplitPane`                                                | Two panes with a divider to drag                                                      |
| `ResizablePanelGroup`, `ResizablePanel`, `ResizableHandle` | More than two panes, or a layout you want to remember                                 |
| `ScrollArea`, `ScrollBar`, `Separator`                     | A box that scrolls, and a line between two things                                     |
| `VisuallyHidden`                                           | Text for screen readers only                                                          |
| `DarkModeToggle`                                           | Light and dark, as a switch or an icon button                                         |
| `JsonEditor`                                               | JSON as a tree or as text. From `@ottabase/ui/json-editor`                            |

## Details worth knowing

- **`ConfirmDialog`** takes `title`, `description`, `confirmLabel` and `onConfirm`, and either `open` with
  `onOpenChange` or a `trigger`. `tone="destructive"` makes the button red, and `tone="unsaved-changes"` asks about
  leaving, in its own words.
- **A dialog, sheet or drawer opened by state** gives the focus back to what opened it. For a Radix dialog of your own,
  `useFocusReturn` does the same.
- **`Sheet`** opens with the focus on the panel. Put `autoFocus` on a field that should have it. It scrolls by itself,
  and `SheetFooter` stays at its foot. When you give `SheetContent` no padding, pass `className="static m-0"` to the
  footer.
- **`NumberInput`** gives you a number or `null`, not an event. `fixedDecimals` keeps the last zero of a price. It
  applies `min` and `max` when the field is left, so nobody fights it while typing. With `react-hook-form`, use a
  `Controller`. A `name` posts the plain number, without the prefix and separators.
- **`ColorInput`** gives lowercase `#rrggbb` or `null`, and puts the old value back when the text is not a colour.
- **`FileInput`** hands you the files and leaves the upload to you. The remove button appears when you pass `onClear`.
- **`PasswordInput requirements`** shows the standard rules, or pass your own list of `{ label, test }`.
- **`SplitPane`** sizes the first pane with `defaultSize` (`'30%'` or pixels). The bounds are `minWidth` and `maxWidth`,
  or `minHeight` and `maxHeight` with `split="horizontal"`. `snapPoints` is in pixels. The divider works with the arrow
  keys.
- **`TreeView`** and **`Rating`** work with or without your own state: `selected` or `defaultSelected`, `value` or
  `defaultValue`. Give both an `aria-label`.
- **`AvatarGroup`** takes plain `Avatar`s as its only children, `max` for how many to show, and `total` when you loaded
  only some of the people.
- **`OverflowList`** shows every item until it can measure the row, which includes the server's HTML and tests.
- **`Indicator`** counts to `max` and then says "99+". Always give it an `indicatorLabel`.
- **`MessageBox`** takes an `Error` as its `message`. For a failed request in the web app, use `ApiErrorDisplay`.
- **`DarkModeToggle`** needs a theme provider above it.
- **`JsonEditor`** takes `value`, `onChange`, `readOnly`, `defaultMode` (`tree` or `raw`), `collapseAtDepth` and
  `rootLabel`.

### The gliding marker

The marker rests on the current item, follows the pointer and the keyboard, and goes home. It reads which item is
current from `aria-current`, a Radix `data-state` or `data-glide-active`.

```tsx
import { GlideMarker, useGlide } from '@ottabase/ui';

export function MainNav() {
    const glide = useGlide<HTMLElement>();
    return (
        <nav ref={glide} className="relative isolate flex">
            <GlideMarker variant="pill" />
            <a data-glide-item="" href="/" aria-current="page">
                Home
            </a>
            <a data-glide-item="" href="/docs">
                Docs
            </a>
        </nav>
    );
}
```

The variants are `pill`, `rail` (sidebars), `line` (tabs) and `tile` (segmented controls). `useGlide({ hover: false })`
moves only when the current item changes. TanStack Router marks every link whose address begins the current one, so give
links to `/` the option `activeOptions={{ exact: true }}`.

## Make it look like your brand

Work from the top of this list. Most brands never need the last step.

1. **Set the tokens.** Every colour, radius, font, shadow and duration is a CSS variable. The
   [Brand Engine](../brand-engine/README.md) sets them for the whole app, from the admin area or a preset file.
2. **Restyle a part.** Every component marks its parts with `data-slot`, and many add `data-variant` and `data-size`.
   Theme CSS loads after the kit, so a plain selector wins:

    ```css
    [data-slot='button'][data-variant='outline']:hover {
        border-color: hsl(var(--primary));
    }
    ```

3. **Give one area its own tokens.** `<BrandScope name="terminal">`, or `data-brand-scope="terminal"` on any element,
   changes the tokens for everything inside. `terminal` is a dark room in both themes, for code and logs. Add more in
   the brand's `scopes`.
4. **Replace a component.** When a brand needs different HTML, register your own. `button`, `badge`, `card` and `input`
   can be replaced, and yours receives the same props:

    ```tsx
    import { BrandComponentsProvider } from '@ottabase/ui';
    import type { ReactNode } from 'react';
    import { ShinyButton } from './ShinyButton'; // yours

    export function Brand({ children }: { children: ReactNode }) {
        return <BrandComponentsProvider overrides={{ button: ShinyButton }}>{children}</BrandComponentsProvider>;
    }
    ```

### Tones

`data-tone` on an element sets four variables for what is inside: `--t-fg` for text, `--t-bg` for a soft fill,
`--t-line` for a border and `--t-solid` for a dot or a bar. The tones are `green`, `amber`, `red`, `blue`, `smoke`,
`neutral` and `brand`. A tone is for something that needs a person. Healthy things stay quiet.

### Focus, hover and press

- One rule draws the focus ring for the whole app, from `--focus-ring-width`, `--focus-ring-style`, `--focus-ring-color`
  and `--focus-ring-offset`. Do not add a ring to a component. Text fields get a coloured edge and a halo instead.
- `--hover-transform` and `--press-transform` set how buttons move. Put `data-press` on an element of your own to join
  in.
- `Button` and `Card` contain an empty `[data-decor]` element, hidden until theme CSS uses it for an ornament.
- The class `draw-in` on an icon draws it once when it appears, and `draw-line` redraws it when its link or button is
  touched.

## Hooks

Import them from `@ottabase/ui` or `@ottabase/ui/hooks`. Look here before you write an effect with a listener or a
timer. `parseShortcut`, `isEditableTarget` and `mergeRefs` are the plain functions behind them.

| Hook                                                             | What it does                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `useHotkeys([['mod+k', open]])`                                  | Keyboard shortcuts. `mod` is Cmd or Ctrl. Plain keys are ignored while someone types in a field                |
| `useClickOutside(ref, close, isOpen)`                            | Calls you for a press outside. It listens only while the third argument is true                                |
| `useClipboard()`                                                 | Copy a value, and know that it worked                                                                          |
| `useDebouncedValue(value, 300)`, `useDebouncedCallback(fn, 300)` | Wait until the typing stops                                                                                    |
| `useLocalStorage(key, initial)`                                  | State that survives a reload, in step across tabs. `getStorageValue` and `setStorageValue` do it outside React |
| `useMediaQuery(query)`, `useReducedMotion()`                     | What the screen is, and whether to keep still                                                                  |
| `useElementSize()`                                               | An element's width and height as they change                                                                   |
| `useScrollSpy(selector, { offset })`                             | The heading being read                                                                                         |
| `useMergedRef(...refs)`, `useLatest(value)`                      | Several refs on one element, and the newest value inside a callback                                            |

```tsx
import { useClickOutside, useDebouncedCallback, useHotkeys } from '@ottabase/ui';
import { useRef, useState } from 'react';

export function QuickSearch({ onSearch }: { onSearch: (term: string) => void }) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const search = useDebouncedCallback(onSearch, 300);

    useClickOutside(box, () => setOpen(false), open);
    useHotkeys(
        [
            ['mod+k', () => setOpen(true)],

            ['escape', () => setOpen(false)],
        ],
        { ignoreInEditable: false }, // Escape also works while someone types
    );

    return <div ref={box}>{open ? <input autoFocus onChange={(event) => search(event.target.value)} /> : null}</div>;
}
```

## Keep bots out of a public form

`useTurnstile` puts Cloudflare Turnstile in a form a stranger can submit. Most people never see it.

```tsx
import { Button } from '@ottabase/ui';
import { useTurnstile } from '@ottabase/ui/turnstile';

export function Newsletter() {
    const human = useTurnstile('newsletter'); // the action your route checks

    async function send(form: FormData) {
        await fetch('/api/newsletter', { method: 'POST', headers: await human.headers(), body: form });
    }

    return (
        <form action={send}>
            <input name="email" type="email" required />
            {human.widget}
            <Button type="submit">Subscribe</Button>
        </form>
    );
}
```

- Call `headers()` once for each submit. It waits for the token, and gets the next one ready.
- The site key comes from `configureTurnstile({ siteKey })`, else from the `turnstile-site-key` meta tag that the web
  app's Worker adds. Without a key nothing shows and `headers()` is empty.
- The widget does not protect anything by itself. The route must check the header with `requireHuman` from
  [`@ottabase/cf/turnstile`](../cf/README.md).

## Add or change a component

Change the recipes here. There is no upstream to stay in step with.

1. Write `components/ui/your-piece.tsx`. Start with `'use client'` if it holds state or an effect.
2. Give each part a `data-slot`, take a `className` and join it with `cn`. Use tokens, never a hex colour.
3. Export it from `components/ui/index.ts`, and add it to the entries in `tsup.config.ts` and to `exports` in
   `package.json`. A test fails when a component is not in `tsup.config.ts`.
4. Add it to the catalogue of `/demo/ui` (`apps/otta-web/src/pages/demo/ui/catalog.ts`) with an example.
5. Run the checks:

    ```bash
    pnpm --filter @ottabase/ui test
    pnpm --filter @ottabase/ui type-check
    pnpm --filter @ottabase/ui build
    ```

The stylesheet, `styles/ui.css`, also has a few base rules: long words wrap in paragraphs and headings, German and
French text is hyphenated, and links within a page scroll smoothly unless the person asked for less motion.

The license of shadcn/ui is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
