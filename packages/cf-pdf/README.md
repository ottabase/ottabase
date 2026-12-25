# @ottabase/cf-pdf

Turns HTML into a PDF with Cloudflare's Browser Rendering, and lets people download part of a page as they see it. Reach
for it for invoices, reports and certificates.

You can try it at `/demo/cloudflare/pdf` in otta-web. For pictures of pages, use
[`@ottabase/screenshot`](../screenshot/README.md).

## Install

Every app made from the `web` template has it. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/cf-pdf@workspace:*" @cloudflare/puppeteer
```

An app from the template has the route `POST /api/cf-pdf` and the binding for it:

```jsonc
{ "browser": { "binding": "OBCF_BROWSER" } }
```

## Quick example

Give the part of the page an id, and:

```typescript
import { api } from '@/lib/api';
import { captureDomAsHtml, downloadBlob } from '@ottabase/cf-pdf/client';

export async function downloadInvoice() {
    const html = captureDomAsHtml('invoice', { title: 'Invoice 1042', pageSize: 'letter', fitWidth: true });
    const pdf = await api<Blob>('/api/cf-pdf', {
        method: 'POST',
        body: { html, fileName: 'invoice-1042' },
        responseType: 'blob',
    });
    downloadBlob(pdf, 'invoice-1042.pdf');
}
```

`captureDomAsHtml` copies the element with its styles, and leaves out scripts and what a click would do.

`pageSize` decides the paper as well as the layout: `pageSize: 'a4'` prints on A4. HTML of your own can say it with
`@page { size: A4 }`. Without that, the `format` under `renderOptions` in `ottabase/packages/app.ts` counts.

## Make a PDF on the server

For a PDF from your own HTML, such as one you attach to a mail:

```typescript
import type { BrowserWorker } from '@cloudflare/puppeteer';
import { generatePdf } from '@ottabase/cf-pdf/server';

export async function invoicePdf(env: CloudflareEnv, html: string): Promise<Uint8Array> {
    const puppeteer = (await import('@cloudflare/puppeteer')).default;
    return generatePdf(html, env.OBCF_BROWSER as unknown as BrowserWorker, { puppeteer, format: 'A4' });
}
```

`buildPdfResponse(pdf, 'invoice-1042')` makes a download of it.

The browser runs no scripts, and loads styles, fonts and pictures only from the `allowedResourceOrigins` you name. By
default there are none, so put the styles into the HTML.

## Put a title and an author into it

Send `metadata` with `title`, `author`, `subject` and `keywords`, all four, along with `html`. On the server:

```typescript
import { injectPdfInfoMetadata } from '@ottabase/cf-pdf/metadata';

const result = injectPdfInfoMetadata(pdf, {
    title: 'Invoice 1042',
    author: 'Acme',
    subject: 'Invoice',
    keywords: 'invoice, 1042',
});
if (!result.injected) console.warn(result.reason);
```

The PDF comes back unchanged when it could not be done.

## Add the route to an app of your own

```typescript
import type { BrowserWorker } from '@cloudflare/puppeteer';
import { CF_PDF_BASE_PATH, DEFAULT_PDF_RESOURCE_ORIGINS } from '@ottabase/cf-pdf';
import { createCfPdfRouter } from '@ottabase/cf-pdf/router';

export const pdfRouter = createCfPdfRouter<CloudflareEnv>({
    resolveCaller: async (request, env) => findCaller(request, env),
    getBrowserBinding: (env) => env.OBCF_BROWSER as unknown as BrowserWorker | undefined,
    loadPuppeteer: async () => (await import('@cloudflare/puppeteer')).default,
    rateLimit: (request, env, caller) => limit(env, `cf-pdf:${caller.userId}`),
    resourceOrigins: DEFAULT_PDF_RESOURCE_ORIGINS,
});

app.mount(CF_PDF_BASE_PATH, pdfRouter);
```

`resolveCaller` gives `{ userId }`, or `null` for a 401. `rateLimit` gives a response to refuse. Each PDF costs you a
browser session, so do limit it. otta-web's is in `ottabase/packages/app.ts`.

`CfPdfDemoPage` from `@ottabase/cf-pdf/react` is the demo: an invoice that you can change and download. Give it
`requestPdf`, which sends the request, and `brandName`, the name at the top of the sheet. The sheet is white in a dark
app too. The page around it needs Tailwind to read the package:

```css
@source '../../../../packages/cf-pdf/src';
```

## Reference

### Entry points

| Import                      | Runs in     | Holds                                            |
| --------------------------- | ----------- | ------------------------------------------------ |
| `@ottabase/cf-pdf`          | Everywhere  | Types, limits, `sanitizeFileName`                |
| `@ottabase/cf-pdf/client`   | The browser | `captureDomAsHtml`, `downloadBlob`               |
| `@ottabase/cf-pdf/react`    | The browser | `CfPdfDemoPage`                                  |
| `@ottabase/cf-pdf/server`   | The Worker  | `generatePdf`, `buildPdfResponse`                |
| `@ottabase/cf-pdf/router`   | The Worker  | `createCfPdfRouter`, `createCfPdfRequestHandler` |
| `@ottabase/cf-pdf/metadata` | The Worker  | `injectPdfInfoMetadata`                          |

### Options of `captureDomAsHtml`

| Option                  | Meaning                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `title`                 | The title of the document                                         |
| `pageSize`              | `letter`, which is the default, `a4`, `legal`, `a3` or `tabloid`  |
| `fitWidth`, `fitHeight` | Stretches the part to the page                                    |
| `resourceOrigins`       | Sites whose stylesheets are kept. Google Fonts if you say nothing |
| `stripPrintMedia`       | Leaves out the page's own print styles. On by default             |

### Routes

`POST /api/cf-pdf`, for people who are signed in, takes `{ html, fileName, metadata }`:

| Status | Code                                               | Means                                        |
| ------ | -------------------------------------------------- | -------------------------------------------- |
| 400    | `VALIDATION_ERROR`, `INVALID_BODY`                 | A field is missing, or there is one too many |
| 401    | `UNAUTHORIZED`                                     | Nobody is signed in                          |
| 413    | `PDF_REQUEST_TOO_LARGE`, `PDF_INPUT_TOO_LARGE`     | Too much HTML                                |
| 422    | `PDF_OUTPUT_TOO_LARGE`                             | The PDF is too large                         |
| 503    | `BROWSER_BINDING_UNAVAILABLE`                      | There is no browser here                     |
| 503    | `PDF_GENERATION_FAILED`, `PDF_CONFIGURATION_ERROR` | Drawing failed, or an option is wrong        |

## Limits

- The route takes 700 KB of HTML. In otta-web the PDF may have 10 MB, and drawing may take 20 seconds.
- An encrypted PDF, or one with cross-reference streams, takes no metadata.
