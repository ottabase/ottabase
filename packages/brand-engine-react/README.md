# @ottabase/brand-engine-react

Brings the brand of the app into React: `useBrand()` gives a component the name, the logos and the theme, and
`LayoutResolver` puts the right frame around each page. Reach for it when a component needs the logo, or when you build
an app's frame.

What a brand is, and how to change one, is in [`@ottabase/brand-engine`](../brand-engine/README.md).

## Install

Every app made from the `web` template has it, wired in `src/providers/Providers.tsx` and `src/router.tsx`. To use it in
a package of your own, add `"@ottabase/brand-engine-react": "workspace:*"` to its dependencies.

## Quick example

```tsx
import { useBrand } from '@ottabase/brand-engine-react';

export function Logo() {
    const { config } = useBrand();
    if (!config) return null;
    return <img src={config.logos.primary} alt={config.brandName} height={28} />;
}
```

Colours and sizes do not come from here. They are already in the page as CSS variables.

In otta-web, use `useAppBrand()` from `src/hooks/useAppBrand.ts` for the name, tagline, logo and icon. It falls back to
the app's own name when the kit has none, and `<BrandName />` draws the result.

## Wire it into an app

The provider goes around the app, and the resolver around the pages:

```tsx
import { BrandPathSync, BrandProvider, LayoutResolver, type LayoutComponentProps } from '@ottabase/brand-engine-react';
import { tanstackRouterAdapter } from '@ottabase/brand-engine-react/routers';
import { Outlet, useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';

function Frame({ config, children }: LayoutComponentProps) {
    return (
        <>
            {config.header !== 'none' && <header>…</header>}
            <main>{children}</main>
        </>
    );
}

export const App = ({ children }: { children: ReactNode }) => <BrandProvider appId="my-app">{children}</BrandProvider>;

export function Root() {
    const { pathname } = useLocation();
    return (
        <>
            <BrandPathSync pathname={pathname} />
            <LayoutResolver router={tanstackRouterAdapter} layoutComponent={Frame}>
                <Outlet />
            </LayoutResolver>
        </>
    );
}
```

- `BrandProvider` loads the brand once. After that it works out by itself which kit and layout a page has.
- `BrandPathSync` tells it that the address changed. It must be inside the router.
- `LayoutResolver` gives your frame the layout of the page as `config`. The fields are in
  [`@ottabase/ottalayout`](../ottalayout/README.md#the-fields-of-a-layout). It also makes `useLayoutMeta` and
  `SlotContent` work.

The provider puts custom CSS in the page, but not the variables. otta-web does that in one component, with
`applyBrandTheme(config.themeLight, config.themeDark)` from `@ottabase/brand-engine/dom`.

For another router, pass any object with a `usePathname` hook. Without `router`, the resolver reads the browser's
address, and notices the back button only.

## Show the brand from the first paint

The Worker of otta-web writes the stylesheet and the whole brand into the HTML. The provider takes it from there as
`initialConfig` and asks for nothing. That is why no page flashes in the wrong colours.

Two functions have to agree for this: `resolveConfigForPath` here and `resolveConfigFromFull` in the Worker. When you
change one, change the other. The test `src/__tests__/brand-theme-parity.test.ts` in otta-web compares them.

After somebody edits the brand, call `refresh()` from `useBrand()`. Do not reload the page.

## Replace a component

First try CSS: [each component has a `data-slot`](../brand-engine/README.md#restyle-a-component). When the HTML has to
be different, give your own, which gets the same props:

```tsx
import { BrandComponentsProvider } from '@ottabase/ui/brand-components';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

function ShinyButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button {...props}>
            <span className="shine" />
            {children}
        </button>
    );
}

export const Branded = ({ children }: { children: ReactNode }) => (
    <BrandComponentsProvider overrides={{ button: ShinyButton }}>{children}</BrandComponentsProvider>
);
```

This works for `button`, `badge`, `card` and `input`.

## Reference

### Entry points

| Import                                 | Holds                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| `@ottabase/brand-engine-react`         | `BrandProvider`, `useBrand`, `BrandPathSync`, `LayoutResolver`, `resolveConfigForPath` |
| `@ottabase/brand-engine-react/routers` | `tanstackRouterAdapter`                                                                |

### Props of `BrandProvider`

| Prop            | Meaning                                                   | Default      |
| --------------- | --------------------------------------------------------- | ------------ |
| `apiEndpoint`   | Where the brand comes from                                | `/api/brand` |
| `appId`         | Which app                                                 | None         |
| `initialConfig` | The brand, if the page already has it. Nothing is fetched | None         |
| `fallbackTheme` | A theme to use when loading failed                        | None         |

### What `useBrand` returns

`config`, `isLoading`, `error` and `refresh()`. `config` is null while the brand loads, and holds:

| Field                                       | Meaning                                              |
| ------------------------------------------- | ---------------------------------------------------- |
| `brandName`, `tagline`                      | The words                                            |
| `logos`                                     | `primary`, `dark`, `icon`, `ogImage` and `emailLogo` |
| `theme`                                     | The theme of this page, light or dark as it is now   |
| `themeLight`, `themeDark`                   | Both                                                 |
| `layoutTemplateId`, `layoutTemplatesMap`    | The layout of this page, and all of them             |
| `menuSlots`                                 | Which menu goes where                                |
| `allowDarkModeToggle`, `defaultColorScheme` | Whether people may switch, and what they start with  |
| `hideOttabaseBranding`, `customCss`         | As set in the kit                                    |

## Limits

- The brand is fetched up to four times when the Worker does not answer or answers 502, 503 or 504. Then `error` is set,
  and without a `fallbackTheme` the `config` stays null.
- Light and dark follow the class `dark` on `<html>`. The provider reads that class, and does not set it.
