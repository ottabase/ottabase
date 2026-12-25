# @ottabase/ottarouter

This package matches requests to handlers in a Cloudflare Worker. Use it for every route of an Ottabase app, or alone in
any Worker. The order in which you register routes never matters: `/users/search` beats `/users/:id` wherever it is
written, and two routes that no request could tell apart are an error when the Worker starts.

It is one file with no dependencies. In another workspace package, add `"@ottabase/ottarouter": "workspace:*"` to its
`package.json`.

```typescript
import { Router } from '@ottabase/ottarouter';

interface Env {
    TODOS: KVNamespace;
}

const router = new Router<Env>();

router.get('/health', () => Response.json({ ok: true }));

router.get('/todos/:id', async (c) => {
    const todo = await c.env.TODOS.get(c.params.id, 'json'); // params.id is typed from the pattern
    return todo ? Response.json(todo) : null; // null: not mine, keep looking
});

router.put('/todos/:id', async (c) => {
    await c.env.TODOS.put(c.params.id, JSON.stringify(await c.req.json()));
    return Response.json({ saved: c.params.id });
});

export default router;
```

A router can be the Worker itself. What nothing matches is answered with a 404 and the code `NOT_FOUND`.

## Add routes to an Ottabase app

Routes belong to a package, in its manifest. The app mounts them for you.

```typescript
// ottabase/packages/notes.ts
import { definePackage } from '@ottabase/kernel';
import { Router } from '@ottabase/ottarouter';

export const notesPackage = definePackage<CloudflareEnv>({
    key: 'notes',
    name: 'Notes',
    version: '1.0.0',
    routes: {
        basePath: '/api/notes',
        build: () =>
            new Router<CloudflareEnv>().get('/', (c) => listNotes(c)).get('/:id', (c) => readNote(c, c.params.id)),
    },
});
```

