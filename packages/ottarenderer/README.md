# @ottabase/ottarenderer

This package shows what people wrote in [`@ottabase/ottaeditor`](../ottaeditor/README.md): it turns the saved blocks
into a finished article in your app's type and colours. Use it for posts, changelogs and pages, and for HTML that comes
from somewhere else. It removes anything unsafe on the way.

```tsx
import { OttaRenderer, type RendererData } from '@ottabase/ottarenderer';
import '@ottabase/ottarenderer/styles';

export function Article({ content }: { content: RendererData }) {
    return <OttaRenderer data={content} as="article" />;
}
```

To install it, add `"@ottabase/ottarenderer": "workspace:*"` to your app. For code blocks, import
`@ottabase/ui-code-highlight/styles.css` once. The page around it decides the width. Give it no `prose` class, card or
padding. The demo is at `/demo/renderer`.

| Prop         | What it does                                                                 |
| ------------ | ---------------------------------------------------------------------------- |
| `data`       | What the editor saved. `null` shows nothing                                  |
| `ugc`        | For content by people you do not vouch for. See below                        |
| `renderers`  | Your own components for blocks                                               |
| `injections` | Things to put between blocks                                                 |
| `as`         | `div`, `article` or `section`. `div` by default                              |
| `className`  | Added to the root. `ottarenderer--sm` and `ottarenderer--lg` change the size |

`hasBlocks(data)` tells you whether there is anything to show.

## Let pictures open full screen

Put the renderer inside a `MediaLightboxProvider` from [`@ottabase/medialibrary`](../medialibrary/README.md). Its
pictures, galleries and films then open in the viewer.

Pictures from your own storage load in the size that fits, for a column of up to 48rem. Their addresses are made from
the setting `configureMedia({ publicUrl })` in [`@ottabase/utils/media`](../utils/README.md#show-a-stored-file), which
the web app makes for you.

## Show content by strangers

Set `ugc` when the writers are not yours, such as the posts of a customer's organization. Every link then says
`rel="ugc nofollow noopener"`, so your site does not vouch for it.

```tsx
<OttaRenderer data={post.content} ugc={Boolean(post.organizationId)} />
```

## Put something between the blocks

```tsx
<OttaRenderer data={content} injections={[{ index: 3, component: <Newsletter /> }]} />
```

It stands before the block at `index`, counted from 0. An index past the end puts it last.

## Show a block of your own

```tsx
import { blockRenderers, Inline, OttaRenderer, type BlockRenderer, type RendererData } from '@ottabase/ottarenderer';

const Note: BlockRenderer<{ text: string }> = ({ data }) => (
    <aside className="note">
        <Inline html={data.text} />
    </aside>
);

const renderers = { ...blockRenderers, note: Note };

export function Article({ content }: { content: RendererData }) {
    return <OttaRenderer data={content} renderers={renderers} />;
}
```

The same way you replace a built-in block. Never put a value from the content straight into the page:

| Use                         | For                                                                              |
| --------------------------- | -------------------------------------------------------------------------------- |
| `Inline`                    | Text with bold, links, code, marks and spoilers. Other tags go, their words stay |
| `inlineToText(html)`        | The same without any marks                                                       |
| `safeUrl(url)`              | An address for `src` or `href`, or `null` when it is not safe                    |
| `useLinkRel()`              | The right `rel` for a link, also in content by strangers                         |
| `useHeadingId(block, text)` | The `id` of a heading, unique on the page                                        |
| `BlockList`                 | Blocks inside a block                                                            |

## Show HTML

```tsx
import { HtmlRenderer } from '@ottabase/ottarenderer';

<HtmlRenderer content={importedHtml} />;
```

It is cleaned first, and looks like the rest. `ugc` works here too.

## What it can show

Every block of the editor, listed in [`@ottabase/ottaeditor`](../ottaeditor/README.md#the-blocks). A type it does not
know shows nothing.

- Headings get an `id` made from their words, so you can link to them and build a table of contents. A second heading
  with the same words gets another one.
- `list` takes the forms that all versions of the Editor.js list have saved.
- A wide table scrolls in its own frame.
- `faq`, `review`, `testimonial` and `cta` also add structured data for search engines.
- Spoilers are readable for search engines, so do not hide secrets in them.
- An `image` whose data is not a stored picture or an address shows nothing.

## Make content in code

Content is `{ blocks: [{ type, data }] }`. The package exports the type of each `data`, such as `FaqData` and
`ReviewData`. A picture is a stored file from `storedFileOf()`, or an address:

| Block                              | Fields for pictures and files                                    |
| ---------------------------------- | ---------------------------------------------------------------- |
| `image`, `imageHotspots`, `review` | `image`                                                          |
| `beforeAfter`                      | `before`, `after`                                                |
| `mediaEmbed`                       | `media`, with `mimeType` or `mediaKind`                          |
| `mediaGallery`                     | `items`, each with `media`, `alt`, and `mimeType` or `mediaKind` |
| `testimonial`                      | `authorAvatar`, `companyLogo`                                    |

```tsx
import { OttaRenderer } from '@ottabase/ottarenderer';
import type { StoredFile } from '@ottabase/utils/media';

export function Harbour({ image }: { image: StoredFile }) {
    return <OttaRenderer data={{ blocks: [{ type: 'image', data: { image, alt: 'The harbour at dawn' } }] }} />;
}
```

## Change how it looks

Everything follows the app's theme. Three measures come from your page. Set them on any element around the renderer:

| Variable         | What it sets                                                             | Without it          |
| ---------------- | ------------------------------------------------------------------------ | ------------------- |
| `--otta-measure` | How wide the text runs. Pictures, code and tables keep the full column   | The column          |
| `--otta-bleed`   | How far a stretched picture or table may go past the column on each side | 0                   |
| `--otta-surface` | The colour token behind the content, such as `var(--card)`               | `var(--background)` |

The rest you set on `.ottarenderer`:

```css
.ottarenderer {
    --otta-text: 1.125rem; /* the size of the words */
    --otta-leading: 1.7;
    --otta-flow: 1.5rem; /* between blocks */
    --otta-flow-section: 3rem; /* above a heading */
    --otta-radius: 0.5rem;
}
```

To reach one kind of block, use its class or attribute: `.otta-block--quote`, `[data-block='quote']`, and
`.otta-quote__text` for one of its parts.
