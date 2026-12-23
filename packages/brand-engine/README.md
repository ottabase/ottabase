# @ottabase/brand-engine

Decides how the app looks: colours, fonts, corners, shadows, motion, logos and custom CSS, kept in the database and put
into the page as CSS variables. Reach for it when you want to change the look, give a part of the site its own, or move
a finished design system into Ottabase.

[The design system](../../docs/DESIGN_SYSTEM.md) says how screens are made with it. The React side is
[`@ottabase/brand-engine-react`](../brand-engine-react/README.md), and the frame around a page is
[`@ottabase/ottalayout`](../ottalayout/README.md).

## Install

Every app made from the `web` template has it. To use it in a package of your own, add
`"@ottabase/brand-engine": "workspace:*"` to its dependencies.

## Quick example

Open Admin > Appearance > Brand kits, pick a preset and change what you like. A **brand kit** is a name, its logos and a
full set of values, called tokens. The page shows the result as you go.

The same through the API:

```typescript
import { useApiClient } from '@ottabase/ottaorm/client';

const api = useApiClient();

await api(`/api/brand/kits/${kitId}`, {
    method: 'PUT',
    body: {
        themePresetId: 'verdant',
        tokensJson: { color: { light: { primary: '212 72% 42%' }, dark: { primary: '212 80% 64%' } } },
    },
});
```

The Worker fills in the preset, lays your values over it, and stores the whole. Send another `themePresetId` without
`tokensJson` to take that preset as it is: of the old values, only the cursors stay.

## What a kit fills in

| In the kit              | Where people see it                                                      |
| ----------------------- | ------------------------------------------------------------------------ |
| Brand name              | The header, the sign-in pages, the tab, link previews and mails          |
| Tagline                 | The footer, the sign-in pages and link previews                          |
| Logo, and logo for dark | Instead of the icon and the name in the header. One of the two is enough |
| Icon                    | The tab, and beside the name when there is no logo                       |
| Link preview            | The picture a chat or a social site shows for a link to the app          |
| Email logo              | The top of every mail. Use a PNG, because mail apps do not draw SVG      |
| Visitors can switch     | Whether there is a switch between light and dark                         |
| Hide the Ottabase line  | The line in the footer that says what the app is built with              |

A kit that is still called `My App` counts as having no name, and the app's name from
[its settings](../config/README.md) is shown. A page with a preview of its own, such as a blog post, keeps that one.

## Use the look in your own code

Never write a colour or a size into a component. Use the variable, or the Tailwind class that reads it:

```css
.badge {
    background: hsl(var(--primary));
    border-radius: var(--radius);
    transition: background var(--duration-fast);
}
```

Colours in `color` are three numbers, `157 82% 26%`, so that Tailwind can add transparency: `bg-primary/20`. Every other
colour is a complete CSS colour.

In the Worker, read the brand of the app:

```typescript
import { getFaviconUrl } from '@ottabase/brand-engine';
import { resolveConfigFromFull, resolveFullBrandConfig } from '@ottabase/brand-engine/persistence';
import { brandEnv, getAppId } from '../lib/brand-utils';

const full = await resolveFullBrandConfig(brandEnv(env), { appId: getAppId(env) });
const brand = full && resolveConfigFromFull(full, '/', 'light');
console.log(brand?.brandName, brand && getFaviconUrl(brand));
```

For mails, `brandForEmail(brand)` gives the name, the email logo and the main colour as a hex, ready for `setEmailBrand`
in [`@ottabase/email`](../email/README.md). otta-web already does this for every mail it sends, with the kit of its
front page.

## Write a theme

Tokens are JSON. This one sets colours, a font, sharp corners and a feel for buttons:

```json
{
    "color": {
        "light": { "primary": "240 77% 52%" },
        "dark": { "primary": "240 90% 72%" }
    },
    "palette": {
        "link": "#2323E8",
        "link-wash": "color-mix(in oklab, var(--link) 8%, hsl(var(--background)))"
    },
    "typography": {
        "heading": { "fontFamily": "Archivo", "fontWeight": "800", "textTransform": "uppercase" }
    },
    "radius": { "base": "2px", "full": "2px" },
    "interaction": { "activeTransform": "scale(0.97)" }
}
```

Colours, fonts, spacing, corners, shadows and motion always have a value, from the default theme if not from yours. The
rest does nothing until you set it. Most take one value, or `{ "light": …, "dark": … }`.

### What you can set

