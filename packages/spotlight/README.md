# @ottabase/spotlight

Opens a search box over the page, from a key or a button, and goes where people pick. Reach for it when people should
get to a page or an action without looking through menus.

For a list to type into inside a page, use `Command` from [`@ottabase/ui`](../ui/README.md).

## Install

Every app made from the `web` template has it. It opens with Ctrl+K, Cmd+K or `/`, and finds the pages of the app, those
of the admin, the blog's posts and a few actions. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/spotlight@workspace:*" "@ottabase/ui@workspace:*" \
    @radix-ui/react-dialog @tabler/icons-react
```

There, let Tailwind read the package, and put `SpotlightProvider` around the app:

```css
/* src/styles/globals.css */
@source '../../../../packages/spotlight/src';
```

```tsx
import { SpotlightProvider } from '@ottabase/spotlight/react';
import type { ReactNode } from 'react';

export const Providers = ({ children }: { children: ReactNode }) => (
    <SpotlightProvider shortcuts={['mod+k', '/']}>{children}</SpotlightProvider>
);
```

## Quick example

Add entries from any component. They are there for as long as the component is:

```tsx
import { useSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';

export function ReportCommands() {
    const navigate = useNavigate();
    const entries = useMemo<SpotlightResult[]>(
        () => [
            {
                id: 'reports',
                label: 'Reports',
                group: 'Pages',
                keywords: ['numbers', 'export'],
                suggested: true,
                onSelect: () => void navigate({ to: '/reports' as never }),
            },
        ],
        [navigate],
    );
    useSpotlightResults('reports', entries);
    return null;
}
```

Keep the list in `useMemo`, or it is added again on each render. Place the component inside the router, since it
navigates. otta-web's own entries are in `src/components/CommandPalette.tsx`. A new admin page is in there by itself.

## Search on the server too

Your entries answer at once. What a server finds is added under them when it arrives, and the row somebody is on stays
where it is:

```tsx
import { api } from '@/lib/api';
import { useSpotlightSource, type SpotlightResult } from '@ottabase/spotlight';

type Hit = { id: string; title: string; url: string };

async function findOrders(query: string, signal?: AbortSignal): Promise<SpotlightResult[]> {
    if (query.length < 2) return [];
    const hits = await api<Hit[]>('/api/find', { params: { q: query }, signal });
    return hits.map((hit) => ({
        id: hit.id,
        label: hit.title,
        group: 'Orders',
        onSelect: () => window.location.assign(hit.url),
    }));
}

export function OrderSearch() {
    useSpotlightSource('orders', findOrders);
    return null;
}
```

Keep the function outside the component, or in `useCallback`. One that fails is left out, and the rest is still shown.
Outside a component, give the provider `alsoSearch={[findOrders]}`.

## Search on the server alone

```tsx
import { api } from '@/lib/api';
import type { SpotlightResult } from '@ottabase/spotlight';
import { SpotlightProvider } from '@ottabase/spotlight/react';
import type { ReactNode } from 'react';

type Hit = { id: string; title: string; url: string };

async function search(query: string, signal?: AbortSignal): Promise<SpotlightResult[]> {
    const hits = await api<Hit[]>('/api/find', { params: { q: query }, signal });
    return hits.map((hit) => ({ id: hit.id, label: hit.title, onSelect: () => window.location.assign(hit.url) }));
}

export const Providers = ({ children }: { children: ReactNode }) => (
    <SpotlightProvider onSearch={search} minQueryLength={2}>
        {children}
    </SpotlightProvider>
);
```

`/api/find` stands for a route of yours. `signal` stops a search when people type on. An error is shown in the box.

With `onSearch`, only its answers are shown. Your own entries stay in the list before anything is typed.

## Open it from a button

```tsx
import { useSpotlight } from '@ottabase/spotlight';

export function SearchButton() {
    const { open, setOpen } = useSpotlight();
    return (
        <button type="button" aria-expanded={open} onClick={() => setOpen(true)}>
            Search
        </button>
    );
}
```

`toggle()` opens and closes it.

## Change the keys

In an app from the template, set them in `ottabase/ottabase.config.ts`:

```typescript
import { defineOttabaseConfig } from '@ottabase/config';

export default defineOttabaseConfig({
    appId: 'my-app',
    appName: 'My App',
    features: { spotlight: { enabled: true, shortcuts: ['mod+k', '/'] } },
});
```

In the box, the arrow keys move, Enter picks and Escape closes. On a touch screen there is a "Cancel" button.

A shortcut is one key, with `mod`, `shift` or `alt` before it: `mod+k`, `shift+/`, `alt+s`. `mod` is Cmd or Ctrl. A key
alone does nothing while somebody types in a field. One with `mod` works there too, but not in rich text, where Cmd+K
makes a link.

## Draw it yourself

```tsx
import { SpotlightProvider } from '@ottabase/spotlight/react';
import type { ReactNode } from 'react';

export const Providers = ({ children }: { children: ReactNode }) => (
    <SpotlightProvider
        renderResult={(result, _index, selected) => (
            <div className={selected ? 'rounded-md bg-accent p-3' : 'p-3'}>{result.label}</div>
        )}
        renderEmpty={(query) => <p className="p-8 text-center">No {query} here. Try another word.</p>}
    >
        {children}
    </SpotlightProvider>
);
```

`renderLoading` and `renderError` replace the other two states.

For a box of its own, with other entries, use `Spotlight` from `@ottabase/spotlight/react` with `open`, `onOpenChange`
and `defaultResults`. It also takes `className` and `overlayClassName`.

## Search a list of your own

```typescript
import { rankSpotlightResults, type SpotlightResult } from '@ottabase/spotlight';

const entries: SpotlightResult[] = [
    { id: 'cron', label: 'Scheduled tasks', keywords: ['cron'] },
    { id: 'queue', label: 'Queues' },
];
console.log(rankSpotlightResults(entries, 'cron')[0]?.label);
```

Each word must be found somewhere. The label counts most, then the keywords, then the description. Entries of a group
stay together. For an empty query you get those that are `suggested`, or all if none is.

`useSpotlightSearch({ onSearch, debounceMs, minQueryLength, onError, onSuccess })` is the waiting, stopping and error
handling for a field of your own. It gives `query`, `setQuery`, `results`, `isLoading`, `error` and `reset`.

## Reference

### Entry points

| Import                      | Holds                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `@ottabase/spotlight`       | `useSpotlight`, `useSpotlightResults`, `useSpotlightSource`, `useSpotlightSearch`, `rankSpotlightResults`, the types |
| `@ottabase/spotlight/react` | `SpotlightProvider`, `Spotlight`. Needs `@ottabase/ui`, Radix Dialog and Tabler icons                                |

### Fields of an entry

| Field          | Meaning                                                           |
| -------------- | ----------------------------------------------------------------- |
| `id`, `label`  | Required                                                          |
| `onSelect`     | What happens when somebody picks it                               |
| `description`  | More about it, beside the label                                   |
| `keywords`     | Other words that find it                                          |
| `group`        | The heading it is under                                           |
| `suggested`    | Shown before anything is typed. If no entry has it, all are shown |
| `fallback`     | Offered when nothing was found: a page to look on instead         |
| `icon`, `hint` | Before the label, and a short word at the end of the row          |

### Props of `SpotlightProvider`

| Prop                                                          | Meaning                                                                       | Default          |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------- |
| `enabled`                                                     | Whether the keys open it. `useSpotlight` opens it in any case                 | `true`           |
| `shortcuts`                                                   | The keys                                                                      | `['/']`          |
| `defaultResults`                                              | Entries that are always there                                                 | None             |
| `onSearch`                                                    | Searches somewhere else: `(query, signal)`                                    | The entries here |
| `alsoSearch`                                                  | A list of searches whose answers are added to the entries here                | None             |
| `searchDebounceMs`                                            | How long it waits after a key before it asks a server, in milliseconds        | 300              |
| `minQueryLength`                                              | How much to type before it searches                                           | 0                |
| `maxResults`                                                  | Rows at most                                                                  | 50               |
| `placeholder`                                                 | The text in the empty field                                                   | "Search"         |
| `emptyMessage`, `loadingMessage`, `errorMessage`              | The texts of the three states. The first can be a function of the typed words | In English       |
| `renderResult`, `renderEmpty`, `renderLoading`, `renderError` | Draw a part yourself                                                          | None             |
| `onQueryChange`                                               | Something was typed                                                           | None             |
| `onResultSelect`                                              | An entry was picked                                                           | None             |
| `onOpenChange`                                                | It was opened or closed, in whatever way                                      | None             |

### Helpers for a search route

`createApiSearchHandler({ api, endpoint, transform, params, queryParamName })` makes an `onSearch` from an API client.
`createApiSearchHandlerWithSignal({ endpoint, transform, baseUrl, getAuthToken })` uses `fetch` instead of your client.
Both stop a search that newer typing replaced, send the query as `q`, and expect a list as the answer.

## Limits

- `useSpotlight` throws outside the provider. `useSpotlightResults` and `useSpotlightSource` do nothing there.
