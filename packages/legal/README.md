# @ottabase/legal

Writes the legal pages of a SaaS from one list of facts: terms, privacy, cookies, acceptable use, refunds and
sub-processors. Reach for it before you launch, and say what your app does; clauses that do not apply stay out.

> [!IMPORTANT]
>
> This is a starting point, not legal advice. Have a lawyer read the result before you publish it, above all the
> jurisdiction, the refunds and what it says you do with data.

## Install

```bash
pnpm otta add legal my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/legal.ts` and the line
in the package list. otta-web and the `saas` and `blog` presets already have it, with the pages at `/legal`. The package
has no tables.

## Quick example

Everything is in `ottabase/legal.config.ts`:

```typescript
import { legalConfigFromApp, type LegalConfig } from '@ottabase/legal';
import ottabaseConfig from './ottabase.config';

export const legalConfig: LegalConfig = legalConfigFromApp(ottabaseConfig, {
    siteUrl: 'https://acme.example',
    jurisdiction: 'the State of Delaware, United States',
    companyAddress: '1 Main Street, Wilmington, DE 19801, United States',
    lastUpdated: { terms: '1 May 2026', privacy: '1 May 2026', 'acceptable-use': '1 May 2026', refunds: '1 May 2026' },
    features: { paidPlans: true, userContent: true },
    subProcessors: [{ name: 'Cloudflare, Inc.', purpose: 'Hosting', location: 'Global' }],
});
```

The name of the app, the company and the contact address come from the app's own settings.

Until all of it is there, a document is a draft: one line under the title names what is missing, or still a placeholder
such as `TODO` or an address at `example.com`. The clause about the governing law is left out, "contact us at" becomes
"contact us", and a postal address or a date is not printed. The company's name and `siteUrl` are printed as they are,
since no contract can do without them.

System readiness shows what is still missing, as `legal:config`: a jurisdiction that is a placeholder, a page without a
date, an address that people in the EU have a right to. From code, `validateLegalConfig(legalConfig)` returns the same
list, and `missingFromLegalConfig(legalConfig)` says it in a few words for a page.

## Say what your app does

| Page                    | Address          | There when                   |
| ----------------------- | ---------------- | ---------------------------- |
| Terms of Service        | `terms`          | Always                       |
| Privacy Policy          | `privacy`        | Always                       |
| Acceptable Use Policy   | `acceptable-use` | Always                       |
| Cookie Policy           | `cookies`        | `cookies` is on              |
| Refund and Cancellation | `refunds`        | `paidPlans` is on            |
| Sub-processors          | `subprocessors`  | You name some, or `eu` is on |

Set these under `features`. All are off until you turn them on:

| Feature                                   | Turn it on when                                               |
| ----------------------------------------- | ------------------------------------------------------------- |
| `paidPlans`, `freeTrial`, `lifetimePlans` | You charge, offer a trial, or sell something once for ever    |
| `userContent`                             | People upload or write things                                 |
| `organizations`                           | They work in teams                                            |
| `api`                                     | They can call your API                                        |
| `ai`                                      | You send what they write to an AI provider                    |
| `cookies`, `analytics`                    | You set cookies, or measure visits                            |
| `email`                                   | You send more than service messages                           |
| `children`                                | The service is for children                                   |
| `eu`, `california`                        | You have users there. Adds what the GDPR or the CCPA asks for |

## Change the wording

Leave a clause out, replace it, or add your own:

```typescript
import type { LegalConfig } from '@ottabase/legal';

export const overrides: LegalConfig['overrides'] = {
    terms: {
        remove: ['indemnification'],
        replace: { 'free-trial': { body: 'The trial lasts 14 days. {{appName}} does not ask for a card.' } },
        append: [{ id: 'beta', title: 'Beta features', body: 'Features marked as beta may change.' }],
    },
};
```

The ids are in `packages/legal/src/templates`. `{{appName}}` and the other names below are filled in. For names of your
own, use `extraVars`.

