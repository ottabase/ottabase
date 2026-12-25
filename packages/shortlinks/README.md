# @ottabase/shortlinks

Turns a long address into a short one of your own, such as `/s/launch`, and counts the clicks. Reach for it for links in
mails, on paper and in posts, which you may want to point somewhere else later.

## Install

```bash
pnpm otta add shortlinks my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/shortlinks.ts`, the
line in the package list and the admin page. Then [run the migrations](../kernel/README.md#install-packages-in-an-app)
to create its table. otta-web already has it. No preset does.

## Quick example

Make a link under Admin > Growth > Shortlinks, or from code:

```typescript
import { Shortlink } from '@ottabase/shortlinks';

await Shortlink.create({
    shortCode: 'launch',
    fullUrl: 'https://acme.example/blog/we-are-live',
    appId: 'my-app',
});
```

`/s/launch` now leads there, with a 302. To point it somewhere else, change `fullUrl`.

## Use a short domain

Set the variable `SHORTLINKS_HOST` to a domain such as `go.example.com`, and point that domain at the same Worker. There
`https://go.example.com/launch` works without the `/s/`, and everything else is a 404. The admin page then shows the
short addresses.

The domain of the app itself, the one in `AUTH_URL`, is ignored here.

## Show where a link leads before it opens

With `interstitialEnabled: true` people see a page that names the site, counts down, and lets them open it at once or
stay. `interstitialSeconds` is 1 to 60, and 10 if you say nothing.

The page names the real host, so `https://bank.com@evil.test` says `evil.test`.

## End a link

Set `expiryDate`, in milliseconds. After that people see a page that says the link has expired, with the status 410.

## See the clicks

Clicks go to the dataset behind `OBCF_ANALYTICS_SHORTLINKS`, with the country, the browser, the page before and the
address. They show under Admin > Growth > Analytics, once [analytics can be read](../analytics/README.md#install).

Every visit counts, also one to a link that has expired.

## Answer short links in a route of your own

```typescript
import { buildRedirectResponse, renderShortlinkNotFoundPage, SHORT_CODE, Shortlink } from '@ottabase/shortlinks';

export async function openLink(code: string): Promise<Response> {
    const link = SHORT_CODE.test(code) ? await Shortlink.findByCode(code) : null;
    return link ? buildRedirectResponse(link) : renderShortlinkNotFoundPage();
}
```

`buildRedirectResponse` picks the redirect, the page with the countdown or the one for an expired link. `SHORT_CODE`
spares you a question to the database for something that cannot be a code.

## Reference

### Exports

| Export                                                          | What it is                                                            |
| --------------------------------------------------------------- | --------------------------------------------------------------------- |
| `createShortlinksPackage(options)`                              | The manifest: the table, the model, and the routes you give it        |
| `Shortlink`, `shortlinksTable`                                  | The model, with `findByCode`, `forApp` and `isExpired`, and its table |
| `buildRedirectResponse(link)`                                   | The answer to a visit                                                 |
| `renderShortlinkInterstitialPage({ url, seconds })`             | The page with the countdown                                           |
| `renderExpiredShortlinkPage()`, `renderShortlinkNotFoundPage()` | The other two pages                                                   |
| `SHORT_CODE`                                                    | What a code may look like                                             |

The pages follow the reader's light or dark theme, which they read from `ottabase.theme` in the browser. If your app
uses another key, pass it as `themeStorageKey`.

### Environment

| Name                        | Meaning                                                     |
| --------------------------- | ----------------------------------------------------------- |
| `SHORTLINKS_HOST`           | The short domain, if you have one                           |
| `OBCF_ANALYTICS_SHORTLINKS` | The binding for the clicks. Without it they are not counted |

### Tables

`shortlinks`:

| Column                                       | Holds                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `shortCode`                                  | 2 to 50 letters, digits, `-` or `_`. Unique, and capitals make a difference      |
| `fullUrl`                                    | Where it leads. `http` or `https`, without a password in it                      |
| `type`                                       | `redirect`, `tracking`, `internal` or `external`, for sorting. All work the same |
| `appId`                                      | Which app it belongs to                                                          |
| `expiryDate`                                 | When it ends                                                                     |
| `interstitialEnabled`, `interstitialSeconds` | The page before                                                                  |

### Routes

| Route                                                     | Who                     | Does                                           |
| --------------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| `GET /s/:code`                                            | Anybody                 | Opens the link                                 |
| `GET /api/shortlinks`                                     | Platform administrators | Lists them, by `appId` and `type`              |
| `POST /api/shortlinks`                                    | Platform administrators | Makes one. 409 when the code is taken          |
| `PATCH /api/shortlinks/:id`, `DELETE /api/shortlinks/:id` | Platform administrators | Changes or removes one                         |
| `GET /api/shortlinks/analytics`                           | Platform administrators | The clicks, by `country`, `day` or `shortCode` |

## Limits

- A code is unique in the whole table, also between apps that share a database.
- An old link can be in a browser's history, but no browser remembers where it led, because a 302 is asked for each
  time.
