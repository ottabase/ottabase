# @ottabase/screenshot

Takes pictures of your own app's pages, from a script on your computer or from the Worker, as PNG, JPEG or WebP. Reach
for it for pictures in your docs and store listings that you can make again after every change.

To make a picture of data rather than of a page, use [`@ottabase/og`](../og/README.md). For PDFs, use
[`@ottabase/cf-pdf`](../cf-pdf/README.md).

## Install

```bash
pnpm otta add screenshot my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/screenshot.ts` and the
line in the package list. otta-web already has it. It has no tables. Scripts do not need this step: they import the
package and nothing else.

## Quick example

With the app running, save this as a script of the app and start it with Node:

```javascript
import { runShots } from '@ottabase/screenshot/node';

const results = await runShots({
    origin: 'http://127.0.0.1:3003',
    outDir: 'docs/images',
    defaults: { format: 'webp', quality: 80, scale: 1.5 },
    shots: [
        { name: 'home', path: '/' },
        { name: 'blog-dark', path: '/blog', theme: 'dark' },
    ],
});
console.log(results.filter((result) => result.error));
```

It writes `docs/images/home.webp` and `blog-dark.webp`. A shot that fails has an `error`, and the others go on.

otta-web's own script, `pnpm --filter ./apps/otta-web gen:screenshots`, is a longer example. It finds Chrome by itself;
if not, give it `chromePath`.

## Wait for the right moment

A shot waits until the page, its fonts and its pictures are loaded and no spinner is left. When the data comes later,
name a text that is there only then:

```javascript
import { runShots } from '@ottabase/screenshot/node';

await runShots({
    origin: 'http://127.0.0.1:3003',
    outDir: 'docs/images',
    shots: [
        {
            name: 'new-post',
            path: '/blog',
            waitFor: 'Latest posts',
            steps: [{ click: 'Search' }, { type: 'hello' }, { wait: 500 }],
        },
        { name: 'pricing', path: '/', selector: 'section', selectorText: 'Pricing', padding: 16 },
    ],
});
```

A step finds a thing by its words: the first line of a button, its label or title, or the hint in a field. The words
must be the same. If several fit, the last one on the page is taken.

With `selector` you get one element instead of the window.

## Keep unchanged pictures out of git

Every run gives slightly different files. With `sizeTolerance: 0.005`, a file whose size is within half a percent stays
as it was, and its result has `kept`. A tiny change can slip through, so have a way to run without it.

## Sign in first

Take over the browser yourself:

```javascript
import { captureShot, normalizeShot } from '@ottabase/screenshot';
import { openBrowser } from '@ottabase/screenshot/node';

const { send, close } = await openBrowser();
try {
    const bytes = await captureShot(send, {
        origin: 'http://127.0.0.1:3003',
        shot: normalizeShot({ path: '/admin', steps: [{ click: 'Email' }, { type: 'me@example.com' }] }),
    });
    console.log(bytes.length);
} finally {
    close();
}
```

`send` takes any command of the Chrome DevTools Protocol, so you can set a cookie between two shots.

## Take one from the Worker

```bash
curl -X POST https://app.example.com/api/screenshot/capture \
  -H "Content-Type: application/json" -H "Cookie: …" \
  -d '{"path":"/pricing","format":"webp","width":1280,"height":800}'
```

The answer has the picture as `data.dataUrl`, with `width`, `height` and `bytes`. Each call opens a browser at
Cloudflare that you pay for, so otta-web limits how often one person may ask.

The browser there is not signed in. A page that needs it shows the sign-in page.

## Reference

### Entry points

| Import                      | Holds                                                                        |
| --------------------------- | ---------------------------------------------------------------------------- |
| `@ottabase/screenshot`      | `createScreenshotPackage`, `captureShot`, `normalizeShot`, `imagesOptimizer` |
| `@ottabase/screenshot/node` | `runShots`, `openBrowser`, `sharpOptimizer`, `findChrome`. Node 24 or later  |

### A shot

| Field                      | Meaning                                                                        | Default                |
| -------------------------- | ------------------------------------------------------------------------------ | ---------------------- |
| `path`                     | A page of the app, such as `/blog`. Never a full address                       | Required               |
| `format`, `quality`        | `png`, `jpeg` or `webp`, and 1 to 100                                          | `png` at 90, others 80 |
| `width`, `height`          | The window: 320 to 1920, and 240 to 1920                                       | 1280, 800              |
| `scale`                    | 1 to 2. At 1.5 the picture is 1920 wide                                        | 1                      |
| `theme`                    | `light` or `dark`                                                              | `light`                |
| `waitFor`                  | A text to wait for                                                             | None                   |
| `ignoreSpinners`           | Does not wait for spinners                                                     | `false`                |
| `steps`                    | `click`, `scrollTo`, `type`, `key`, `wait`. 12 at most, a wait up to 5 seconds | None                   |
| `selector`, `selectorText` | One element, and the words it starts with                                      | The window             |
| `padding`, `aspect`        | Room around it, up to 200, and its width divided by its height                 | 0, its own             |
| `optimize`                 | Makes the file smaller afterwards, if that helps                               | `true`                 |

`runShots` also takes `css`, `timeoutMs`, `chromePath`, `optimizer` and `themeStorageKey`. The smaller files come from
`sharp`, which you have to install; without it you get the files as Chrome makes them.

### Options of `createScreenshotPackage`

| Option                               | Meaning                                                       |
| ------------------------------------ | ------------------------------------------------------------- |
| `resolveCaller`                      | Who is asking. Without a session the answer is 401            |
| `rateLimit`                          | Return a response to refuse                                   |
| `getBrowserBinding`, `loadPuppeteer` | The browser at Cloudflare                                     |
| `getOptimizer`                       | `imagesOptimizer(env.OBCF_IMAGES)`, to make the files smaller |

### Routes

| Answer of `POST /api/screenshot/capture` | When                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| 400                                      | The shot is not right, for example an address instead of a path        |
| 401                                      | Nobody is signed in                                                    |
| 422                                      | The page did not get there: `CAPTURE_TIMEOUT` or `CAPTURE_STEP_FAILED` |
| 502                                      | Something else went wrong. The log says what                           |
| 503                                      | There is no browser binding                                            |

`data.optimization` says what became of the smaller file: `applied`, `no-gain`, `skipped` or `unavailable`.

## Limits

- No picture of a whole long page. Take the window, or one element.
- In the Worker a PNG hardly gets smaller. Ask for WebP.
