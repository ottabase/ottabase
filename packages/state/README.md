# @ottabase/state

Keeps what the whole app needs to know in one place in the browser: who is signed in, which organization they work in,
the language, the sidebar. It is a thin layer on [Jotai](https://jotai.org).

What comes from the server belongs in the [data hooks](../ottaorm/README.md) instead, which load it again when it
changes.

## Install

Every app made from the `web` template has it, in `src/ottabase/state/appState.ts`. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/state@workspace:*" jotai
```

## Quick example

```tsx
import { organizationIdAtom, userAtom } from '@/ottabase/state/appState';
import { useAtomValue } from 'jotai';

export function Greeting() {
    const user = useAtomValue(userAtom);
    const organizationId = useAtomValue(organizationIdAtom);
    if (!user) return null;
    return <p title={organizationId ?? undefined}>Hello, {user.name}</p>;
}
```

A component draws again only when a value it reads has changed.

`useAtomValue` reads, `useSetAtom` changes, and `useAtom` does both. In otta-web the session sets the user, the
organization and the language, so do not set those yourself. After you change somebody's profile, call
`refreshSession()` from [`useSession`](../auth/README.md).

## Set it up

```typescript
import { createAppState, type BaseUser } from '@ottabase/state';
import { createStore } from 'jotai';

interface AppUser extends BaseUser {
    role?: string;
}

const { atoms, appStateAtom, createAtom } = createAppState<AppUser>({
    appName: 'My App',
    initialState: { language: 'en' },
});

export const globalStore = createStore();
export const { userAtom, organizationIdAtom, languageAtom } = atoms;
export { appStateAtom, createAtom };
```

Put the provider around the app:

```tsx
import { ProviderState } from '@ottabase/state';
import { createStore } from 'jotai';
import type { ReactNode } from 'react';

const store = createStore();
export const State = ({ children }: { children: ReactNode }) => <ProviderState store={store}>{children}</ProviderState>;
```

With a store of your own, code outside React can use the values too: `globalStore.get(userAtom)`.

## Add something of your own

Use Jotai as it is. There is no need to go through this package:

```typescript
import { atomWithStorage } from 'jotai/utils';

export const compactAtom = atomWithStorage('my-app.compact', false);
```

## Reference

### Values

Each has an atom, `userAtom` for `user`, and so on:

| Value             | Type                                                | At the start   |
| ----------------- | --------------------------------------------------- | -------------- |
| `user`            | A user with `id`, `email`, `name`, `image`, or null | None           |
| `isAuthenticated` | Yes or no                                           | No             |
| `appId`           | Text                                                | None           |
| `organizationId`  | Text or null                                        | None           |
| `language`        | Text                                                | `en`           |
| `theme`           | `light` or `dark`                                   | `light`        |
| `themeInfo`       | `{ name, layout }`                                  | `default`      |
| `sidebarState`    | `{ isOpen, isCollapsed, width }`                    | Open, 250 wide |
| `scale`, `zoom`   | Number                                              | 1              |
| `isLoading`       | Yes or no                                           | No             |

`appName` has no atom of its own. `createAtom('appName')` makes one.

### Exports

`createAppState`, `ProviderState` with `store` and `initialValues`, and the types.

## Limits

- Nothing is kept when the page is loaded again. Use `atomWithStorage` for that.
- `theme` does not switch the page to dark. In otta-web, `next-themes` does that.