## Show the pages

In otta-web the browser draws them:

```tsx
import { resolveLegalSlug, type LegalConfig } from '@ottabase/legal';
import { LegalDocument, LegalIndex } from '@ottabase/legal/react';
import '@ottabase/legal/styles.css';

export function LegalPage({ slug, config }: { slug: string; config: LegalConfig }) {
    const page = resolveLegalSlug(slug, config);
    return page ? <LegalDocument docId={page} config={config} /> : <LegalIndex config={config} />;
}
```

An app without a browser part can let the Worker send whole HTML pages, which need no script, font or stylesheet:

```typescript
import { createLegalPackage } from '@ottabase/legal';
import { legalConfig } from '../legal.config';

export const legalPackage = createLegalPackage<CloudflareEnv>({ config: legalConfig });
```

`LegalIndex` takes `renderItem={(doc, content) => …}`, so that your router can make the links.

## Reference

### Entry points

| Import                       | Holds                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `@ottabase/legal`            | `createLegalPackage`, `legalConfigFromApp`, `validateLegalConfig`, `assembleLegalDocument`, HTML |
| `@ottabase/legal/react`      | `LegalDocument`, `LegalIndex`, `LegalMarkdown`                                                   |
| `@ottabase/legal/styles.css` | Their styles                                                                                     |

### The facts

`siteUrl`, `jurisdiction` and `lastUpdated` are required. `lastUpdated` is one date, or one for each page.

| Field                                    | Meaning                                                          | Default            |
| ---------------------------------------- | ---------------------------------------------------------------- | ------------------ |
| `appName`, `companyName`, `contactEmail` | Who you are                                                      | From the app       |
| `privacyEmail`                           | Where questions about data go                                    | `contactEmail`     |
| `companyAddress`                         | Your postal address. The EU and the UK require it                | None               |
| `governingLaw`                           | Whose law counts                                                 | `jurisdiction`     |
| `basePath`                               | Where the pages are, for links between them                      | `/legal`           |
| `refundWindowDays`                       | How long people can ask for their money back. 0 means no refunds | 14                 |
| `refundPercent`                          | How much they get. What you keep is called a service fee         | 100                |
| `minimumAge`                             | The least age for an account                                     | Old enough to sign |
| `noticeDays`                             | How long before a change you tell people                         | 30                 |
| `deletionDays`                           | How soon data is gone after an account is deleted                | 30                 |
| `copyrightYear`                          | The year at the foot of a page                                   | This year          |
| `subProcessors`                          | Who handles data for you: `name`, `purpose`, `location`, `url`   | None               |

Each can be used in your own text: `{{companyAddress}}`, `{{noticeDays}}`. There are also `{{legalBase}}`,
`{{refundRetainedPercent}}` and `{{subProcessorList}}`.

### Options of `createLegalPackage`

| Option     | Meaning                                                                 | Default              |
| ---------- | ----------------------------------------------------------------------- | -------------------- |
| `config`   | The facts, or a function of `env`                                       | Required             |
| `serve`    | What an address without an ending gives: `html` or `api`, which is JSON | `html`               |
| `basePath` | Where the routes are. otta-web has `/api/legal`                         | The one of the facts |
| `maxAge`   | How many seconds a browser may keep an answer                           | 3600                 |

### Routes

| Route                                         | Gives                                |
| --------------------------------------------- | ------------------------------------ |
| `GET /`, `GET /:slug`                         | The list, or a page, as HTML or JSON |
| `GET /:slug.html`, `/:slug.md`, `/:slug.json` | A page in that form                  |
| `GET /index.json`                             | The list as JSON                     |

A page that is off is not answered here, so your own "not found" page shows.

## Limits

- The pages are in English.
- Changing a page does not change its date. Change `lastUpdated` yourself.
- For work on this package: the rules in `packages/legal/src/styles.css` are also in `html.ts`. When you change one, a
  test prints what to paste into the other.
