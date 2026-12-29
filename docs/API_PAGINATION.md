# Pagination

Every list in an Ottabase app comes back in one shape and takes the same parameters. Read this when you call a list
endpoint, or write one.

```http
GET /api/ottaorm/todos?page=2&per_page=20&sort=createdAt&order=desc
```

```json
{
    "data": [{ "id": "t1", "title": "Water the plants" }],
    "pagination": {
        "page": 2,
        "perPage": 20,
        "total": 75,
        "totalPages": 4,
        "next": "/api/ottaorm/todos?page=3&per_page=20",
        "prev": "/api/ottaorm/todos?page=1&per_page=20"
    }
}
```

`next` and `prev` are `null` at the ends. They keep your search, filter and order.

## Ask for a page

These work on `/api/ottaorm/:entity`, for every model
[the CRUD route serves](./RBAC_MULTI_TENANT_GUIDE.md#what-the-crud-route-serves):

| Parameter  | Default | What it does                                                  |
| ---------- | ------- | ------------------------------------------------------------- |
| `page`     | `1`     | The page, from 1 to 1000                                      |
| `per_page` | `15`    | Rows on a page, up to 100                                     |
| `sort`     | The id  | The field to order by                                         |
| `order`    | `asc`   | `asc` or `desc`                                               |
| `search`   | None    | Text to find in the model's searchable fields, up to 48 bytes |
| `where`    | None    | Conditions, as JSON                                           |

`perPage`, `orderBy` and `orderDirection` mean the same as `per_page`, `sort` and `order`.

You can go 10,000 rows deep. Beyond that, narrow the list with a filter.

### Filter

`where` is a JSON object, encoded for the address. Fields next to each other all have to match:

```json
{ "completed": false, "title": { "$contains": "plants" } }
```

- Compare with `$eq`, `$ne`, `$gt`, `$gte`, `$lt` and `$lte`
- Choose from a list with `$in` and `$nin`
- Match text with `$contains`, `$startsWith` and `$endsWith`
- Find empty fields with `null` or `{ "$null": true }`
- Combine with `$and` and `$or`, each a list of objects

A field the model does not have is refused with 400 `INVALID_QUERY`, so a typing mistake never answers with every row.
So is a field the model hides from answers, such as a password hash: it cannot be filtered, looked up or checked for
uniqueness either. An `orderBy` that is no column, or that names a hidden one, gives the usual order.

A value is read as the column's type, wherever it comes from in the address:

| Column  | You may send                                                    |
| ------- | --------------------------------------------------------------- |
| Date    | Milliseconds, or ISO 8601: `2026-01-31`, `2026-01-31T12:00:00Z` |
| Boolean | `true`, `false`, `1`, `0`, as a value or as text                |
| Number  | A number, or text such as `"5"`                                 |
| Text    | Text. A number is read as text                                  |

A date alone is midnight UTC, and a time without an offset is UTC. A value that cannot be read that way, such as
`"yesterday"` for a date or `"maybe"` for a boolean, is refused with 400 `INVALID_QUERY`.

### Without pages

`limit` and `offset` return a window instead, up to 1000 rows. `total` is then the number of rows you got, not the
number there are. You cannot mix them with `page`.

### One row

By its id, or by any field:

```http
GET /api/ottaorm/posts/123
GET /api/ottaorm/posts?field=slug&value=hello-world
```

You get the row itself, without `data` around it, or a 404.

### When it refuses

A number out of range, a search that is too long, broken JSON or a mix of `limit` and `page` is a `400 INVALID_QUERY`.
`details` says which.

## In a page

`createModelHooks` builds the address for you:

```tsx
import { createModelHooks } from '@ottabase/ottaorm/client';

interface Todo {
    id: string;
    title: string;
}

const todos = createModelHooks<Todo>({ entityName: 'todos' });

export function TodoList() {
    const list = todos.useInfiniteList({ orderBy: 'createdAt' });
    const rows = list.data?.pages.flatMap((page) => page.data) ?? [];

    return (
        <>
            <ul>
                {rows.map((row) => (
                    <li key={row.id}>{row.title}</li>
                ))}
            </ul>
            {list.hasNextPage && <button onClick={() => list.fetchNextPage()}>Show more</button>}
        </>
    );
}
```

- `useList` returns the rows without `pagination`. With no `limit`, those are the first 15.
- `useInfiniteList` loads page after page.
- `useFind('slug', 'hello-world')` returns one row.

For numbered pages, use `useApiQuery` and read `pagination` yourself:

```tsx
import { useApiQuery } from '@ottabase/ottaorm/client';
import type { PaginatedResponse } from '@/lib/api-types';

export function useTodoPage(page: number) {
    return useApiQuery<PaginatedResponse<{ id: string; title: string }>>({
        entity: 'todos',
        queryKey: ['page', page],
        endpoint: `/api/ottaorm/todos?page=${page}&per_page=20`,
    });
}
```

`DataTable` from [`@ottabase/ui-datatable`](../packages/ui-datatable/README.md) has the controls.

## In your own route

```typescript
import { paginatedJsonResponse, parsePaginationParams } from '@ottabase/utils/pagination';
import { Todo } from '../../ottabase/models/Todo';

export async function listTodos(url: URL, userId: string) {
    const { page, perPage } = parsePaginationParams(url.searchParams);
    const result = await Todo.paginate(page, perPage, { userId });

    return paginatedJsonResponse({
        data: result.data.map((todo) => todo.toJson()),
        total: result.total,
        page,
        perPage,
        path: url.pathname + url.search,
    });
}
```

Pass the search with the path: `next` and `prev` are made from it.

`parsePaginationParams` is more forgiving than the CRUD route. A number it cannot use becomes the default, and more than
100 rows becomes 100. It also returns `orderBy`, `order` and `search`. Check `orderBy` against a list of fields before
you use it.

Your own order may differ from the CRUD route's: here the default is `createdAt`, newest first.
