# @ottabase/ottamenu

Draws a menu: as a line in a header, a wide panel with pictures, a list at the side, or links in a footer. Reach for it
when you place a menu that somebody edits in the admin, or have a list of links of your own.

You make menus under Admin > Appearance > Menus. They are stored by
[`@ottabase/brand-engine`](../brand-engine/README.md). For the frame around the page, see
[`@ottabase/ottalayout`](../ottalayout/README.md).

## Install

Every app made from the `web` template has it. To use it in a package of your own, add
`"@ottabase/ottamenu": "workspace:*"` to its dependencies. The components also need React, TanStack Router and
`@ottabase/ui`.

## Quick example

```tsx
import type { MenuItemDto } from '@ottabase/ottamenu';
import { MenuRenderer } from '@ottabase/ottamenu/render';

const items: MenuItemDto[] = [
    { id: '1', menuId: 'main', name: 'Product', link: '#' },
    { id: '2', menuId: 'main', parentId: '1', name: 'Pricing', link: '/pricing', description: 'Three plans' },
    { id: '3', menuId: 'main', name: 'Account', link: '/account', authRequired: true },
];

export function HeaderMenu({ pathname, signedIn }: { pathname: string; signedIn: boolean }) {
    return <MenuRenderer menu={{ items }} type="mega" options={{ pathname, isAuthenticated: signedIn }} />;
}
```

The list is flat: `parentId` puts an item under another one. An item with `authRequired` is hidden from visitors, with
everything under it.

## Choose how it looks

| Type       | What it draws                                                                 |
| ---------- | ----------------------------------------------------------------------------- |
| `navbar`   | A line for a header. An item with children opens one column                   |
| `mega`     | A line for a header. Children open in columns, with pictures and descriptions |
| `flyout`   | A line for a header. Levels open beside each other, for a menu that goes deep |
| `sidebar`  | A list for a side or a drawer. Groups fold                                    |
| `dropdown` | An open panel. Put it behind a button of your own                             |
| `footer`   | A quiet line of links that wraps. Shows the top level only                    |

### In a header

`navbar`, `mega` and `flyout` behave alike:

- What does not fit goes under "More", which is marked when the current page is in it. Give the menu a box that can
  shrink, such as `min-w-0 flex-1`.
- An item with children opens its panel, and its own page is the first link in it. Without a page of its own, give it
  the link `#`.
- Resting the pointer on it opens it, and a press keeps it open. On a phone, a tap opens and closes it.
- On the keyboard, `Down` goes into the panel and through it, `Left` and `Right` move along the line, `Tab` goes from
  the last link of a panel to the next item, and `Escape` closes it.

### At the side

A menu of up to 12 items shows all of them. A longer one opens the branch you are in and folds the rest. What somebody
folds or opens stays that way. A folded group is marked when the current page is in it.

### Which item is marked

One item is marked as the current page: its own link, or else the closest one above. On `/docs/api/users` that is "API",
or "Docs" when the menu has no "API".

## Menu slot renderer

A layout has named places for menus, and the admin puts menus into them. Draw such a place:

```tsx
import { useBrand } from '@ottabase/brand-engine-react';
import { MenuSlotRenderer, type ResolvedMenuSlotData } from '@ottabase/ottamenu/render';

export function Footer({ pathname }: { pathname: string }) {
    const { config } = useBrand();
    return (
        <MenuSlotRenderer
            slot="footer-nav"
            menuSlots={config?.menuSlots as Record<string, ResolvedMenuSlotData[]> | undefined}
            options={{ pathname, label: 'Footer' }}
            fallback={<a href="/legal">Legal</a>}
        />
    );
}
```

The menus come with the brand, so nothing more is loaded.

| Prop         | Meaning                                      |
| ------------ | -------------------------------------------- |
| `slot`       | The name of the place                        |
| `menuSlots`  | All places with their menus, from `useBrand` |
| `options`    | See [options](#options)                      |
| `renderType` | Another look than the admin chose            |
| `fallback`   | Shown when the place is empty                |
| `className`  | Puts a `div` with this class around it       |

## Work with the list

These need no React:

```typescript
import { buildItemTree, currentItemId, visibleItems, type MenuItemDto } from '@ottabase/ottamenu';

export function menuFor(items: MenuItemDto[], pathname: string, signedIn: boolean) {
    const shown = visibleItems(items, signedIn);
    return { tree: buildItemTree(shown), current: currentItemId(shown, pathname) };
}
```

## Reference

### Entry points

| Import                      | Holds                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `@ottabase/ottamenu`        | The types, `buildItemTree`, `visibleItems`, `currentItemId`, `holdsItem`, `isPlaceholderLink`     |
| `@ottabase/ottamenu/render` | `MenuRenderer`, `MenuSlotRenderer`, `renderMenu`, `MenuItemLink`, and one component for each look |

`renderMenu(menu, type, options)` is `MenuRenderer` as a function. The components for one look are `NavbarMenuRenderer`,
`MegaMenuRenderer`, `FlyoutMenuRenderer`, `SidebarMenuRenderer`, `DropdownMenuRenderer` and `FooterMenuRenderer`. They
draw every item you give them, so use `visibleItems` first.

### Fields of an item

| Field                          | Meaning                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `id`, `menuId`, `name`, `link` | Required. The link `#` makes a label                                                                      |
| `parentId`, `sortOrder`        | Where it is. Items with the same number go by name                                                        |
| `description`                  | One line about it, shown in panels                                                                        |
| `image`                        | A small picture, shown everywhere but in `footer`: a [stored file](../ottaupload/README.md) or an address |
| `tooltip`, `newTab`            | A hint, and whether it opens a new tab                                                                    |
| `authRequired`                 | Hidden from visitors                                                                                      |

### Options

| Option            | Meaning                                                                   |
| ----------------- | ------------------------------------------------------------------------- |
| `pathname`        | The page you are on                                                       |
| `isAuthenticated` | Shows the items for members                                               |
| `label`           | Names the menu for screen readers. Give one when a page has several       |
| `moreLabel`       | Another word for "More"                                                   |
| `expanded`        | Shows what a panel holds in the page itself, for print or a small preview |

## Limits

- Hiding an item is not protection. The page behind it must check who is asking.
