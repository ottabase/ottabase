---
name: ottabase-migration
description:
    The Ottabase way to evolve the database schema — auto-migrations from Models plus custom migrations for what auto
    can't do. Use for "add a column", "migrate the DB", "schema change", "seed data", "add an index/view/trigger",
    "rename a column". Encodes what auto-migration can and cannot do, and where custom migrations live.
---

# Migrations the Ottabase way

Tables come from your **Models** — you rarely hand-write DDL. `POST /api/ottaorm/init` runs `autoInit` (engine in
`@ottabase/ottaorm`), which collects every schema via `getAllSchemas()` and applies it to D1. In prod it requires
`MIGRATION_SECRET` (`checkMigrationAuth`); it's also callable from Admin › Migrations and on tenant bootstrap.

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

## What auto-migration can / cannot do

- **Can**: create missing tables, add new columns, ensure declared indexes, run tracked custom migrations. History lives
  in `_ottabase_migrations`; results report `tablesCreated` / `columnsAdded` / `indexesEnsured` / `customMigrationsRun`.
- **A new NOT NULL column needs a DEFAULT** (otherwise it can't backfill existing rows). Without one the run answers
  `success: false` and names the column in `message`. A removed column that was kept is named too and is no failure,
  unless it is NOT NULL without a DEFAULT: the table refuses new rows then, and `success` is `false`.
- **Can** rename a column with its data, once you declare it (next section).
- **Cannot** drop a column by default. `allowDestructive: true` (`MIGRATION_ALLOW_DESTRUCTIVE` or request body) deletes
  **every** column the models no longer have, with its data. **No automatic rollback**: reversing a schema change is
  manual.

## Rename a column

Init cannot tell a rename from a removed column and a new one, so say it. In the same change:

1. Rename the column in the Model.
2. Add it to the `renameMap` of the package that owns the table (`ottabase/packages/app.ts` for otta-web's own tables,
   `ottabase/packages/core.ts` in otta-worker). The names are the database's, not the Model's property names:

```ts
renameMap: { notes: { body: 'content' } },
```

Init then renames the column in place and reports it in `columnsRenamed`; no destructive run is needed. Keep the entry
until every database has run init. If init already ran without it, add it now: the next init copies the old values into
the rows whose new column is empty or at its default, and keeps the old column. Check the rows after it.

**When init reports `Detected removed columns`, do not turn on destructive changes to clear it.** That deletes the data.
First find out whether each named column was renamed. Delete only when the owner says the data can go.

## Custom migrations (for what Models can't express)

Reserve these for **seeding, indexes, views, triggers, data backfills** — not for creating tables (Models do that). They
live in the app registry `apps/*/ottabase/migrations/` (combined by `buildAppMigrations(env)`), each an object:

```ts
{
    name: '0001_seed_admin_user',
    up: async (db) => {
        await db.executeRaw(`INSERT OR IGNORE INTO users (...) VALUES (...)`);
    },
    // down?: async (db) => { ... }   // optional, only for reversible data migrations
}
```

Names are ordered; each runs once and is recorded, after columns are renamed and added and before any column is deleted.
So a migration that names a renamed column must check that it is still there, and one that inserts into a table must
first drop a removed column that is `NOT NULL` without a default. Editing the Model and running init is enough for new
tables and columns. To change values while moving them to another column, copy them in a migration. It first checks that
the old column exists (a new database never had it), and matches the new column's default as well as `NULL` (here `''`),
or it copies nothing and the old column is still deleted later:

```ts
up: async (db) => {
    const { results } = await db.executeRaw('PRAGMA table_info("notes")');
    if (!results.some((column: { name: string }) => column.name === 'body')) return;
    await db.executeRaw("UPDATE notes SET content = trim(body) WHERE content IS NULL OR content = ''");
},
```

## Gotchas

- The engine source is `packages/ottaorm/src/migrations` (`autoInit` / runtime generator); import `autoInit`,
  `runMigrations` and the `Migration` type from the `@ottabase/ottaorm` root — there is no `/migrations` subpath. There
  is **no `@ottabase/migrate` package** — don't import from it.
- `up`/`down` receive the `DbDriver` from both `autoInit` and `runMigrations`: use `db.executeRaw(sql)`.
- After `clean:d1` / `clean:state`, re-run bootstrap + init to rebuild the schema.
- A new NOT NULL column without a DEFAULT will fail the migration — add one.

## Authoritative sources

`AGENTS.MD` → "Auto-Migrations", "Schema Collection". `packages/ottaorm/README.md` (migration engine + `Migration`
shape), `apps/otta-web/ottabase/migrations/index.ts`, `apps/otta-web/worker/routes/ottaorm-init.ts`. Full docs:
`/llms-full.txt`.