| Key           | Holds                                                                                                                                          | Becomes                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `color`       | `primary`, `background` and the other named colours, in `light` and `dark`                                                                     | `--primary`                              |
| `palette`     | Colours with names of your own, also made with `color-mix()`                                                                                   | `--{name}`                               |
| `aliases`     | A second name for a colour: `{ "brand": "primary" }`                                                                                           | `--brand`                                |
| `typography`  | `heading`, `body`, `mono`, `handwriting` and more, each with `fontFamily`, `url`, `fontWeight`, `lineHeight`, `letterSpacing`, `textTransform` | `--font-{role}`, `--typography-{role}-*` |
| `typeScale`   | `{ "sm": { "size": "14px", "lineHeight": "1.55" } }`                                                                                           | `text-sm` and the others                 |
| `fontFaces`   | Fonts you host: `family`, `src`, `weight`, `stretch`, `display`                                                                                | `@font-face`                             |
| `spacing`     | Lengths by purpose                                                                                                                             | `--spacing-{name}`                       |
| `radius`      | One length, or `base`, `sm`, `md`, `lg`, `xl`, `2xl`, `full`                                                                                   | `--radius`, `--radius-{size}`            |
| `shadow`      | `xs` to `xl` and names of your own                                                                                                             | `--shadow-{name}`                        |
| `border`      | `width`, `widthStrong`, `style`                                                                                                                | `--border-width`, `--border-style`       |
| `motion`      | Durations, easings, `keyframes`, `disableAnimations`                                                                                           | `--duration-{name}`, `--ease-{name}`     |
| `interaction` | How things answer: `hoverTransform`, `hoverFilter`, `activeTransform`, `activeShadow`                                                          | `--hover-*`, `--press-*`                 |
| `focus`       | The focus ring: `width`, `style`, `color`, `offset`                                                                                            | `--focus-ring-*`                         |
| `links`       | `color`, `hoverColor`, `visitedColor`, `activeColor`, `underline`, `thickness`                                                                 | `--link-*`, for links in text            |
| `selection`   | `background`, `foreground` of marked text                                                                                                      | `--selection-bg`, `--selection-fg`       |
| `scrollbar`   | `width`, `thumb`, `track`. Set the last two together                                                                                           | `--scrollbar-*`                          |
| `native`      | `colorScheme`, `accentColor`, `caretColor`, `tapHighlight`                                                                                     | The browser's own controls               |
| `zIndex`      | `{ "header": 40, "modal": 50 }`                                                                                                                | `--z-{name}`, `z-{name}`                 |
| `textStyles`  | Voices such as `kicker`: `fontRole`, `size`, `fontWeight`, `letterSpacing`, `textTransform`, `color`                                           | The class `ts-{name}`                    |
| `surface`     | `backdrop`, an image or gradient behind everything                                                                                             | `--bg-backdrop`                          |
| `effects`     | `utilities`, classes from a list or your own, and `css`, any CSS                                                                               | Classes and rules                        |
| `scopes`      | A look for one part of a page. See below                                                                                                       | `[data-brand-scope]`                     |
| `cursors`     | A keyword, `registry:text-beam`, `svg:…` or a URL for `default`, `pointer`, `text`                                                             | `--cursor-{name}`                        |
| `disabled`    | `fonts`, `motion`, `cursors`: keeps the values, but does not use them                                                                          |                                          |

The keys are singular. A `colors` or `shadows` in a kit is ignored.

## Give one part of a page its own look

Define a scope, and wrap that part in it. This is how a dark box sits in a light page without `dark:` classes:

```json
{ "scopes": { "afterdark": { "color": { "background": "240 20% 6%", "foreground": "0 0% 96%" } } } }
```

```tsx
import { BrandScope } from '@ottabase/ui/brand-components';

export const Player = () => <BrandScope name="afterdark">…</BrandScope>;
```

A scope can hold `color`, `palette`, `shadow`, `radius`, `border`, `links`, `selection` and `focus`.

## Give some addresses their own look

Under Admin > Appearance > Layouts, a rule ties a path such as `/blog/**` to a kit and a layout. The rule with the
highest priority wins. `*` stands for one part of the path, `**` for any number.

A rule can also change a few values of its kit. Those are written with the names of the finished theme, so here it is
`colors` and `shadows`:

```json
{ "colors": { "primary": "212 72% 42%" } }
```

They count in light and dark alike.

## Restyle a component

Every component of `@ottabase/ui` carries a `data-slot`, and many a `data-variant` and `data-size`. CSS in the kit,
under `effects.css` or as custom CSS, can reach all of them:

```css
[data-slot='button'][data-variant='outline']:hover {
    border-style: dashed;
}
```

