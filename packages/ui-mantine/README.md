# @ottabase/ui-mantine

Puts [Mantine](https://mantine.dev) on a page and dresses it in your brand. Reach for it when Mantine has a part that
[`@ottabase/ui`](../ui/README.md) does not, or when you bring a screen over from a Mantine app.

See it at `/demo/mantine` in otta-web.

## Install

Every app made from the `web` template has it, with Mantine. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/ui-mantine@workspace:*" \
    @mantine/core @mantine/hooks @mantine/modals \
    @mantine/notifications @mantine/carousel
```

Take the versions of Mantine that `pnpm-workspace.yaml` names.

## Quick example

```tsx
import { Stepper } from '@mantine/core';
import { ProviderUIMantine } from '@ottabase/ui-mantine';
import { useTheme } from 'next-themes';

export function OrderPage() {
    const { resolvedTheme } = useTheme();
    return (
        <ProviderUIMantine colorScheme={resolvedTheme === 'dark' ? 'dark' : 'light'}>
            <Stepper active={1}>
                <Stepper.Step label="Paid" />
                <Stepper.Step label="Packed" />
                <Stepper.Step label="Sent" />
            </Stepper>
        </ProviderUIMantine>
    );
}
```

Put it around one page that loads by itself, not around the app. Then no other page loads Mantine.

Always pass `colorScheme`. The provider does not know which theme your app is in.

## Decide which library to take

- What `@ottabase/ui` has: take it from there.
- One part that it does not have: take Mantine, on that page.
- A screen from a Mantine app: keep it as it is, and move it over later or never.
- Dialogs, menus and notices: take them from `@ottabase/ui`. Two libraries that both hold the focus get in each other's
  way.

## Change how it looks

Without a `baseTheme` it follows the [brand](../brand-engine/README.md): colours, fonts, corners and shadows, in light
and in dark. Change the brand kit, and the Mantine parts change with it. Which value goes where is in
`provider/appTheme.ts`.

To change a detail, put your own theme on top. It wins over everything else:

```tsx
import { ProviderUIMantine } from '@ottabase/ui-mantine';
import type { ReactNode } from 'react';

const theme = { components: { Button: { defaultProps: { radius: 'xl' } } } };

export const Rounder = ({ children }: { children: ReactNode }) => (
    <ProviderUIMantine colorScheme="light" themeOverride={theme}>
        {children}
    </ProviderUIMantine>
);
```

Keep the theme outside the component, as here, or it is worked out again on each render.

For a page that should not look like the rest, there are five whole themes. Name one as `baseTheme`:

| Theme              | Main colour |
| ------------------ | ----------- |
| `mantine-slate`    | Slate       |
| `mantine-graphite` | Grey        |
| `mantine-azure`    | Blue        |
| `mantine-aurora`   | Violet      |
| `mantine-artisan`  | Burgundy    |

They do not follow the brand.

## Keep it to one part of a page

Mantine writes its variables on the whole page. When a part of the page has a brand of its own, give that element an
attribute and name it as `scope`:

```tsx
import { Slider } from '@mantine/core';
import { ProviderUIMantine } from '@ottabase/ui-mantine';

export const Corner = () => (
    <ProviderUIMantine colorScheme="light" scope="[data-corner]">
        <div data-corner="">
            <Slider defaultValue={40} />
        </div>
    </ProviderUIMantine>
);
```

What opens over the page, such as a dropdown, is outside that element. Give it `withinPortal: false` to keep it inside.

## Reference

### Props of `ProviderUIMantine`

| Prop            | Meaning                                                      | Default          |
| --------------- | ------------------------------------------------------------ | ---------------- |
| `colorScheme`   | `light` or `dark`                                            | Mantine's own    |
| `baseTheme`     | `app`, or one of the five themes                             | `app`            |
| `themeColors`   | More colours by name, ten shades each, for `color` on a part | None             |
| `primaryColor`  | Which colour is the main one                                 | That of the look |
| `scale`         | Makes everything larger or smaller                           | 1                |
| `themeOverride` | Your own theme, on top of all this                           | None             |
| `scope`         | The element that carries Mantine's variables                 | The page         |

The provider also brings Mantine's `modals` and `notifications`, at the top right and five at most.

### Exports

| Export                                                                               | What it is                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| `ProviderUIMantine`                                                                  | The provider. Also from `@ottabase/ui-mantine/provider` |
| `mantineApp`                                                                         | The look that follows the brand                         |
| `mantineSlate`, `mantineGraphite`, `mantineAzure`, `mantineAurora`, `mantineArtisan` | The five themes, as a start for your own                |
| `createMantineTheme(config, theme)`                                                  | Your settings and one of these, made into one theme     |
| `validateMantineThemeConfig(config)`                                                 | What is wrong with such settings, as a list             |

A few parts and hooks of Mantine are here too, such as `Button`, `Card`, `Stack` and `useDisclosure`. Import all others
from Mantine.

## Limits

- Do not import `@mantine/core/styles.css`. It restyles the text, buttons and fields of the whole app, until the page is
  loaded again. The provider brings the styles of all parts without that.
- After an upgrade of Mantine, run the tests of this package. They tell you when a new part has no styles yet.
- Class names such as `mantine-Button-root` are not written, so CSS for them does nothing.
- CSS of your own with Mantine's `rem()`, `light-dark()` or its mixins needs
  [`postcss-preset-mantine`](https://mantine.dev/styles/postcss-preset/).
