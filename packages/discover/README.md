# @ottabase/discover

Tells search engines and AI assistants what your product is, from one list of facts: a `robots.txt` that welcomes them,
a sitemap, structured data for Google, and a file with the facts themselves. Reach for it when you have a public site
for a product.

The format of that file is [`@ottabase/context`](../context/README.md). This package publishes it.

## Install

In a Worker app:

```bash
pnpm otta add discover my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/discover.ts`, which you
fill in as below, and the line in the package list. No preset has it, and it has no tables.

In a Next.js app, add it as a dependency and to `transpilePackages`, because it is TypeScript source:

```bash
pnpm --filter ./apps/my-app add "@ottabase/discover@workspace:*"
```

`apps/otta-landing` already has it, with the facts taken from the site settings and the home page.

## Quick example

Write the facts once:

```typescript
// ottabase/product.ts
import { defineProduct } from '@ottabase/discover';

export const product = defineProduct({
    name: 'Acme',
    url: 'https://acme.example',
    tagline: 'Invoices that send themselves.',
    whatItIs: 'Acme writes, sends and chases your invoices.',
    whoItIsFor: 'freelancers who hate paperwork',
    features: ['Recurring invoices', 'Reminders', 'Bank matching'],
    pricing: {
        plans: [
            { name: 'Free', price: 'free' },
            { name: 'Pro', price: 15, currency: 'USD', period: 'month' },
        ],
    },
    launched: '2026-03-01',
});
```

`defineProduct` shortens what is too long and drops what it cannot use, such as a relative address. It throws only
without a name or an address. A fact you leave out stays out everywhere.

## Publish them from a Worker

```typescript
// ottabase/packages/discover.ts
import { createDiscoverPackage } from '@ottabase/discover/manifest';
import { product } from '../product';

export const discoverPackage = createDiscoverPackage<CloudflareEnv>({
    facts: product,
    robots: (env) => ({
        closed: env.ENVIRONMENT !== 'production',
        sitemap: 'https://acme.example/sitemap.xml',
        disallow: ['/api/', '/admin/'],
    }),
    sitemap: async () => [{ url: 'https://acme.example/' }],
});
```

Your site now answers `/robots.txt`, `/.well-known/otta.json` and `/sitemap.xml`. Each option can also be a function of
`env`, so the facts may come from the database.

## Publish them from Next.js

Three small files. The sitemap needs nothing from here, because Next.js writes one from `app/sitemap.ts`.

```typescript
// app/robots.ts
import { discoverRobots } from '@ottabase/discover/next';

export default function robots() {
    return discoverRobots({ sitemap: 'https://acme.example/sitemap.xml', disallow: ['/api/'] });
}
```

```typescript
// app/.well-known/otta.json/route.ts
import { ottaJsonHandler } from '@ottabase/discover/next';
import { product } from '../../../lib/product';

export const GET = ottaJsonHandler(() => product);
```

```tsx
// app/page.tsx
import { ProductJsonLd } from '@ottabase/discover/next';
import { product } from '../lib/product';

export default function Home() {
    return <ProductJsonLd facts={product} />;
}
```

Put `ProductJsonLd` on the home page only.

## Decide which crawlers may come

On a site that is not `closed`, the crawlers behind search are always allowed, each by name: those of ChatGPT,
Perplexity, Claude, Google, Bing, Apple and DuckDuckGo. Those that collect text to train models are allowed too, until
you say `training: 'block'`.

Cloudflare has its own switches for AI crawlers, in the dashboard, and they win over the file. Look at both.

## Keep some facts to yourself

`neverClaim` and `brief` are for tools that write about your product. The public file always leaves them empty. To let a
tool read them, give it a key:

```typescript
import { createDiscoverPackage } from '@ottabase/discover/manifest';
import { product } from '../product';

type KeysEnv = { FACTS_KEY_PRESS: string; FACTS_KEY_ADS: string };

export const discoverPackage = createDiscoverPackage<KeysEnv>({
    facts: product,
    owner: (env) => [env.FACTS_KEY_PRESS, env.FACTS_KEY_ADS],
    visibility: 'private',
});
```

- The tool reads `/.well-known/otta.json?key=<its key>`. Make a long random key for each tool, and store it as a secret.
  Take one off the list to shut that tool out.
- With `visibility: 'private'`, nobody without a key sees the file: they get a 404. Leave the option out, and everybody
  gets the public file, also with a wrong key.

## Take the brand from your theme

```typescript
import { brandFromTheme } from '@ottabase/discover';
import { getThemeByName, registerBuiltInThemes } from '@ottabase/brand-engine';

registerBuiltInThemes();
const theme = getThemeByName('verdant');
export const brand = theme && brandFromTheme(theme, { logo: 'https://acme.example/logo.png' });
```

Give the result to `defineProduct` as `brand`.

## What is left for you

1. After you deploy, open `/robots.txt` as a stranger would.
2. Put your prices and features on a page as plain text. Many crawlers do not run scripts.
3. Use the same description everywhere you list the product. `canonicalParagraph(product)` writes one.
4. Add the site to Google Search Console and Bing Webmaster Tools, and give them the sitemap.

## Reference

### Entry points

| Import                        | Holds                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `@ottabase/discover`          | `defineProduct`, the functions below, and what is needed from `@ottabase/context` |
| `@ottabase/discover/manifest` | `createDiscoverPackage`                                                           |
| `@ottabase/discover/next`     | `discoverRobots`, `ottaJsonHandler`, `ProductJsonLd`                              |

### Options of `robots`

| Option     | Meaning                                                                | Default |
| ---------- | ---------------------------------------------------------------------- | ------- |
| `sitemap`  | The complete address of the sitemap                                    | None    |
| `disallow` | Paths for nobody                                                       | None    |
| `allow`    | Paths inside those that crawlers need after all, such as your pictures | None    |
| `training` | `allow` or `block`                                                     | `allow` |
| `closed`   | Keeps everybody out, for a preview or a test site                      | `false` |

### Functions

| Function                                     | Gives                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------- |
| `robotsTxt(options)`, `robotsRules(options)` | The file, or its rules as data                                            |
| `sitemapXml(entries)`                        | The sitemap                                                               |
| `ottaJson(facts, { from, scope })`           | The facts as a document                                                   |
| `jsonLd(facts)`, `jsonLdScript(facts)`       | Organization, WebSite and SoftwareApplication, as data or as a script tag |
| `canonicalParagraph(facts)`                  | One paragraph that says what the product is                               |
| `llmsTxt(facts, sections)`                   | An `llms.txt`. Worth it for developer documentation only                  |

### Routes

| Route                        | Kept for     | Answers                                                               |
| ---------------------------- | ------------ | --------------------------------------------------------------------- |
| `GET /robots.txt`            | One hour     | The rules                                                             |
| `GET /sitemap.xml`           | One hour     | The sitemap, when you gave entries                                    |
| `GET /.well-known/otta.json` | Five minutes | The facts, 404 when there are none. 304 to a matching `If-None-Match` |

The health check is `discover:facts`. It fails while there are no facts.

## Limits

- The key is part of the address, so it shows in your own request logs. If one gets out, take it off the list.
- Nobody promises that an assistant will name your product. This makes sure that it may read you, and reads the truth.
