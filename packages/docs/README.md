# @ottabase/docs

Shows Markdown files as a documentation site inside your app: a list of pages, a filter, the page, and its sections
beside it. Reach for it when you have `.md` files that people should be able to read and search. The manual you are
reading is shown by it at `/docs`.

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/docs@workspace:*" "@ottabase/ui@workspace:*" "@ottabase/ui-code-highlight@workspace:*"
```

otta-web already has it.

## Quick example

```tsx
import { type DocsConfig } from '@ottabase/docs';
import { DocsLayout } from '@ottabase/docs/react';
import '@ottabase/docs/styles.css';
import { useState } from 'react';

const config: DocsConfig = {
    sources: [
        {
            label: 'Guides',
            basePath: 'guides',
            pages: [{ slug: 'start', title: 'Getting started', content: '# Getting started\n\nWelcome.' }],
        },
    ],
};

export function DocsPage() {
    const [slug, setSlug] = useState('guides/start');
    return <DocsLayout config={config} activeSlug={slug} onNavigate={setSlug} />;
}
```

It draws the whole frame under your header, so put no padding or maximum width around it. It takes its colours, corners
and speeds from the [brand](../brand-engine/README.md).

## Load the files

Vite can fetch each file when somebody opens it:

```typescript
import { fileNameToSlug, slugToTitle, type DocsSource } from '@ottabase/docs';

const files = import.meta.glob<string>('/../../docs/*.md', { query: '?raw', import: 'default' });

export const guides: DocsSource = {
    label: 'Guides',
    basePath: 'guides',
    pages: Object.entries(files).map(([sourcePath, content]) => {
        const slug = fileNameToSlug(sourcePath.split('/').pop() ?? '');
        return { slug, title: slugToTitle(slug), content, sourcePath };
    }),
};
```

Always give the `sourcePath`. With it, a link such as `../auth/README.md#setup` opens that page at that heading.

`group` puts a page under a heading in the list, `order` says where, and `description` is one line that the filter also
searches. otta-web keeps the order and the names of its docs in `src/pages/docs/docs-outline.ts`.

## Give each page an address

Pass `hrefFor`, and every way to a page becomes a real link that opens in a new tab:

```tsx
import type { DocsConfig } from '@ottabase/docs';
import { DocsLayout } from '@ottabase/docs/react';
import { useLocation, useNavigate } from '@tanstack/react-router';

export function DocsPage({ config }: { config: DocsConfig }) {
    const navigate = useNavigate();
    const slug = useLocation().pathname.replace(/^\/docs\/?/, '');
    const hrefFor = (to: string) => (to ? `/docs/${to}` : '/docs');
    return (
        <DocsLayout
            config={config}
            activeSlug={slug || undefined}
            onNavigate={(to) => navigate({ to: hrefFor(to) as string })}
            hrefFor={hrefFor}
        />
    );
}
```

The name of a file works too: `guides/DESIGN_SYSTEM.md` finds `guides/design-system`. An address that leads nowhere
offers the pages that come close.

## Search the text

The filter looks at names, addresses and descriptions, and sends nothing. For the text itself, give a `search`:

```typescript
import { createRemoteDocsSearch } from '@ottabase/docs';

export const search = createRemoteDocsSearch('https://mcp.ottabase.com/api/search', {
    limit: 8,
    resolveSlug: (path) => (path.startsWith('packages/') ? path.replace('/README.md', '') : undefined),
});
```

It is called 400 milliseconds after somebody stops typing, from three letters on, and the call before is cancelled.
`resolveSlug` turns a file's path into a page that you show. Results without one open in a new tab.

The server answers `GET <address>?q=<words>&limit=<number>` with
`{ "hits": [{ "id", "title", "heading", "excerpt", "url" }] }`. Any function will do instead, as long as it is
`(query, signal) => Promise<DocsSearchHit[]>`.

## What it can show

Headings, lists, task lists, tables, code, quotes, pictures and links, as GitHub does. Also:

- **Callouts**: `> [!NOTE]`, or a quote that starts with a bold label such as `> **Warning:**`. The labels are note,
  tip, important, warning, security, caution and danger.
- **Diagrams**: a code block without a language that is drawn with box characters.
- **HTML**: `<details>`, `<a>`, `<img>`, `<br>`, `<kbd>`, `<sub>`, `<sup>`, `<mark>` and the plain emphasis tags.
  Anything else is shown as text.

Write a pipe inside a table as `\|`.

## Reference

### Entry points

| Import                      | Holds                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `@ottabase/docs`            | The types, `useDocs`, `createRemoteDocsSearch` and helpers for slugs, titles and sections |
| `@ottabase/docs/react`      | `DocsLayout`, `DocsSidebar`, `MarkdownRenderer`, `TableOfContents`                        |
| `@ottabase/docs/styles.css` | All of the styles                                                                         |

### Props of `DocsLayout`

| Prop               | Meaning                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `config`           | The sources and options below                                                                                      |
| `activeSlug`       | The page to show                                                                                                   |
| `onNavigate(slug)` | Somebody chose a page. An empty text is the front page                                                             |
| `hrefFor(slug)`    | The address of a page. Without it there are buttons instead of links                                               |
| `home`             | What to show when no page is chosen. Without it, the first page                                                    |
| `notFound(at)`     | What to show for an address with no page. `at.slug` is the address, `at.suggestions` the pages with a similar name |
| `label`            | What the list is called on a phone. `Docs` if you say nothing                                                      |

### Options

| Option           | Meaning                                                                               | Default             |
| ---------------- | ------------------------------------------------------------------------------------- | ------------------- |
| `sources`        | `{ label, basePath, order, pages }`, one for each group of files                      | Required            |
| `theme`          | How dense: `compact`, `standard` or `spacious`. Readers can change it, and it is kept | `standard`          |
| `codeRenderMode` | `ui-code-highlight` with colours, `simple` with a copy button, `plain`                | `ui-code-highlight` |
| `sourceUrl`      | Your repository, up to the branch. Links to files that you do not show go there       | None                |
| `resolveImage`   | From a picture's path to its address                                                  | None                |
| `search`         | See above                                                                             | None                |

### Styles

Set these on `.otta-docs-layout`, or on `.otta-docs-theme-compact` and the like:

```css
.otta-docs-layout {
    --otta-docs-sidebar-width: 15.5rem;
    --otta-docs-toc-width: 13.5rem;
    --otta-docs-content-max-width: 38rem;
    --otta-docs-text: 1.0625rem;
    --otta-docs-leading: 1.65;
    --otta-docs-flow: 1.25rem;
}
```

`standard` follows the app's reading tokens where it sets them: `--reading-text`, `--reading-leading`,
`--reading-measure`, `--reading-ink`, `--reading-link`, `--reading-link-line`, `--reading-code-fill` and
`--reading-marker`. The legal pages and the blog read the same ones.

The list sticks under your header, whose height it reads from `--header-h`.

## Limits

- It is not MDX. Components in a file are shown as text.
- Without `sourceUrl`, a link to a file you do not show becomes plain text.
