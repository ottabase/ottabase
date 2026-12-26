# @ottabase/og

Draws the picture that X, LinkedIn, Slack and iMessage show for a link to your app: 1200 by 630 pixels, with a title and
your brand. Reach for it when pages without a picture of their own should look good when somebody shares them.

otta-web uses it for blog posts without a hero image. The pictures of a landing site are made in
[its editor](../ottalanding/README.md#make-the-picture-for-shared-links).

## Install

```bash
pnpm otta add og my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/og.ts` and the line in
the package list. otta-web already has it, and no preset does. It has no tables.

It draws with Cloudflare's Browser Rendering, so the Worker needs the binding `OBCF_BROWSER`. otta-web has it.

## Quick example

Where you write the head of a page:

```typescript
import { ogImageUrl } from '@ottabase/og';

const { origin } = new URL(request.url);
const image = await ogImageUrl(
    origin,
    { title: 'Why we moved to D1', eyebrow: 'Blog', author: 'Ada' },
    env.AUTH_SECRET,
);
const tags = `<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">`;
```

The address is signed, so nobody can have your app draw something else. The first visit draws the picture and keeps it
in R2. Later ones read it from there.

## Say what is on it

| Field                  | Holds                                         | Up to          |
| ---------------------- | --------------------------------------------- | -------------- |
| `title`                | The title. Required                           | 200 characters |
| `subtitle`             | A line below                                  | 300 characters |
| `eyebrow`              | A small line above, such as "Blog"            | 60 characters  |
| `author`, `date`       | At the foot. Write the date as it should look |                |
| `siteName`, `domain`   | Whose it is                                   |                |
| `logoUrl`              | A logo at the foot                            |                |
| `imageUrl`             | A picture behind the text, darkened           |                |
| `accent`, `background` | Colours, as `#rrggbb`                         |                |
| `theme`                | `light` or `dark`                             |                |

`ogImageUrl` cuts words that are longer and ends them with "…".

What every card has in common belongs into `defaults` of the composition. otta-web takes the name, the logo and the
colour from the [brand kit](../brand-engine/README.md) there. Then a new logo needs no new addresses.

The card is made to be read at 300 pixels wide, as a chat shows it. When a title is long, `eyebrow` and `subtitle` are
left out, and `domain` gives way to `author` and `date`.

## Make a look of your own

```typescript
import { createOgPackage, escapeHtml, type OgTemplate } from '@ottabase/og';

const template: OgTemplate = (card) => `<!doctype html>
<body style="width:1200px;height:630px;margin:0">
    <h1>${escapeHtml(card.title)}</h1>
</body>`;

export const ogPackage = createOgPackage<CloudflareEnv>({
    getBrowserBinding: (env) => env.OBCF_BROWSER,
    getBucket: (env) => env.OBCF_R2,
    secret: (env) => env.AUTH_SECRET,
    template,
    version: 'acme-1',
});
```

Change `version` whenever you change the template, or the old pictures stay. Pass everything through `escapeHtml`.

To keep the look and change the font, use `createOgTemplate({ fontCss, fontFamily })` as the template.

Look at a card as HTML under `/api/og/preview`, with the rest of the address as in `/api/og/image`.

## Reference

### Options of `createOgPackage`

| Option                | Meaning                                                                                | Default      |
| --------------------- | -------------------------------------------------------------------------------------- | ------------ |
| `getBrowserBinding`   | The browser                                                                            | Required     |
| `secret`              | Signs the addresses                                                                    | Required     |
| `getBucket`           | Where pictures are kept. Without it, each visit draws                                  | None         |
| `defaults`            | Fields for every card                                                                  | None         |
| `template`, `version` | Another look                                                                           | The built-in |
| `templates`           | Picks a template for each request. A package can do it with `registerOgTemplateSource` | None         |
| `prefix`              | Where in the bucket                                                                    | `og/`        |
| `maxAge`              | How many seconds a browser may keep it                                                 | One day      |
| `open`                | Draws without a signature. For your own machine only                                   | `false`      |
| `basePath`            | Where the routes are                                                                   | `/api/og`    |

### Routes

| Route                 | Does                                                                         |
| --------------------- | ---------------------------------------------------------------------------- |
| `GET /api/og/image`   | The picture. 403 without a good signature, 400 for a field that is not right |
| `GET /api/og/preview` | The same as HTML. Scripts in it do not run                                   |

Both answer 503 when the browser or the secret is missing, and `/image` 502 when drawing failed.

## Limits

- Each new card costs one session of Browser Rendering.
- A new secret makes all earlier addresses invalid. Pages that are drawn again get new ones.
