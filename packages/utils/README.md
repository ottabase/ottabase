# @ottabase/utils

This package holds the small functions every part of an Ottabase app needs: error and JSON responses, typed endpoints,
HTML cleaning, dates in a person's time zone, URLs, text and money. Look here before you write a helper of your own.
Nearly all of it runs in a Worker, in the browser and in Node.

It is part of every Ottabase app. In another workspace package, add `"@ottabase/utils": "workspace:*"` to its
`package.json`. Import from the subpath, so a bundle only carries what it uses:

```typescript
import { errorResponse } from '@ottabase/utils/http-errors';
import { makeSlug } from '@ottabase/utils/url';
```

| Import                                                                    | What it is for                        |
| ------------------------------------------------------------------------- | ------------------------------------- |
| [`/http-errors`](#answer-with-an-error), `/http-response`                 | Answers from an API route             |
| [`/endpoint`](#declare-an-endpoint-once)                                  | A route typed on both sides           |
| [`/pagination`](#return-a-page-of-results)                                | Page numbers in, a page out           |
| [`/permissions`](#check-a-permission)                                     | Wildcard permission matching          |
| [`/sanitize`](#clean-untrusted-html-and-urls)                             | Untrusted HTML, links, JSON and CSS   |
| [`/media`](#show-a-stored-file)                                           | Addresses for stored files            |
| [`/outbound-url`, `/hmac-signature`](#call-other-servers-safely)          | Requests to and from other servers    |
| [`/timezone`](#timezone-utilities-ottabaseutilstimezone)                  | Dates, times and numbers for a person |
| [`/string`, `/url`, `/currency`, `/email`, `/json`](#text-urls-and-money) | Everyday conversions                  |
| [`/browser`, `/env`, `/file`, `/git`](#know-where-you-run)                | The environment around the code       |

The root, `@ottabase/utils`, has the same functions, except those of `/endpoint`, `/sanitize`, `/media`,
`/outbound-url`, `/hmac-signature`, `/file` and `/git`. The last two need Node.

## Answer with an error

```typescript
import { errorResponse } from '@ottabase/utils/http-errors';
import { jsonResponse } from '@ottabase/utils/http-response';

export function getNote(note: { title: string } | null) {
    if (!note) return errorResponse('Note not found', 404, { code: 'NOTE_NOT_FOUND' });
    return jsonResponse({ note });
}

export function databaseDown(error: Error, requestId: string) {
    return errorResponse(error.message, 503, { code: 'DATABASE_UNAVAILABLE', requestId });
}
```

The body is `{ error, code, messages, details, hint, fieldErrors, metadata, requestId }`. Leave `code` out and the
status gives one.

For a status of 500 or above, only `code` and `requestId` reach the caller. The message is replaced by a general one, so
you can pass the real error without leaking it. Set `exposure: 'public'` when you wrote the message for people to read.

Deep inside your code, throw `new ServiceError(message, status, options)`. The app turns it into the same response, and
logs its `internalCause`.

`redactErrorForLog(error)` makes any thrown value safe to log. It removes passwords, tokens, cookies, keys and the
credentials in a URL, and keeps the rest readable. Use it around every error you log.

## Declare an endpoint once

Put the declaration in a module that both sides import. The path's parameters, the input and the answer are typed from
it.

```typescript
// ottabase/endpoints/notes.ts
import { defineEndpoint, returns } from '@ottabase/utils/endpoint';
import { z } from 'zod';

export const renameNote = defineEndpoint({
    method: 'PATCH',
    path: '/api/notes/:id',
    input: z.object({ title: z.string().trim().min(1).max(120) }),
    output: returns<{ note: { id: string; title: string } }>(),
});
```

In the Worker, `endpointHandler` checks the caller, reads the parameters and the input, and sends what you return:

```typescript
import { endpointHandler } from '@ottabase/utils/endpoint';
import { errorResponse } from '@ottabase/utils/http-errors';
import { renameNote } from '../../ottabase/endpoints/notes';

router.patch(
    renameNote.path,
    endpointHandler(
        renameNote,
        async (c, { params, input, auth }) => {
            const note = await rename(auth.userId, params.id, input.title);
            return note ? { note } : errorResponse('Note not found', 404);
        },
        { guard: requireIdentity },
    ),
);
```

In React, call it with `useEndpointMutation` or `useEndpointQuery` from
[`@ottabase/ottaorm/client`](../ottaorm/README.md#call-an-endpoint-of-your-own).

- **`guard`** runs first, before anything is read. Return a `Response` to stop there. Anything else reaches the handler
  as `auth`.
- **Input** comes from the JSON body, or from the query string for a `GET`, where every value is a string and a repeated
  key is a list. Bad input answers 400, `INVALID_JSON` or `VALIDATION_ERROR`, with `fieldErrors`.
- **The answer** is sent as JSON with `status` (200 unless you set it). A `Response` you return goes out as it is.
- `output` is a check for the compiler. To also check or strip the answer at run time, add an `outputSchema`. An answer
  that does not fit is a 500 `INVALID_RESPONSE`.
- `input` takes a Zod schema, any Standard Schema, or an object with a `parse` function.
- Optional parameters (`:id?`) are not supported.

`endpointUrl(endpoint, params)` and `endpointQuery(input)` build the address without React.

## Return a page of results

```typescript
import { paginatedJsonResponse, parsePaginationParams } from '@ottabase/utils/pagination';

export async function listNotes(url: URL) {
    const { page, perPage, search } = parsePaginationParams(url.searchParams);
    const { rows, total } = await findNotes({ page, perPage, search });
    return paginatedJsonResponse({ data: rows, total, page, perPage, path: url.pathname });
}
```

The defaults are page 1 of 15 rows, and at most 100. A bad number becomes the default.
`toPaginatedResponse(result, path)` takes what a model's `paginate()` returns.
[API pagination](../../docs/API_PAGINATION.md) shows the format.

## Check a permission

```typescript
import { hasGrantedPermission } from '@ottabase/utils/permissions';

hasGrantedPermission(['posts:*'], 'posts:edit'); // true
hasGrantedPermission(['*'], 'posts:edit'); // false: write *:* for everything
```

This is the one matcher that the server and the browser share. [`@ottabase/rbac`](../rbac/README.md) uses it.

## Clean untrusted HTML and URLs

| Function                        | Use it for                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `sanitizeInlineHtml(html)`      | Bold, italic, code and links inside a line                                              |
| `sanitizeBlockHtml(html)`       | A block of HTML                                                                         |
| `sanitizeSvgHtml(svg)`          | Inline SVG                                                                              |
| `sanitizeUrl(url)`              | An `href`. Allows web, mail, phone and SMS links and paths in the app, else returns `#` |
| `markUgcLinks(html)`            | Links written by users: adds `rel="ugc nofollow noopener"`. Clean the HTML first        |
| `safeImageProps(source, sizes)` | The attributes of an `<img>` for an image a person chose, or `null`                     |
| `sanitizeJsonForScript(data)`   | JSON inside a `<script>`                                                                |
| `sanitizeCssForStyleTag(css)`   | CSS inside a `<style>`                                                                  |

Where there is a DOM, the HTML functions use DOMPurify. A Worker has none, so there they use a simpler cleaner with the
same list of allowed tags.

## Show a stored file

Content keeps a `StoredFile` (`{ key, width, height, variants }`), never an address, so files can move to another
domain. The address is built when you draw it.

```tsx
import { type FileSource, imageSources } from '@ottabase/utils/media';

export function Photo({ image, alt }: { image: FileSource; alt: string }) {
    const { src, srcSet, width, height } = imageSources(image);
    return (
        <img
            src={src}
            srcSet={srcSet}
            sizes="(min-width: 768px) 720px, 100vw"
            width={width}
            height={height}
            alt={alt}
        />
    );
}
```

`fileUrl(source, variant)` returns one address. The variants are `thumb` (160 pixels wide), `card` (640) and `full`
(1,600). Without a variant you get the original, which is what link previews, feeds and mail need. `isStoredFile(value)`
checks what a request sent you. An outside address as a string works everywhere a stored file does.

The app calls `configureMedia({ publicUrl })` once on each side. The default is `/api/files/public`.
[`@ottabase/ottaupload`](../ottaupload/README.md) explains how files get there.

## Call other servers safely

```typescript
import { buildSignatureHeader, verifySignatureHeader } from '@ottabase/utils/hmac-signature';
import { assertPublicHttpsUrl } from '@ottabase/utils/outbound-url';

export async function deliver(target: string, secret: string, payload: unknown) {
    const url = assertPublicHttpsUrl(target, 'Webhook URLs'); // throws for http, private and local addresses
    const body = JSON.stringify(payload);
    const signature = await buildSignatureHeader(secret, body, Math.floor(Date.now() / 1000));
    return fetch(url, { method: 'POST', body, headers: { 'X-Signature': signature } });
}

export const isGenuine = (secret: string, body: string, header: string | null) =>
    verifySignatureHeader(secret, body, header); // refuses anything older than five minutes
```

`generateSigningSecret()` makes a secret, and `timingSafeEqual(a, b)` compares two of them. `assertPublicHttpsUrl` reads
the address, not the DNS answer behind it.

## Timezone utilities (`@ottabase/utils/timezone`)

Store a moment as milliseconds (`Date.now()`), and format it when you show it. The app tells this module the signed-in
person's time zone and language, and these functions use them:

| Function                                    | Example                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `formatDateForUser(date, style)`            | "Jan 15, 2026, 2:30 PM". Styles: `date`, `datetime` (default), `time`, `long` |
| `relativeTime(date)`                        | "3 hours ago", "now", "in 2 days"                                             |
| `formatNumberForUser(value, options)`       | "1,234,567.5"                                                                 |
| `parseInTimezone('2026-01-15T14:30', zone)` | A form's date and time as a real moment                                       |

An invalid date gives an empty string, or `null` where a date is returned. On the server, pass `{ timeZone, locale }`,
because one Worker serves many people.

[Time zones](../../docs/TIMEZONE_GUIDE.md) covers forms, email and scheduled work.

| More                                                                       | What it does                                                                 |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `formatInUserTimezone(date, format, zone)`, `formatWithTimezone`           | A `date-fns` pattern of your own, and one that adds "EST"                    |
| `formatShortDate`, `formatFullDate`, `formatTime24Hour` and others         | Fixed English patterns                                                       |
| `toUTC(text, zone)`, `convertTimezone(date, from, to)`                     | Read a clock time in a zone as a moment                                      |
| `fromUTC(date, zone)`, `nowInTimezone(zone)`                               | A `Date` whose clock shows the zone's time. For display only, never store it |
| `getUserTimezone`, `setTimezoneConfig`, `setLocaleConfig`, `getUserLocale` | What the functions above use                                                 |
| `isValidTimezone`, `canonicalTimezone`, `isValidLocale`, `canonicalLocale` | Check a value from a request                                                 |
| `getTimezonesForSelect({ preferredTimezone })`, `getCommonTimezones`       | Options for a picker                                                         |
| `currentTimezoneName('Asia/Calcutta')`                                     | Today's name of a zone: `Asia/Kolkata`                                       |
| `getTimezoneOffsetMinutes(zone, date)`, `isDST(date, zone)`                | Facts about a zone                                                           |

> [!WARNING]
>
> `toUTC` and `parseInTimezone` read a time without a zone, such as `2026-01-15T14:30`. Text that names its zone, by
> ending in `Z` or `+02:00`, comes back as the moment it says. A `Date` or a number is a moment too, and `toUTC` shifts
> it.

## Text, URLs and money

| Function                                                | Result                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `makeSlug('Hello World! Ünï')`                          | `hello-world-uni`                                                                                  |
| `changeCase('hello big world', 'pascal')`               | `HelloBigWorld`. Also `camel`, `snake`, `kebab`, `title`, `sentence`, `constant`, `upper`, `lower` |
| `humanizeString('hello_world')`                         | `Hello world`                                                                                      |
| `getInitials('John Doe')`                               | `JD`                                                                                               |
| `replaceStringTokens('Hello :name', { name: 'world' })` | `Hello world`                                                                                      |
| `stripHtml('<p>a &amp; b</p>')`                         | `a & b`                                                                                            |
| `isEmail(text)`, `isEmptyStr(text)`                     | `true` or `false`                                                                                  |
| `generateUUID()`, `generateUUID(12)`                    | A UUID, and 12 random letters and digits                                                           |
| `getDomainName('https://www.example.com/path')`         | `example.com`                                                                                      |
| `joinPaths('/api', 'users', '123')`                     | `/api/users/123`                                                                                   |
| `getSegment('path/to/page', '/', 2)`                    | `to`. A leading slash counts as an empty first segment                                             |
| `isValidUrl(text)`, `getSearchParam`, `getBaseUrl`      | Small checks and readings                                                                          |
| `parseCurrencyValue('₹1,112.78')`                       | `1112.78`                                                                                          |
| `formatCurrencyValue(1112.78, 'EUR')`                   | `1.112,78 €`, in the currency's home style                                                         |
| `getCurrencySymbol('USD')`, `getSupportedCurrencies()`  | `$`, and the 19 currencies it knows                                                                |
| `parseNameAndEmail('John Doe <john@example.com>')`      | `{ name, email }`                                                                                  |
| `parseJsonFromString('text {"a": 1} text')`             | The object, or `null`                                                                              |
| `safeStringify`, `deepClone`, `isValidJson`             | JSON without a throw                                                                               |

`formatCurrencyValue` writes the decimals the currency has, none for yen, unless you pass a number.

To show a message after a redirect, send a code in the address, never the text:
`withNotice('/login', 'auth.verification')` gives `/login?notice=auth.verification`. The page reads and removes it with
`readNotice(search)`.

`@ottabase/utils/email` also has `urlSafeBase64Encode` and `urlSafeBase64Decode`. `@ottabase/utils/email-gmail` reads
the SPF, DKIM and DMARC results in a Gmail message's headers.

## Know where you run

| Import     | Functions                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| `/browser` | `isBrowser`, `isMobileBrowser`, `getBrowserInfo`, `getBrowserDetails`, `getViewportSize`, `supportsFeature`   |
| `/env`     | `isDev`, `isProd`, `isTest`, `isStaging`, `getEnvironment`, `getEnvVar`, `isCI`, `isRunningOnServer`          |
| `/file`    | `fileExists`, `readFile`, `writeFile`, `mkdirSync`, `copyDirectoryContents`, `getFileExtension`. Node only    |
| `/git`     | `getCurrentBranch`, `getLatestCommitHash`, `getLatestCommitInfo`, `hasUncommittedChanges` and more. Node only |

`/env` reads `NODE_ENV` once, when it loads. In a Worker, read `env.ENVIRONMENT` instead.
