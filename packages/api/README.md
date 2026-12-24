# @ottabase/api

Calls a JSON API from the browser or the server, and turns every failure into one kind of error with a status, a code
and the messages for each field. Reach for it instead of `fetch`.

In a component you rarely call it yourself. The [data hooks](../ottaorm/README.md) use it, and add caching and retries.

## Install

Every app made from the `web` template has it, set up in `src/lib/api.ts`. For another app:

```bash
pnpm --filter ./apps/my-app add "@ottabase/api@workspace:*"
```

## Quick example

```typescript
import { api } from '@/lib/api';

interface Post {
    id: string;
    title: string;
}

const posts = await api<{ data: Post[] }>('/api/ottaorm/posts', { params: { limit: 10 } });
await api('/api/ottaorm/posts', { method: 'POST', body: { title: 'Hello' } });
await api('/api/ottaorm/posts/1', 'DELETE');
console.log(posts.data.length);
```

The app's `api` sends the session, the app and the organization along.

## Show what went wrong

```typescript
import { api } from '@/lib/api';
import { getErrorMessage, isApiError } from '@ottabase/api';

try {
    await api('/api/ottaorm/posts', { method: 'POST', body: { title: '' } });
} catch (error) {
    if (isApiError(error) && error.fieldErrors) console.log(error.fieldErrors.title);
    else console.log(getErrorMessage(error));
}
```

It never shows anything by itself. That is up to the page, or to the data hooks.

## Download a file

```typescript
import { api } from '@/lib/api';

const pdf = await api<Blob>('/api/cf-pdf', {
    method: 'POST',
    body: { html: '<h1>Invoice</h1>' },
    responseType: 'blob',
});
console.log(pdf.size);
```

Without `responseType`, an answer that is not JSON gives `undefined`.

## Set up a client of your own

```typescript
import { createApiClient } from '@ottabase/api';

export const createCrm = (env: { CRM_TOKEN: string }) =>
    createApiClient({
        baseUrl: 'https://crm.example.com',
        getAuthToken: () => env.CRM_TOKEN,
        timeout: 10_000,
    });
```

## Reference

### Options

| Option           | Of         | Meaning                                                     | Default   |
| ---------------- | ---------- | ----------------------------------------------------------- | --------- |
| `baseUrl`        | The client | Put before an address that does not start with `http`       | None      |
| `getAuthToken`   | The client | Sent as `Authorization: Bearer …`                           | None      |
| `defaultHeaders` | The client | An object, or a function that gives one                     | None      |
| `timeout`        | Both       | Milliseconds                                                | 30 000    |
| `params`         | A call     | The part after the `?`. `null` and `undefined` are left out | None      |
| `body`           | A call     | Sent as JSON. A `FormData` is sent as it is                 | None      |
| `headers`        | A call     | More headers                                                | None      |
| `responseType`   | A call     | `json`, `blob`, `arrayBuffer` or `text`                     | By itself |
| `skipAuth`       | A call     | Leaves the token out                                        | `false`   |

A call also takes what `fetch` takes, such as `signal`.

### An `ApiError`

| Field                       | Meaning                                                         |
| --------------------------- | --------------------------------------------------------------- |
| `status`, `code`, `message` | Such as 404, `NOT_FOUND` and a sentence                         |
| `details`, `hint`           | More about it, and what to do                                   |
| `messages`, `fieldErrors`   | All messages, and those for each field of a form                |
| `metadata`                  | Data for your code                                              |
| `requestId`                 | To find it in the server's log                                  |
| `retryable`, `retryAfterMs` | Whether to try again, and how long the server wants you to wait |

It has `isUnauthorized()`, `isForbidden()`, `isNotFound()`, `isRateLimited()`, `isServerError()`, `is(status)` and
`getAllMessages()`. The server's half is `errorResponse` in [`@ottabase/utils`](../utils/README.md).

## Limits

- One call is one request. It does not try again, and does not join two equal ones. The data hooks do.
- When no answer comes, `status` is 0 and `code` is `TIMEOUT` or `NETWORK_ERROR`.
- A request that you cancel throws an `AbortError`, not an `ApiError`.