For a route typed on both sides, see `defineEndpoint` in
[`@ottabase/utils`](../utils/README.md#declare-an-endpoint-once).

## Write a pattern

| Segment              | Matches                        | You get                                           |
| -------------------- | ------------------------------ | ------------------------------------------------- |
| Text                 | Exactly that text              | Nothing                                           |
| `:name`              | One segment                    | `c.params.name`, decoded                          |
| `*`, only at the end | One or more remaining segments | `c.params['*']`, as it was sent, slashes included |

- A pattern starts with `/` and has no query string. Read the query from `c.url.searchParams`.
- One slash at the end of an address is forgiven: `/users/42/` matches `/users/:id`.
- `/files/*` does not match `/files`. Add that one separately if you want it.
- There are no regular expressions and no optional segments. Test the value in your handler and return `null` to pass.

> [!WARNING]
>
> A decoded `:name` can contain a slash, because `%2F` is decoded after matching. Check it before you use it in a path.

## Which route wins

Segments are compared from the left. Text beats `:name`, and `:name` beats `*`. For the same pattern, a named method
beats `all()`.

```typescript
router.get('/users/:id', byId);
router.get('/users/search', search); // wins for /users/search, although it comes later
router.get('/users/*', rest); // only gets longer paths, such as /users/42/pets

router.get('/users/:slug', bySlug); // throws RouteConflictError: the same as /users/:id
```

A route with the wrong method is passed over, not refused: there is no automatic 405, and `HEAD` is not answered by a
`GET` route. Use `on(['GET', 'HEAD'], pattern, handler)` for both. `router.routes()` lists every route in the order they
are tried.

## Pass a request on

A handler returns a `Response`, or `null` for "not mine". `handle()` returns `null` when nothing took the request, so
you can chain what comes next:

```typescript
export default {
    async fetch(request, env, ctx) {
        return (await router.handle(request, env, ctx)) ?? env.ASSETS.fetch(request);
    },
} satisfies ExportedHandler<Env>;
```

To stop a request from going further, return a 404 `Response` yourself.

## Do something around every request

Middleware wraps the routes. Code before `next()` runs on the way in, and code after it on the way out.

```typescript
import { withHeaders } from '@ottabase/ottarouter';

router.use('/api', async (c, next) => {
    const headers = { 'Access-Control-Allow-Origin': 'https://app.example.com', Vary: 'Origin' };
    if (c.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const response = await next();
    return response ? withHeaders(response, headers) : null;
});
```

- `use(middleware)` covers everything. `use('/api', middleware)` covers `/api` and what is below it, not `/apifoo`.
- It runs once per request in the order you registered it, also when no route matches.
- **Return what `next()` gave you.** If you drop it, a request that was answered counts as unmatched.
- Pass values to handlers in `c.data`. In middleware `c.params` is empty.
- `withHeaders` adds headers without breaking a WebSocket upgrade or a response from the cache. It keeps several
  `Set-Cookie` headers and merges `Vary`.

To guard one route, wrap its handler:

```typescript
import type { Handler } from '@ottabase/ottarouter';

const adminOnly =
    (handler: Handler<Env>): Handler<Env> =>
    (c) =>
        isAdmin(c) ? handler(c) : Response.json({ code: 'FORBIDDEN' }, { status: 403 });

router.get('/admin/users', adminOnly(listUsers));
```

## Split routes into modules

```typescript
const blog = new Router<Env>().get('/posts', listPosts).get('/posts/:slug', (c) => readPost(c, c.params.slug));

router.mount('/api/blog', blog, { when: (c) => c.env.BLOG_ENABLED === 'true' });
```

The routes of a mounted router join the same table, so the same rules decide between them, and a conflict is still an
error at the start. `when` is asked on each request. While it says `false`, the routes and their middleware do not
exist, and matching goes on. It cannot be asynchronous.

## Handle errors

```typescript
import { redactErrorForLog } from '@ottabase/utils/http-errors';

router.onError((error, c) => {
    if (error instanceof URIError) return Response.json({ code: 'BAD_REQUEST' }, { status: 400 });
    console.error('Request failed', c.path, redactErrorForLog(error));
    return Response.json({ code: 'INTERNAL_SERVER_ERROR' }, { status: 500 });
});
```

- The response of an error in a handler still passes through your middleware, so it gets the CORS headers too.
- An error in middleware is answered directly, without the middleware around it.
- A broken percent-encoding in a `:name` is a `URIError`.
- Without `onError`, the error leaves `handle()` and is yours to catch.
- `notFound(handler)` changes the 404 of `fetch()`. `handle()` never calls it.
- Only the root router may have these two. `mount()` refuses a router that does.

## Reference

| Method                                                     | What it does                                  |
| ---------------------------------------------------------- | --------------------------------------------- |
| `get`, `post`, `put`, `patch`, `delete`, `options`, `head` | A route for one method                        |
| `all(pattern, handler)`                                    | A route for any method                        |
| `on(methods, pattern, handler)`                            | A route for one or more methods by name       |
| `use(middleware)`, `use(prefix, middleware)`               | Middleware                                    |
| `mount(prefix, router, { when })`                          | Another router below a prefix. `/` is allowed |
| `onError(handler)`, `notFound(handler)`                    | Errors, and the 404 of `fetch()`              |
| `handle(request, env, ctx)`                                | A `Response` or `null`                        |
| `fetch(request, env, ctx)`                                 | Always a `Response`                           |
| `routes()`                                                 | Every route, in the order they are tried      |

| On `c`              | What it is                                               |
| ------------------- | -------------------------------------------------------- |
| `req`, `env`, `ctx` | The request, the bindings and the execution context      |
| `url`               | The address as a `URL`, unchanged                        |
| `path`              | The path used for matching, without a slash at the end   |
| `method`            | The method in capitals                                   |
| `params`            | What the pattern captured                                |
| `data`              | An object for passing values from middleware to handlers |

The package also exports the types `Ctx`, `Handler`, `Middleware`, `Next`, `Gate`, `Params` and `PathParams`.

## Limits

- The first request, or a call to `routes()`, closes the router. Registering anything after that throws, so build a new
  router in each test.
- Mounting closes the router you mount.
- Matching goes through the list from the top. That is quick for hundreds of routes, and was not built for thousands.
- It uses only the standard `Request`, `Response` and `URL`, so it also runs in Node 18.2 and later, Deno and Bun.

[PUBLISHING.md](./PUBLISHING.md) is for people who work on the package.
