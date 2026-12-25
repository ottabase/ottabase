# @ottabase/db

Runs SQL on D1. It is the thin layer under the models. Reach for it when a query is too special for them, or in a script
that has none.

For everything else use the models of [`@ottabase/ottaorm`](../ottaorm/README.md). They know about organizations and
rules, and this does not.

## Install

Apps made from the `web`, `landing` and `worker` templates have it. To use it in a package of your own, add
`"@ottabase/db": "workspace:*"` to its dependencies.

## Quick example

```typescript
import { createD1Driver, raw } from '@ottabase/db/drizzle-d1';

const driver = createD1Driver(env.OBCF_D1);
const { results } = await raw<{ status: string; n: number }>(
    driver,
    'SELECT status, COUNT(*) AS n FROM invoices WHERE organization_id = ? GROUP BY status',
    [organizationId],
);
console.log(results[0]?.n);
```

> [!WARNING]
>
> Always ask for the organization, as here. Nothing adds it for you. Put values into the list, never into the text.

## Change rows

```typescript
import { createD1Driver, raw } from '@ottabase/db/drizzle-d1';

const driver = createD1Driver(env.OBCF_D1);
const done = await raw(driver, 'DELETE FROM drafts WHERE organization_id = ? AND updated_at < ?', [
    organizationId,
    Date.now() - 86_400_000,
]);
console.log(done.meta?.changes);
```

To change several things together, or none of them, use `executeBatch`:

```typescript
import { createD1Driver } from '@ottabase/db/drizzle-d1';

await createD1Driver(env.OBCF_D1).executeBatch([
    {
        sql: 'UPDATE wallets SET credits = credits - ? WHERE id = ? AND organization_id = ?',
        params: [10, 'a', organizationId],
    },
    {
        sql: 'UPDATE wallets SET credits = credits + ? WHERE id = ? AND organization_id = ?',
        params: [10, 'b', organizationId],
    },
]);
```

## Use Drizzle

```typescript
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { usersTable } from '@ottabase/ottaorm';

const db = createD1Driver(env.OBCF_D1).getDb();
const users = await db.select().from(usersTable).limit(10);
console.log(users.length);
```

## Reference

### Entry points

| Import                    | Holds                                                         |
| ------------------------- | ------------------------------------------------------------- |
| `@ottabase/db/drizzle-d1` | `createD1Driver`, `D1Driver`, `raw`, `isD1Database`           |
| `@ottabase/db/drizzle`    | `raw`, `BaseDbDriver` for a driver of your own, and the types |
| `@ottabase/db`            | Nothing. Use one of the two above                             |

### Methods of a driver

| Method                     | Does                                                       |
| -------------------------- | ---------------------------------------------------------- |
| `executeRaw(sql, params)`  | Runs one statement, and gives what D1 gives                |
| `executeBatch(statements)` | Runs several as one                                        |
| `execute(query)`           | Runs a query made with Drizzle's `sql`, and gives the rows |
| `getDb()`, `getD1()`       | Drizzle, and the binding itself                            |

`createD1Driver(binding, { schema, log })` takes a Drizzle schema, and `log: true` to see each statement.

## Limits

- It is for D1. Another database needs a driver that extends `BaseDbDriver`.
- D1 has no transaction that you keep open. `executeBatch` is all or nothing, but you cannot read in between.