It is loaded after the app's own CSS, so it wins. Buttons and cards also have an empty `[data-decor]` for a shine or an
ornament. When the HTML itself must differ, replace the component with
[`BrandComponentsProvider`](../brand-engine-react/README.md#replace-a-component).

## Move a design system in

Work from the outside in, and compare as you go. `packages/brand-engine/src/themes/visited.json` and `marquee.json`
beside it are two complete ones.

1. The colours go to `color`, what is mixed from them to `palette`, and the rooms inside a page to `scopes`.
2. The type ramp goes to `typeScale`, and the named voices to `textStyles`.
3. The rules for edges go to `radius`, `shadow`, `border`, `focus`, `links`, `selection` and `native`.
4. The feel goes to `interaction` and `motion`.
5. What is left goes to `effects.css`. Only then think of replacing a component.

## Add a kind of token

For work on this package: add the type and the key to `TOKEN_CATEGORY_KEYS` in `packages/brand-engine/src/tokens.ts`,
resolve it in `resolve-core.ts`, and write its variables in `emit-vars.ts`, both in the same folder. A key that is not
on that list is dropped when a kit is saved.

## Reference

### Entry points

| Import                               | Holds                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| `@ottabase/brand-engine`             | The token types, resolving, stylesheets, mail, `getToken`, `buildTokensFromBaseColor` |
| `@ottabase/brand-engine/dom`         | `applyBrandTheme`, `injectFont`. Browser only                                         |
| `@ottabase/brand-engine/persistence` | The models, `resolveFullBrandConfig`, `brandKitToTheme`                               |
| `@ottabase/brand-engine/handlers`    | What answers the routes below                                                         |
| `@ottabase/brand-engine/themes`      | The built-in themes and their names                                                   |
| `@ottabase/brand-engine/fonts`       | `GOOGLE_FONTS`, `buildGoogleFontUrl(family, weights)`                                 |
| `@ottabase/brand-engine/layouts`     | `DEFAULT_ROUTE_MAPPINGS`                                                              |

`buildTokensFromBaseColor(h, s, l)` makes both palettes from one colour. `getToken(tokens, 'color.light.primary')` reads
a value by its path.

### Presets

`verdant` (the default, and the design system of Ottabase), `default`, `neo`, `crisp`, `funky`, `artisan`, `midnight`,
`rose`, `visited` and `marquee`. A preset is copied into the kit when you save. Changing the preset's file later changes
no kit.

### Stylesheets

The Worker writes these into the page's `<head>`, and the browser replaces them when the look changes:

| Id                 | Holds                                         |
| ------------------ | --------------------------------------------- |
| `brand-critical`   | The variables, light and dark, and the scopes |
| `brand-effects`    | Fonts, keyframes, text styles, `effects`      |
| `brand-custom-css` | The kit's custom CSS                          |

### Tables

`brand_kits`, `layout_templates`, `layout_route_mappings`, `menus`, `menu_items` and `menu_slot_assignments`. They
belong to an app, not to an organization. A kit with a `parentBrandKitId` takes from its parent what it does not set
itself.

### Routes

Under `/api/brand`. Reading is open to all, changing takes the right to edit the brand:

| Route                                                             | Does                                                              |
| ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /`                                                           | Kits, rules, layouts and menus, in one answer                     |
| `GET /presets`                                                    | The presets                                                       |
| `GET`, `POST /kits`, `GET`, `PUT`, `DELETE /kits/:id`             | The kits                                                          |
| `POST /kits/:id/clone`                                            | Copies one                                                        |
| `POST /kits/:id/logo/:type`                                       | Uploads a `logo`, `logo-dark`, `icon`, `og-image` or `email-logo` |
| `GET`, `PUT /layouts`, `DELETE /layouts/:id`                      | The layouts. One that is in use cannot be deleted                 |
| `GET`, `PUT /mappings`                                            | The rules. `PUT` replaces all, or none if one is wrong            |
| `GET`, `POST /menus`, `GET`, `PUT`, `DELETE /menus/:id`           | The menus, also by `/menus/slug/:slug`                            |
| `POST /menus/:id/items`, `PUT`, `DELETE /menus/:id/items/:itemId` | Their items                                                       |
| `GET`, `PUT /menu-slots`, `GET /menu-slots/raw`                   | Which menu goes where. `PUT` replaces all                         |

A menu slot is `{ slotName, menuId, renderType, sortOrder }`. `renderType` is `sidebar`, `flyout`, `mega`, `navbar`,
`dropdown` or `footer`. The names of the slots are in
[`@ottabase/ottalayout`](../ottalayout/README.md#put-menus-in-the-frame).

## Limits

- The look belongs to the app. An organization cannot have its own.
- The answer is cached in KV for an hour. A change through these routes renews it at once. One made in the database by
  hand does not.
- Custom CSS and `effects.css` are used as they are, apart from what could close the `<style>` tag or run a script. Let
  only people you trust edit a kit.
- `applyBrandTheme` needs a browser. In the Worker use the functions that build a stylesheet.
