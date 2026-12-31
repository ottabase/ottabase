# @ottabase/vault

Backs up the whole database and your files to a bucket of your own every night, and brings them back. It can also hand
one customer all of their data as a file.

Cloudflare keeps its own history of the database (Time Travel, up to 30 days). Vault gives you a copy that you control,
in plain JSON, that any tool can read.

## Install

```bash
pnpm otta add vault my-app
```

[`otta add`](../cli/README.md#add-a-package-to-an-app) writes the composition `ottabase/packages/vault.ts`, the line in
the package list and the admin page. Then [run the migrations](../kernel/README.md#install-packages-in-an-app), which
adds the nightly task. otta-web and the `saas` preset already have it.

It needs the binding `OBCF_R2_VAULT`, a bucket that is in `wrangler.jsonc` from the start.

> [!WARNING]
>
> Do not use a bucket that a route or a domain serves. A backup holds every row of every customer, under names that can
> be guessed.

## Quick example

From the admin, open Infrastructure > Vault. From code:

```typescript
import { vault } from '../../ottabase/packages/vault';

const made = await vault.backup(env, { label: 'before the import' });
const [newest] = await vault.list(env);
console.log(made.id, newest?.tables.length);
```

## What happens every night

At 02:23 UTC the task `vault:backup` copies every table and file, and deletes backups older than 30 days. The newest one
always stays. You can pause it or move it under Admin > Infrastructure > Scheduled tasks.

System readiness reports a problem when the newest backup is older than 48 hours.

## Bring data back

```typescript
import { vault } from '../../ottabase/packages/vault';

await vault.restore(env, id);
await vault.restore(env, id, { tables: ['posts'], truncate: false });
```

- The first line empties each table and puts the backup's rows in, all in one transaction.
- With `truncate: false`, rows are added, or changed where the id exists. Nothing is deleted, except a row that holds a
  unique value (a slug, say) which the backup has under another id.
- Emptying a table can empty others: where a foreign key says `ON DELETE CASCADE`, the database deletes the children
  with their parent. If you bring back only some tables, name the children too, or pass `truncate: false`.
- A row can belong to one that is in neither the backup nor the database. If the database has a foreign key for it, the
  row is left out and named in the result, in `withoutParent`. The backup still has it. With `ON DELETE SET NULL`, and a
  column that may be empty, the row comes back with that column empty and is named in `keptWithoutParent`. The admin
  shows both.
- A column that the table no longer has is left out and reported. So is a table that is gone.
- Files go back under their old names, each with its own content type, cache settings and custom metadata. A file that
  has not changed is skipped.

In the admin you type the backup's id to confirm.

## Give a customer their data

Anybody who is signed in can download their data from `GET /api/vault/export/me`: the organization's rows if they manage
it, their own rows otherwise. A platform administrator can take any organization's from the Vault page.

You say what that download holds. Nothing leaves through `/export/me` that is not listed, so a table or a column you add
later stays in until you list it:

```typescript
createVaultPackage({
    vault,
    resolveCaller,
    exportTables: {
        posts: { columns: ['id', 'title', 'content', 'published_at'] },
        // No organization column to go by: a person's rows only
        todos: { columns: ['id', 'title', 'completed'], organizationColumn: null },
        // Not part of a person's own download
        organization_members: { columns: ['user_id', 'role'], userColumn: null },
    },
});
```

- Leave out what your own pages do not show that person: hashes and secrets, other people's addresses, private notes.
- A person gets the rows that carry their id and belong to the organization they are in now, or to none. What they wrote
  in an organization they have left is that organization's.
- Without `exportTables` the route answers 404 `EXPORT_NOT_CONFIGURED`.

The file has one JSON object on each line, `{ "table": "posts", "row": { … } }`. The operator's export on the Vault
page, and the one from code, cover every column of every table with an `organization_id` column, or `user_id` for a
person. From code:

```typescript
import { vault } from '../../ottabase/packages/vault';

const rows = vault.export(env, { column: 'organization_id', value: organizationId });
return new Response(rows, { headers: { 'Content-Type': 'application/x-ndjson' } });
```

## Choose which files are kept

The composition names the buckets. A name must stay the same, because the backups use it:

```typescript
import { createVault, d1Driver } from '@ottabase/vault';

export const vault = createVault<CloudflareEnv>({
    driver: (env) => d1Driver(env.OBCF_D1),
    bucket: (env) => env.OBCF_R2_VAULT ?? null,
    appId: () => 'my-app',
    objects: {
        buckets: { public: (env) => env.OBCF_R2, private: (env) => env.OBCF_R2_PRIVATE },
        exclude: ['og/'],
    },
});
```

Each file is stored once, however many backups it is in, so a night in which nothing changed copies nothing. Leave
`objects` out to keep the database only, or pass `{ objects: false }` to one `backup` or `restore`.

## Reference

### Entry points

| Import                  | Holds                                                      |
| ----------------------- | ---------------------------------------------------------- |
| `@ottabase/vault`       | `createVault`, `createVaultPackage`, `d1Driver`, the types |
| `@ottabase/vault/react` | `VaultSettings`, the admin page                            |

Give `VaultSettings` the same `schedule`, `retentionDays` and limits as the package below, and a `tasksLink` to wherever
your app shows its scheduled tasks. The page points there when the nightly run made no backup.

### Options

`createVault` takes `driver`, `bucket` and `appId`, and optionally `objects`, `exclude` (tables to leave out), `prefix`
(`vault`) and `pageSize` (1000 rows at a time).

`createVaultPackage` takes `vault` and `resolveCaller`, and optionally:

| Option                       | Meaning                                                  | Default                      |
| ---------------------------- | -------------------------------------------------------- | ---------------------------- |
| `schedule`                   | When the nightly backup first runs                       | `23 2 * * *`                 |
| `retentionDays`              | How long backups are kept                                | 30                           |
| `staleAfterHours`            | Age of the newest backup at which the health check fails | 48                           |
| `maxManualBackups`           | Backups made by hand that may exist at once              | 10                           |
| `minBackupIntervalMinutes`   | Wait between two of them. 0 turns it off                 | 10                           |
| `tenantColumn`, `userColumn` | The columns that an export goes by                       | `organization_id`, `user_id` |
| `basePath`                   | Where the routes are                                     | `/api/vault`                 |

### Routes

Under `/api/vault`. All are for platform administrators, except `/export/me`.

| Route                                       | Does                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------- |
| `GET /backups`, `GET /backups/:id`          | The backups, newest first, or one                                    |
| `POST /backups`                             | Makes one: `tables`, `label`, `objects`                              |
| `POST /backups/:id/restore`                 | Brings one back: `confirm` (its id), `tables`, `truncate`, `objects` |
| `DELETE /backups/:id`                       | Deletes one                                                          |
| `GET /export?organizationId=` or `?userId=` | One customer's rows                                                  |
| `GET /export/me`                            | The rows of whoever asks                                             |

### In the bucket

```text
vault/<appId>/<id>/started.json            when it began
vault/<appId>/<id>/manifest.json           what is in it, and the CREATE statements
vault/<appId>/<id>/<table>.ndjson          one row on each line
vault/<appId>/<id>/objects.<name>.ndjson   the files of one bucket, each with its metadata
vault/<appId>/_objects/<etag>              the contents of the files
```

The manifest is written last. A backup that stopped half way has none, and does not appear in the list. The first
nightly run that is a day or more later deletes what it left. While a backup is being written, no stored file is
deleted. Only one that starts in the very moment the files are being deleted can still lose an old file it needs, so do
not start one while a prune runs.

## Limits

- A backup is not a picture of one moment. It reads the tables one after another while your app goes on writing.
    - Rows added meanwhile are in it, with what they belong to. A new row can be missed only if it does not go to the
      end of its table: its number is lower than the last one's, or it takes the place of a last row that was just
      deleted.
    - A row changed or deleted meanwhile may be in it as it was before, and so without its parent if that was deleted
      too. Tables that `autoInit` makes have no foreign keys, so a restore into them cannot see such a row and puts it
      back.
    - For one exact moment use Cloudflare's Time Travel, or back up while nobody writes.
- A backup reads the whole database. That counts towards your D1 rows.
- One table is held in memory while it is written, and the first copy of a large bucket may not fit in one run.
- It keeps the rows, not the schema. To restore into an empty database, run the migrations first.
- Cloudflare's own tables and the list of migrations are never included.
