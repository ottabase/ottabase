# @ottabase/ui-tailwind

One stylesheet that sets up Tailwind CSS 4 and turns the design tokens of your brand into classes such as `bg-primary`,
`rounded-lg` and `shadow-md`. Reach for it when you style an app of your own, or when a class does not do what you
expect.

The values come from the [brand](../brand-engine/README.md) and the components from [`@ottabase/ui`](../ui/README.md).

## Install

Apps made from the `web` and `landing` templates have it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/ui-tailwind@workspace:*" tailwindcss postcss @tailwindcss/postcss
```

```js
// postcss.config.cjs
module.exports = {
    plugins: {
        '@tailwindcss/postcss': {},
        '@ottabase/ui-tailwind/space-compat.cjs': {},
    },
};
```

There is no `tailwind.config`. Tailwind 4 is set up in CSS.

## Quick example

```css
/* src/styles/globals.css */
@import '@ottabase/ui-tailwind/styles/tailwind.base.css';
@import '@ottabase/ui/styles.css';

@source '../../../../packages/*/src/**/*.{js,ts,jsx,tsx}';
@source '../../../../packages/ui/components';
@source not '../../../../packages/**/__tests__';
```

```tsx
export function Notice() {
    return <p className="rounded-lg border bg-card p-4 text-success-text shadow-sm">Saved</p>;
}
```

`@source` names the packages whose classes Tailwind should look for. It finds the files of your app by itself, but no
others. When a component from a package has no style, this line is the first thing to check. A path with a star needs
the file endings.

The colours come from the brand while the app runs, so they change with it, and in the dark.

## Classes for your brand

| Group     | Classes                                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| Surfaces  | `bg-background`, `bg-card`, `bg-popover`, `bg-muted`, `bg-accent`, `bg-sidebar`, `bg-overlay`                               |
| Text      | `text-foreground`, `text-subtle-foreground`, `text-muted-foreground`, `text-faint-foreground`, from strong to weak          |
| Brand     | `bg-primary`, `bg-primary-hover`, `bg-primary-active`, `text-primary-foreground`                                            |
| States    | `success`, `warning`, `destructive`, `info`, `smoke`, `neutral`, each also with `-foreground`, `-text`, `-soft` and `-line` |
| Charts    | `chart-1` to `chart-8`, `chart-grid`, `chart-axis`, `chart-label`                                                           |
| Corners   | `rounded`, `rounded-sm` to `rounded-2xl`, `rounded-full`                                                                    |
| Type      | `text-xs` to `text-9xl`, `font-sans`, `font-heading`, `font-mono`, `font-handwriting`                                       |
| Shadows   | `shadow`, `shadow-xs` to `shadow-xl`                                                                                        |
| Space     | `p-section`, `gap-card`, `m-element`                                                                                        |
| Lines     | `border` and `divide-x` in the width of the theme, `border-strong`                                                          |
| Movement  | `duration-fast`, `duration-normal`, `duration-slow`, `ease-theme`, `animate-page-in`, `animate-shimmer`, `animate-live`     |
| Layers    | `z-header`, `z-sticky`, `z-dropdown`, `z-overlay`, `z-modal`, `z-popover`, `z-toast`                                        |
| Long text | `prose`, in the colours of the brand, light and dark                                                                        |

- The names match: `bg-primary` reads `--primary`, `rounded-lg` reads `--radius-lg`, and `text-lg` reads `--text-lg`,
  with `--text-lg-lh` for the height of a line and `--text-lg-ls` for the space between letters.
- A part of a colour works too: `bg-primary/50`.
- For a pointer resting on something, use `bg-primary-hover`, not `bg-primary/90`. Seen through, the text on it gets
  hard to read.
- `dark:` follows the class `dark` on the page, not the system.
- All else is plain Tailwind: `bg-red-500`, `p-4`, `md:`, `container`.
- `animate-in`, `fade-in` and the like come from `tw-animate-css`.

## Add a token of your own

Put it into the stylesheet of your app, in the same way:

```css
@theme inline reference {
    --color-highlight: hsl(var(--highlight));
}
```

With `inline`, a class reads the variable where it is used. So dark mode works, and so does another brand on part of a
page. With `reference`, Tailwind does not write the name into the page, where it could hide the variable of the brand.

## Move from Tailwind 3

| Before                              | Now                                    |
| ----------------------------------- | -------------------------------------- |
| `outline-none`                      | `outline-hidden`                       |
| `backdrop-blur-sm`, `backdrop-blur` | `backdrop-blur-xs`, `backdrop-blur-sm` |
| `bg-gradient-to-r`                  | `bg-linear-to-r`                       |
| `grid-cols-[1fr,340px]`             | `grid-cols-[1fr_340px]`                |
| `bg-[--brand]`                      | `bg-(--brand)`                         |

- `shadow-*` and `rounded-*` keep their names here.
- `leading-*` and `tracking-*` now hold at every width. A later `md:text-3xl` no longer resets them.
- Borders are grey, placeholders are grey and buttons have a hand as the pointer, as before.

### Space between

Tailwind 3 put the space of `space-y-4` above each child after the first. Tailwind 4 puts it below each child but the
last. That differs for labels, badges and links that look like buttons. `space-compat.cjs` brings the old way back,
which the layouts here were made for. Without it, some stacks are a few pixels tighter. In new code, use `flex` or
`grid` with `gap`.

## Limits

- `@tailwindcss/forms` is left out on purpose: it would paint its own blue over the brand. Fields get their look from
  `@ottabase/ui`.
- `divide-x-reverse` and `divide-y-reverse` do nothing.
