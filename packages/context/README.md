# @ottabase/context

The format of one file that says what a product is: its name, what it does, whom it is for, prices, founder, colours and
links. Reach for it when you write such a file or a tool that reads one. It has no dependencies and runs in a Worker, in
Node and in the browser.

To publish the file on your own site, use [`@ottabase/discover`](../discover/README.md), which is built on this.

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/context@workspace:*"
```

Only `@ottabase/discover` has it by default. It is TypeScript source, so a Next.js app needs it in `transpilePackages`.

## Quick example

```typescript
import { defineProduct, ottaJson } from '@ottabase/context';

const product = defineProduct({
    name: 'Acme',
    url: 'https://acme.example',
    tagline: 'Invoices that send themselves.',
    features: ['Recurring invoices', 'Reminders'],
    pricing: { plans: [{ name: 'Pro', price: 15, period: 'month' }] },
    neverClaim: ['Accepted by every tax office'],
});

const file = ottaJson(product, { from: 'https://acme.example/.well-known/otta.json' });
```

`defineProduct` shortens what is too long, and drops what it cannot use: a relative address, a colour that is not
`#rrggbb`, a plan without a price. It throws only without a name or an absolute address, and never makes anything up.

`from` is where the file will be. `neverClaim` and `brief` are left out unless you add `scope: 'owner'`; such a file is
not for the public.

## Read somebody's file

```typescript
import { fetchOtta, ottaJsonUrl } from '@ottabase/context';

const url = ottaJsonUrl('acme.example');
if (!url) return;

const found = await fetchOtta(url, { etag: kept.etag, hash: kept.hash });
if (found.changed && found.context) {
    console.log(found.context.product.name, found.context.product.plans);
}
```

- `ottaJsonUrl` makes an address from whatever a person typed: a domain, a page, or the file itself. It keeps the `key`
  in an address and removes everything else after the `?`.
- `fetchOtta` does not throw. A site that cannot be reached is status 0, and a file over 1 MB is not read.
- Keep the `etag` and the `hash` with what you stored. The next time, `changed` is false when nothing moved, and the
  site answers without sending the file.

`parseOttaJson(value)` reads one that you already have. A missing or strange field becomes empty. You get null only when
it is no such file, or names no product.

## Follow the file, but keep what a person changed

```typescript
import { inherit } from '@ottabase/context';

const facts = inherit(mine, theirs);
```

A field that is empty in yours takes the value of theirs. A field that has a value keeps it.

## List all products of one person

```typescript
import { founderJson } from '@ottabase/context';

const file = founderJson(
    {
        founder: { name: 'Ada Example', url: 'https://ada.example' },
        products: [
            { name: 'Acme', url: 'https://acme.example' },
            { name: 'Bolt', url: 'https://bolt.example' },
        ],
    },
    { from: 'https://ada.example/.well-known/otta.json' },
);
```

Each product points to its own file. `fetchOtta` reads this kind too, and gives it as `founder` instead of `context`.

## Reference

### The file

```json
{
    "version": 2,
    "kind": "otta-context",
    "at": "2026-10-01T10:00:00.000Z",
    "from": "https://acme.example/.well-known/otta.json",
    "scope": "public",
    "hash": "…",
    "product": {}
}
```

`at` is when the facts changed, if they say so in `updatedAt`. `hash` depends on the product only, so the same facts
give the same hash. Every field of `product` is there: an empty text, an empty list or null when it is not known.

| Fields of `product`                                                                                         | About                                                                         |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `name`, `url`, `tagline`, `stage`, `launchOn`, `whatItIs`, `whoItIsFor`, `problem`, `features`, `different` | What it is                                                                    |
| `positioning`, `objections`, `keywords`, `hero`, `neverClaim`, `brief`                                      | How to talk about it                                                          |
| `pricing` (one line), `plans`, `pricingNote`                                                                | What it costs                                                                 |
| `founder`, `bio`, `contact`, `sameAs`                                                                       | Who makes it                                                                  |
| `brand`                                                                                                     | Two colours, page colours, two fonts, logos, how the name is written and said |
| `logo`, `image`, `card`, `screenshots`, `captions`                                                          | Pictures                                                                      |
| `facts`                                                                                                     | Founded, place, team, category, platforms, license, stack                     |
| `log`, `feed`, `press`, `docs`, `feeds`, `links`                                                            | Where else to look                                                            |
| `copy`                                                                                                      | Finished texts for the press: short to long, taglines, quotes, milestones     |

The types are `ProductFacts` for what you write and `OttaContextProduct` for what is in the file.

### Functions

| Function                                                 | Does                                            |
| -------------------------------------------------------- | ----------------------------------------------- |
| `defineProduct(facts)`                                   | Checks and shortens                             |
| `ottaJson(facts, options)`, `parseOttaJson(value)`       | Writes and reads a product                      |
| `founderJson(facts, options)`, `parseFounderJson(value)` | Writes and reads a person's list                |
| `ottaJsonUrl(text)`, `fetchOtta(url, options)`           | Finds and loads a file                          |
| `inherit(local, upstream)`                               | Fills in what is empty                          |
| `contextHash(product)`                                   | The hash                                        |
| `pricingLine(pricing)`, `priceWords(plan)`               | Prices as words: "Hobby free; Pro $15 a month." |

## Limits

- A file of version 1 is read as version 2, with the newer fields empty. Version 1 is not written any more.
- A list of products holds 50 at most.
