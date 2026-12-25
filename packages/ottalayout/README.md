# @ottabase/ottalayout

Describes the frame around a page: which header, where the navigation goes, how wide the content is, whether there is a
footer. Reach for it when a page needs another frame, or wants to put something into the frame it has.

It holds the words and the rules. The frame itself is drawn by your app, and chosen for each address by
[`@ottabase/brand-engine-react`](../brand-engine-react/README.md).

## Install

Every app made from the `web` template has it. To use it in a package of your own, add
`"@ottabase/ottalayout": "workspace:*"` to its dependencies.

## Quick example

A page asks for its own frame:

```tsx
import { useLayoutMeta } from '@ottabase/ottalayout/react';

export function CheckoutPage() {
    useLayoutMeta({ navigation: 'none', footer: false, contentWidth: 'sm' });
    return <h1>Checkout</h1>;
}
```

It is there before the page is painted, and gone when the person leaves.

## Choose a layout for an address

Without code: under Admin > Appearance > Layouts, a rule ties a path to a layout. These come with Ottabase:

| Layout       | Header    | Navigation | Width  | For                                           |
| ------------ | --------- | ---------- | ------ | --------------------------------------------- |
| `app-shell`  | `topbar`  | `topbar`   | `lg`   | Most pages. The default                       |
| `homepage`   | `minimal` | `topbar`   | `full` | A front page or a blog                        |
| `landing`    | `topbar`  | `topbar`   | `full` | Selling, with room to breathe                 |
| `marketing`  | `topbar`  | `topbar`   | `lg`   | Pages around it                               |
| `docs`       | `topbar`  | `sidebar`  | `md`   | Reading, with a list beside it                |
| `dashboard`  | `topbar`  | `sidebar`  | `xl`   | Many numbers. No footer                       |
| `settings`   | `topbar`  | `sidebar`  | `md`   | Forms. No footer                              |
| `auth`       | `minimal` | `none`     | `xs`   | Signing in, centred. No footer                |
| `minimal`    | `none`    | `none`     | `full` | Embeds. No footer                             |
| `fullscreen` | `none`    | `none`     | `full` | A tool that takes the whole window. No footer |

## The fields of a layout

| Field              | Values                                                                   | Default    |
| ------------------ | ------------------------------------------------------------------------ | ---------- |
| `header`           | `topbar`, `minimal`, `sidebar` (without links) or `none`                 | `topbar`   |
| `navigation`       | `sidebar`, `topbar`, `drawer` or `none`                                  | `sidebar`  |
| `contentWidth`     | `xs`, `sm`, `md`, `lg`, `xl` or `full`                                   | `lg`       |
| `footer`           | `true` or `false`                                                        | `true`     |
| `density`          | `compact`, `comfy` or `spacious`: the room above and below               | `comfy`    |
| `headerSticky`     | Whether the header stays while you scroll                                | `true`     |
| `sidebarWidth`     | `narrow`, `standard` or `wide`                                           | `standard` |
| `containerPadding` | `none`, `sm`, `md` or `lg`. `none` is edge to edge, also above and below | `md`       |
| `centerContent`    | Puts the content in the middle                                           | `false`    |
| `floatingAccount`  | A round account button, for a layout with nothing else to hold it        | `false`    |

The account menu goes into the first of these that the layout has: header, sidebar, drawer, floating button.
`accountPlacement(config)` tells you which. On `minimal` and `fullscreen` there is none, so nobody can sign out there.

## Put something into the frame

A page can fill a place that the frame keeps free:

```tsx
import { SlotContent } from '@ottabase/ottalayout/react';

export function OrdersPage() {
    return (
        <>
            <SlotContent name="toolbar">
                <button>Export</button>
            </SlotContent>
            <h1>Orders</h1>
        </>
    );
}
```

otta-web has `announcement`, `breadcrumbs`, `toolbar` and `sidebar-right`. In your own frame, write
`<LayoutSlot name="…" />` where the content should go, with any name you like and a `fallback` if you want one.

## Put menus in the frame

You make menus under Admin > Appearance > Menus and say where they go:

| Slot          | Where                                                                  |
| ------------- | ---------------------------------------------------------------------- |
| `header-nav`  | The header. Empty, it shows the app's own links                        |
| `sidebar-nav` | The side, on layouts with `navigation: 'sidebar'`                      |
| `mobile-nav`  | Behind the menu button on a phone. Empty, it repeats the header's menu |
| `footer-nav`  | The footer. A menu here replaces all of it                             |
| `user-menu`   | Only where your own code draws it                                      |
| `admin-nav`   | Only where your own code draws it                                      |

Below 768 pixels the links in a header are hidden, and a menu button takes their place. A layout with
`header: 'sidebar'` has that button only when `header-nav` has a menu, and one with `navigation: 'drawer'` has it at
every width.

A slot can have any name. Draw it with [`MenuSlotRenderer`](../ottamenu/README.md#menu-slot-renderer) from
`@ottabase/ottamenu`.

## Build a frame

```tsx
import { containerPaddingClass, contentWidthClass, densityPadding, type LayoutConfig } from '@ottabase/ottalayout';
import { LayoutSlot } from '@ottabase/ottalayout/react';
import type { ReactNode } from 'react';

export function Frame({ config, children }: { config: LayoutConfig; children: ReactNode }) {
    return (
        <main
            className={[
                contentWidthClass(config.contentWidth),
                densityPadding(config.density),
                containerPaddingClass(config.containerPadding),
            ].join(' ')}
        >
            <LayoutSlot name="toolbar" />
            {children}
        </main>
    );
}
```

Give it to `LayoutResolver` as `layoutComponent`. otta-web's is
`apps/otta-web/src/ottabase/components/ConfigurableLayout.tsx`.

## Reference

### Entry points

| Import                       | Holds                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `@ottabase/ottalayout`       | The types, the layouts, matching, checking and the class helpers. No React                |
| `@ottabase/ottalayout/react` | `useLayoutMeta`, `SlotContent`, `LayoutSlot`, `LayoutMetaProvider`, `LayoutSlotsProvider` |

### Functions

| Function                                                                            | Does                                                            |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `resolveLayoutForPath(path, rules)`                                                 | The id of the layout, or null                                   |
| `resolveRouteForPath(path, rules)`                                                  | The id of the layout and of the brand kit                       |
| `mergeLayoutConfig(partial, defaults)`                                              | Fills in what is missing, and replaces values that do not exist |
| `isValidLayoutConfig(value)`, `isValidPathPattern(text)`                            | Check something you were given                                  |
| `contentWidthClass`, `densityPadding`, `sidebarWidthClass`, `containerPaddingClass` | The Tailwind classes for a value                                |
| `accountPlacement(config)`                                                          | Where the account menu goes                                     |

`LAYOUT_PRESETS['docs'].config` is the layout from the table above. A rule is
`{ pathPattern, layoutTemplateId, priority }`: `*` stands for one part of a path, `**` for any number, and the highest
priority wins.

## Limits

- The sidebar is on the left and always open.
- `containerMaxWidth`, `sidebarWidthCss` and `sidebarIconWidthCss` count only in a theme. `mergeLayoutConfig` drops
  them.
