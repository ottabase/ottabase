# @ottabase/ottaorm

OttaORM is the data layer of an Ottabase app: one fat model class per table on Cloudflare D1, holding its queries,
relationships, validation, permissions and form metadata. Reach for it whenever a feature stores something. The same
class gives you automatic migrations, a REST API behind row-level security, and React hooks.

It is part of every Ottabase app, so there is nothing to install. In another workspace package, add
`"@ottabase/ottaorm": "workspace:*"` and `drizzle-orm` to its `package.json`. The React hooks also need
`@tanstack/react-query`.

| Import                     | What it holds                                                         |
| -------------------------- | --------------------------------------------------------------------- |
| `@ottabase/ottaorm`        | Models, queries, validation, row-level security, migrations, CRUD API |
| `@ottabase/ottaorm/client` | React hooks and the query provider                                    |
| `@ottabase/ottaorm/models` | The core models alone                                                 |
| `@ottabase/ottaorm/base`   | `BaseModel` and the query builder alone                               |

## Add a model

Four files and one request take you from nothing to a table with an API. Paths are inside your app, for example
`apps/otta-web`.

### Define the table

The table lives in `Name.schema.ts`, next to its model.

```typescript
// ottabase/models/Project.schema.ts
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const projectsTable = sqliteTable('projects', {
    id: text('id')
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    organizationId: text('organization_id').notNull(),
    title: text('title').notNull(),
    done: integer('done', { mode: 'boolean' }).default(false).notNull(),
    createdAt: integer('created_at')
        .$defaultFn(() => Date.now())
        .notNull(),
    updatedAt: integer('updated_at')
        .$defaultFn(() => Date.now())
        .notNull(),
});
```

Keep dates in a plain `integer` column with a `date` cast on the model. OttaORM writes them as milliseconds, which
Drizzle's `mode: 'timestamp'` does not accept.

### Write the model

```typescript
// ottabase/models/Project.ts
import { BaseModel, type ModelFields, type PackageType } from '@ottabase/ottaorm';
import { projectsTable } from './Project.schema';

export { projectsTable } from './Project.schema';

export class Project extends BaseModel {
    static entity = 'projects';
    static table = projectsTable;
    static packageName = 'app';
    static packageType: PackageType = 'app';

    static casts = {
        done: 'boolean' as const,
        createdAt: 'date' as const,
        updatedAt: 'date' as const,
    };

    protected static fields: ModelFields = {
        title: {
            type: 'string',
            searchable: true,
            uiConfig: { label: 'Title' },
            validation: { rules: 'required|max:120' },
        },
        done: { type: 'boolean', uiConfig: { label: 'Done' } },
    };

    static async open() {
        return this.where({ done: false }, { orderBy: 'createdAt', orderDirection: 'desc' });
    }

    async toggle() {
        this.set('done', !this.get('done'));
        return this.save();
    }
}
```

### Wire it into the app

Add the table, the model and a policy to the app's own package. The policy says who may read and write the rows: without
one, the API refuses the model.

```typescript
// ottabase/packages/app.ts
import { definePackage } from '@ottabase/kernel';
import { RLSPolicies } from '@ottabase/ottaorm';
import { Project, projectsTable } from '../models/Project';

export const appPackage = definePackage<CloudflareEnv>({
    key: 'app',
    name: 'My app',
    version: '1.0.0',
    tables: { projectsTable }, // the key must end in "Table"
    models: [Project],
    policies: [{ model: 'projects', policy: RLSPolicies.TenantScoped() }],
});
```

Two more lines, when you need them:

- Add `'projects'` to `GENERIC_CRUD_ALLOWLIST` in `worker/routes/ottaorm-crud.ts` to open the model to the REST API and
  the React hooks. Every model is closed until it is listed.
- Export the table from `ottabase/db/schema.ts` if you use drizzle-kit (the app's `db:push` and `db:studio` scripts).

### Create the table

```bash
curl -X POST http://localhost:3004/api/ottaorm/init
```

This creates missing tables, columns and indexes, and it is safe to run again. See [Migrations](#migrations) for
production and for the changes it cannot make.

### Use it

In a route handler the app has already connected the database, so you call the model.

```typescript
import { Project } from '../../ottabase/models/Project';

const project = await Project.create({ title: 'New site', organizationId });
await project.toggle();

const open = await Project.open();
return Response.json({ projects: open.map((row) => row.toJson()) });
```

A model call runs with the full rights of the server. Row-level security applies to requests that go through the REST
API, not to your own calls, so filter by `organizationId` yourself.

## Describe a model

Everything about a model is a static property of its class.

| Property                              | What it does                                                      |
| ------------------------------------- | ----------------------------------------------------------------- |
| `entity`, `table`                     | The table's name and its Drizzle definition. Required             |
| `primaryKey`                          | Default `'id'`. A missing `id` is filled with a UUID on create    |
| `connection`                          | Which registered database to use. Default `'default'`             |
| `casts`                               | How a column is converted when it is read and written             |
| `fields`                              | Labels, form and table settings, search and validation, per field |
| `defaults`                            | Values merged into a new record                                   |
| `hidden`                              | Fields left out of `toJson()`, the API and the admin screens      |
| `writable`                            | `{ create: [], update: [] }`: the only fields the API may write   |
| `deferred`                            | Large columns that lists do not load                              |
| `softDeletes`                         | Mark rows as deleted instead of removing them                     |
| `displayName`, `displayNamePlural`    | Names for the admin screens                                       |
| `defaultSort`, `defaultSortDirection` | The order of generated lists                                      |
| `admin`, `adminActions`               | The model's place in [CrudHub](#show-a-model-in-crudhub)          |

### Casts

| Cast                         | In the database     | From `get()`      |
| ---------------------------- | ------------------- | ----------------- |
| `boolean`                    | `INTEGER`           | `true` or `false` |
| `date`, `datetime`           | `INTEGER` (ms)      | `Date`            |
| `json`, `array`              | `TEXT`              | Object or array   |
| `integer`, `number`, `float` | `INTEGER` or `REAL` | Number            |
| `string`                     | `TEXT`              | String            |

A `json` or `array` value is turned into text for you when it is saved. If the column uses Drizzle's `mode: 'json'`,
Drizzle does it instead. A model with an `updatedAt` cast gets a new `updatedAt` on every update. `toJson()` returns
dates as milliseconds.

### Fields

One entry in `fields` feeds the generated form, the data table, search and validation.

```typescript
import type { ModelFieldDescriptor } from '@ottabase/ottaorm';

const priority: ModelFieldDescriptor = {
    type: 'string',
    editable: true, // false: the API refuses to write it
    searchable: true, // part of ?search=
    sortable: true,
    uiConfig: { label: 'Priority', description: 'How soon it matters', placeholder: 'Pick one' },
    formConfig: {
        fieldType: 'select',
        options: [
            { id: 'low', name: 'Low' },
            { id: 'high', name: 'High' },
        ],
    },
    tableConfig: { visible: true, colWidth: 120 },
    validation: { rules: 'required', messages: { required: 'Choose a priority' } },
};
```

[`@ottabase/forms`](../forms/README.md) lists what each `fieldType` renders.

## Read records

| Call                                                       | Returns                                        |
| ---------------------------------------------------------- | ---------------------------------------------- |
| `find(id)`                                                 | The record, or `null`                          |
| `first(where)`                                             | The first match, or `null`                     |
| `where(where, options)`, `whereIn(field, values, options)` | An array                                       |
| `all(options)`                                             | Every row, up to a ceiling                     |
| `paginate(page, perPage, where, options)`                  | One page with its totals                       |
| `search(term, fields, where, options)`                     | Rows where any of the fields contains the term |
| `searchPaginate(term, fields, page, perPage, where)`       | The same, one page at a time                   |
| `pages({ perPage, where })`                                | An async iterator over a whole table           |
| `count(where)`, `sums(fields, where)`                      | A number, or one number per field              |
| `isUnique(field, value, { where, ignoreId })`              | `true` when nobody else has the value          |

`options` takes `orderBy`, `orderDirection`, `limit`, `offset`, `select` and `withDeferred`. A page is
`{ data, total, page, perPage, totalPages, hasNextPage, hasPrevPage }`, 15 rows by default.

```typescript
const project = await Project.find(id);
const recent = await Project.where({ organizationId }, { orderBy: 'createdAt', orderDirection: 'desc', limit: 10 });
const page = await Project.paginate(1, 20, { organizationId, done: false });
```

A record is an instance, not a plain object: read a value with `get('title')`, get plain data with `toJson()`, and read
the row again with `refresh()`.

### Filter

A where object is a set of conditions joined with AND. An array means "one of", and `null` means "is empty".

```typescript
await Project.where({
    organizationId,
    id: ['a', 'b'],
    createdAt: { $gte: Date.now() - 7 * 86_400_000 },
    $or: [{ done: true }, { title: { $contains: 'launch' } }],
});
```

| Operators                                  | Meaning                                     |
| ------------------------------------------ | ------------------------------------------- |
| `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte` | Comparison                                  |
| `$in`, `$nin`                              | In or not in a list                         |
| `$null`                                    | `true` for empty, `false` for filled        |
| `$contains`, `$startsWith`, `$endsWith`    | Text match. `%` and `_` are taken literally |
| `$and`, `$or`                              | Groups of where objects                     |

A key that is not a column of the table throws an `UnknownFieldError`. A misspelled operator, or a `where` that is not
an object, throws an `InvalidFilterError`. The API answers both with 400 `INVALID_QUERY`, and a `field` without a
`value` too.

The API reads more strictly than your own code, because its filters come from outside:

- A value is read as the column's type: an ISO date becomes milliseconds, `"false"` becomes false, `"5"` becomes 5 for a
  number column. One that cannot be read that way is refused. Your own `Model.where` takes what you pass, as before.
- A field in the model's `hidden`, or a password field, cannot be filtered, looked up or checked for uniqueness. The
  answer is the one for a field that does not exist. Your own code may still filter on it.
- An `orderBy` that is no column, or that names a hidden one, gives the usual order.

### Build a query step by step

`query()` is the same thing as a chain. It is the easier way to write conditions that depend on input.

```typescript
import { Post } from '@ottabase/ottablog';

const page = await Post.query()
    .where('status', 'published')
    .where('publishedAt', '>=', since)
    .whereIn('categoryId', ids)
    .orWhere((q) => q.where('isFeatured', true).whereNotNull('publishedAt'))
    .search(term, ['title', 'excerpt'])
    .with('author:id{name,image}', 'tags:id{name,slug}')
    .orderBy('publishedAt', 'desc')
    .paginate(1, 20);
```

| Step                                                                   | What it does                                                                                    |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `where(column, value)`, `where(column, operator, value)`               | Operators: `=`, `!=`, `>`, `>=`, `<`, `<=`, `in`, `notIn`, `contains`, `startsWith`, `endsWith` |
| `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`, `whereBetween`   | Shorthands. Also `whereContains`, `whereStartsWith`, `whereEndsWith`                            |
| `orWhere(...)`                                                         | Starts a new branch: `a AND b OR c` reads `(a AND b) OR (c)`                                    |
| `orderBy(column, direction)`, `latest()`, `oldest()`                   | One column. The primary key breaks ties                                                         |
| `select(...columns)`, `limit(n)`, `offset(n)`                          | The primary key is always selected                                                              |
| `with(...relations)`                                                   | Loads [relationships](#load-relationships)                                                      |
| `withTrashed()`, `onlyTrashed()`, `withDeferred()`, `makeVisible(...)` | Include what is normally left out                                                               |
| `clone()`, `toWhere()`                                                 | Branch the query, or see the where object it compiles to                                        |

End the chain with `get()`, `first()`, `firstOrFail()` (throws `RecordNotFoundError`), `paginate()`, `count()`,
`exists()`, `pluck(column)`, `pages(perPage)` or `chunk(size, handler)`. `pages()` and `chunk()` go by primary key and
ignore `search()`.

### Read a whole table

`all()` counts first and throws `OttaORMAllRowsLimitError` when the table is larger than the ceiling, so you never get
part of a table by accident. The template sets the ceiling to 5,000 with `OTTAORM_MAX_ALL_ROWS` in `wrangler.jsonc`. It
cannot go above 10,000. For anything that can grow, walk the table instead:

```typescript
for await (const page of Project.pages({ perPage: 500, where: { done: false } })) {
    await exportRows(page);
}
```

### Leave large columns out of lists

Name a model's heavy columns in `deferred` and lists stop loading them. `find()`, `first()` and `belongsToMany()` still
do.

```typescript
import { BaseModel } from '@ottabase/ottaorm';

export class Article extends BaseModel {
    static entity = 'articles';
    static table = articlesTable;
    static deferred = ['content'];
}

const [article] = await Article.where({});
article.get('content'); // throws: a collection read deferred it

const full = await Article.where({}, { withDeferred: true });
const titles = await Article.where({}, { select: ['title', 'slug'] });
```

Reading a column that was not loaded throws instead of returning `undefined`, so a half-loaded record is never mistaken
for an empty one. Saving such a record leaves the column alone. `deferred` saves time, it does not hide anything: use
`hidden` for that.

## Write records

```typescript
const project = await Project.create({ title: 'New site', organizationId });

project.set('title', 'New website');
await project.save();

project.fill({ title: 'Relaunch', done: true });
await project.save();

await Project.update(id, { done: true });

await project.destroy(); // an instance
await Project.delete(id); // or by id
```

`save()` on a record you read from the database writes what you set or changed since, not the whole row. So when two
requests read the same row and each changes another field, both changes stay: a whole-row write would put the first
one's field back. A field you `set` is written also when the value is the same, a list or object you changed in place is
written too, and with nothing set or changed nothing is written. `updatedAt` is left as it is unless you set it; the
static `update()` moves it. Two saves of the same field still end with the later one: for a counter, or a check against
a value you read, use `updateConstrained()`. A record you build yourself, `new Project({ entity, data })`, writes all of
its data on its first save, and so does every save of a model that has a static `update` of its own.

`create()`, `update()` and `save()` validate against the model's fields first and throw a `ValidationError` when a value
does not fit.

### Keep deleted rows

Set `softDeletes` on the model and give the table a `deletedAt` integer column. Deleting then fills `deletedAt`, and
every query leaves the row out.

```typescript
await Article.delete(id); // sets deletedAt
await Article.withTrashed().where({}); // includes deleted rows
await Article.onlyTrashed(); // only deleted rows
await Article.restore(id);
await Article.forceDelete(id); // removes the row
```

The relationship helpers leave deleted rows out too: `belongsTo()` then answers `null`.

### Write several rows together

`batch()` runs its statements as one D1 batch: all of them succeed or none does. A statement is a string or
`{ sql, params }`, which is what Drizzle's `toSQL()` returns.

```typescript
import { BaseModel } from '@ottabase/ottaorm';

await BaseModel.batch([
    { sql: 'UPDATE projects SET done = 1 WHERE organization_id = ?', params: [organizationId] },
    { sql: 'DELETE FROM project_notes WHERE organization_id = ?', params: [organizationId] },
]);
```

### Adjust a change before it is saved

Override `prepareUpdateMutation` for a rule that must hold for every update, whether it comes from your code or from the
API. Do not override `update()`: the API refuses to write a model that does so without this hook.

```typescript
import { BaseModel, DomainValidationError, type UpdateMutationContext } from '@ottabase/ottaorm';

export class Invoice extends BaseModel {
    protected static async prepareUpdateMutation(data: Record<string, any>, context: UpdateMutationContext) {
        if (context.currentData?.paidAt && 'amount' in data) {
            throw new DomainValidationError('A paid invoice cannot change its amount', {
                code: 'INVOICE_PAID',
                fieldErrors: { amount: 'This invoice is paid' },
            });
        }
        return data;
    }
}
```

## Relationships

A relationship is a method on the model.

```typescript
import { BaseModel, Tag, User } from '@ottabase/ottaorm';

export class Article extends BaseModel {
    static entity = 'articles';
    static table = articlesTable;

    author() {
        return this.belongsTo(User, 'authorId', { select: ['id', 'name', 'image'] });
    }
    notes() {
        return this.hasMany(Note, 'articleId', { orderBy: 'createdAt', orderDirection: 'desc', limit: 20 });
    }
    summary() {
        return this.hasOne(Summary, 'articleId');
    }
    tags() {
        return this.belongsToMany(Tag, articleTagsTable, { withPivot: ['position'] });
    }
}
```

| Method                            | Options                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `belongsTo(Model, foreignKey)`    | `ownerKey`, `select`                                                                                   |
| `hasMany(Model, foreignKey)`      | `localKey`, `select`, `orderBy`, `orderDirection`, `limit`                                             |
| `hasOne(Model, foreignKey)`       | `localKey`, `select`                                                                                   |
| `belongsToMany(Model, joinTable)` | `foreignKey`, `otherKey`, `localKey`, `relatedKey`, `select`, `orderBy`, `orderDirection`, `withPivot` |

`belongsToMany` works out the join columns from the entity names: `articles` and `tags` give `articleId` and `tagId`.
Pass `foreignKey` and `otherKey` when yours are different.

If two models import each other, import the related one inside the method: `const { Note } = await import('./Note')`.

### Load relationships

```typescript
const article = await Article.find(id);
await article.load('author', 'tags');
article.get('author'); // plain data, not an instance

const articles = await Article.query().with('author:id{name,image}', 'tags.category:id{name}').get();
```

In `with()`, `author:id{name,image}` keeps only those fields plus the key, and a dot loads a relationship of a
relationship. Extra join columns named in `withPivot` arrive under `pivot`.

Both run one query per record and relationship. For a long list, fetch the related rows once with `whereIn()` and match
them yourself.

### Change a many-to-many relationship

Three protected helpers write the join table. Wrap them in methods with names of your own.

```typescript
import { BaseModel, Tag } from '@ottabase/ottaorm';

export class Article extends BaseModel {
    static entity = 'articles';
    static table = articlesTable;

    setTags(ids: string[]) {
        return this.syncPivot(Tag, articleTagsTable, ids);
    }
    addTags(ids: string[]) {
        return this.attachPivot(Tag, articleTagsTable, ids, { pivot: { position: 0 } });
    }
    removeTags(ids?: string[]) {
        return this.detachPivot(Tag, articleTagsTable, ids);
    }
}
```

`syncPivot` makes the list exactly `ids` in one batch and leaves the rows that stay untouched. `attachPivot` skips ids
that are already there. `detachPivot` without ids removes them all.

## Validation

Rules come from `fields`, and the same rules check a form in the browser and a write on the server.

| Rule             | Applies to                          |
| ---------------- | ----------------------------------- |
| `required`       | Any type                            |
| `email`, `url`   | Text                                |
| `min:N`, `max:N` | Length of text, or size of a number |
| `alpha_dash`     | Text: letters, numbers, `-` and `_` |
| `in:a,b`         | Text: one of the listed values      |

Join rules with a pipe: `'required|min:2|max:120'`. A field's `type` is checked too, so an `integer` field refuses
`1.5`. Any other rule name is ignored.

```typescript
const { success, errors } = Project.validate({ title: '' }, 'create');
// success: false, errors: { title: 'This field is required' }

const schema = Project.getZodSchema('update'); // the Zod schema itself
```

`buildZodSchema(fields, mode)` and `validateField(field, value)` do the same for field metadata without a model.

For a rule that involves more than one field, throw a `DomainValidationError` from the model, as in
[the example above](#adjust-a-change-before-it-is-saved). The API answers with its `code`, its `fieldErrors` and its
`status` (422 unless you say 400).

## Row-level security

Row-level security decides which rows a request may read or write. You add it to a model with a policy, and the REST API
applies the policy to every request. [Roles and tenants](../../docs/RBAC_MULTI_TENANT_GUIDE.md) explains the model of
organizations, roles and permissions around it.

### Choose a policy

| Policy                               | Who reaches a row                                                       |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `RLSPolicies.TenantScoped()`         | Members of the active organization, by `organizationId`                 |
| `RLSPolicies.UserScoped()`           | The person in `userId`                                                  |
| `RLSPolicies.OwnerOnly(field)`       | The person in another column, such as `createdBy`                       |
| `RLSPolicies.Hierarchical()`         | The person, inside the active organization (and app, when there is one) |
| `RLSPolicies.AppScoped()`            | Everyone, signed in or not, in the app named by `appId`                 |
| `RLSPolicies.PublicReadOnly()`       | Everyone, to read. Nobody writes                                        |
| `RLSPolicies.PermissionBased([...])` | Holders of every permission listed                                      |
| `RLSPolicies.AdminOnly()`            | Platform administrators                                                 |

`TenantScoped(true)` and `Hierarchical(true)` also allow rows that belong to no organization. Declare the policy in the
package manifest (`policies: [...]`), or call `registerPolicy()` after `initRLS()`.

On create, the scoping column is filled in from the caller. On any write, a different value is refused.

### Write your own policy

```typescript
import { registerPolicy } from '@ottabase/ottaorm';

registerPolicy({
    model: 'projects',
    policy: {
        level: 'custom',
        requiredPermissions: ['projects:edit'],
        filter: (context) => {
            if (!context.userId || !context.organizationId) return null; // refuse
            return { organizationId: context.organizationId, ownerId: context.userId };
        },
    },
    contextFields: ['organizationId'],
    enforceOnWrite: { ownerId: 'userId' },
});
```

- `filter` returns a where object, or `null` to refuse the request. An array means "one of", and an empty array matches
  nothing.
- `contextFields` (`organizationId`, `appId`, `userId`) and `enforceOnWrite` (your column, then the context value) are
  filled in on create and checked on every write. A custom policy needs them, because only the standard levels do it by
  themselves.
- `readOnly: true` blocks writes. `requirePlatformAdmin: true` asks for a platform administrator.
- `requiredPermissions` understands wildcards: `projects:*`, `*:edit` and `*:*`. A single `*` grants nothing, and names
  have two parts.
- Avoid `requiredRoles`: it compares role names without asking in which organization the role was given.

### What it guarantees

- No policy means no access, and so does a policy that names a column the table does not have.
- The policy's filter is applied last, so a caller's `where` can narrow the result and never widen it.
- An organization in the context counts only when it is in `memberOrganizationIds`. If that list is missing, the request
  is refused. Platform administrators are the exception.
- An update or delete repeats the policy's conditions, and the `updatedAt` or `version` it read, in the statement that
  writes. If the row changed in between, the answer is a 409 with the code `STALE_WRITE`.
- A refusal is a plain 401 or 403. The reason goes to the audit log as `rls_security`, with field names and no values.
  `getRecentViolations(50)` reads the latest ones, up to 1,000.

### The security context

`SecurityContext` is what the policies see: `userId`, `organizationId`, `appId`, `roles`, `permissions`,
`platformAdmin`, `memberOrganizationIds` and `memberGroupIds`. In the app, `getSecurityContext(request, session, env)`
from `worker/lib/auth-utils.ts` builds it.

If you build one yourself, take every value from a verified session, never from a header or the request body.
`rlsMiddleware(request, env, getContext)` insists on a function for that reason.

```typescript
import { executeSecureCrudRequest, parseCrudRequest, type SecurityContext } from '@ottabase/ottaorm';

export async function handle(request: Request, context: SecurityContext) {
    const crud = await parseCrudRequest(request, new URL(request.url), '/api/ottaorm');
    if (!crud) return new Response(null, { status: 404 });
    const result = await executeSecureCrudRequest(crud, context);
    return Response.json(result.success ? result.data : { error: result.error }, { status: result.status });
}
```

`executeSecureCrudRequest` takes `{ prepareAuthorizedMutation }` as a third argument. It runs after the row has been
authorized and before it is validated, and returns the body to save or a response. Use it for rules that need the
session, and `prepareUpdateMutation` for rules of the model.

## REST API

A model listed in `GENERIC_CRUD_ALLOWLIST` is served at `/api/ottaorm/{model}`.

| Request                                           | Result                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/ottaorm/projects`                       | A page: `{ data, pagination }`                                   |
| `GET /api/ottaorm/projects/123`                   | One record                                                       |
| `GET /api/ottaorm/projects?field=slug&value=site` | One record by another field                                      |
| `GET /api/ottaorm/projects?search=launch`         | A page of matches in the `searchable` fields                     |
| `GET /api/ottaorm/projects/unique`                | `{ unique }`, for `uniqueField`, `uniqueValue`, `uniqueIgnoreId` |
| `POST /api/ottaorm/projects`                      | Creates a record. Status 201                                     |
| `PATCH /api/ottaorm/projects/123`                 | Updates it. `PUT` does the same                                  |
| `DELETE /api/ottaorm/projects/123`                | Deletes it                                                       |

Lists also take `where` (JSON), `orderBy` and `orderDirection`. [API pagination](../../docs/API_PAGINATION.md) shows the
response in full.

| Parameter or part      | Allowed                                     |
| ---------------------- | ------------------------------------------- |
| `page`                 | 1 to 1,000. Default 1                       |
| `perPage`              | 1 to 100. Default 15                        |
| `page` times `perPage` | At most 10,000 rows deep                    |
| `limit`                | 1 to 1,000, instead of `page` and `perPage` |
| `offset`               | 0 to 100,000. Without `limit`, 1,000 rows   |
| `search`               | 48 bytes                                    |
| Request body           | 1 MiB                                       |

A value out of range is a 400, never a silent correction. With `limit` or `offset`, `pagination.total` is the number of
rows returned, not the number that match.

| Status   | Code                            | Why                                                         |
| -------- | ------------------------------- | ----------------------------------------------------------- |
| 400      | `INVALID_QUERY`, `INVALID_BODY` | Bad parameter or JSON                                       |
| 400      | `FIELD_NOT_WRITABLE`            | The body names a field the model does not let callers write |
| 401, 403 | `UNAUTHORIZED`, `FORBIDDEN`     | The policy refused the request                              |
| 403      | `CRUD_NOT_ALLOWED`              | The model is not in the allowlist                           |
| 404      | `MODEL_NOT_FOUND`, or none      | No such model, or no such row for this person               |
| 409      | `UNIQUE_CONSTRAINT_VIOLATION`   | The value is taken. `fieldErrors` names the field           |
| 409      | `STALE_WRITE`                   | Somebody changed the row first                              |
| 413      | `PAYLOAD_TOO_LARGE`             | The body is over 1 MiB                                      |
| 422      | `VALIDATION_ERROR` or your own  | `fieldErrors` holds the messages                            |

## React hooks

`createModelHooks` gives a component everything the API offers for one model. The app already wraps its pages in the
provider the hooks need.

```tsx
import { createModelHooks } from '@ottabase/ottaorm/client';

interface Project {
    id: string;
    title: string;
    done: boolean;
}

const projects = createModelHooks<Project>({ entityName: 'projects' });

export function ProjectList() {
    const { data = [], isLoading } = projects.useList({ orderBy: 'createdAt', orderDirection: 'desc', limit: 50 });
    const update = projects.useUpdate();

    if (isLoading) return <p>Loading projects</p>;
    return (
        <ul>
            {data.map((project) => (
                <li key={project.id}>
                    <button onClick={() => update.mutate({ id: project.id, data: { done: !project.done } })}>
                        {project.title}
                    </button>
                </li>
            ))}
        </ul>
    );
}
```

| Hook                                                   | What it does                                                                                                                                                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useList(options)`                                     | An array. Without `limit` it is the first 15 rows, with no total                                                                                                                                                                                         |
| `useInfiniteList(options, perPage, { enabled, meta })` | Pages with `total` and `hasNextPage`. Use it for anything that grows. 10 a page                                                                                                                                                                          |
| `useDetail(id)`                                        | One record, or `null` when it does not exist                                                                                                                                                                                                             |
| `useFind(field, value)`                                | One record by another field                                                                                                                                                                                                                              |
| `useCreate()`                                          | `mutate(data)`                                                                                                                                                                                                                                           |
| `useUpdate()`                                          | `mutate({ id, data })`, with `headers` beside them when the route asks for one. The cached record changes when the server has answered. `useUpdate({ optimistic: true })` changes it at once and takes it back on an error: for a switch, not for a form |
| `useDelete()`                                          | `mutate(id)`                                                                                                                                                                                                                                             |
| `usePrefetch()`, `useInvalidate()`                     | Load ahead, or mark as stale                                                                                                                                                                                                                             |

`useList` takes `where`, `search`, `orderBy`, `orderDirection`, `limit` and `offset`. For a searchable, sortable table
with server paging, use [`@ottabase/ui-datatable`](../ui-datatable/README.md).

### Call an endpoint of your own

| You have                               | Use                                                        |
| -------------------------------------- | ---------------------------------------------------------- |
| A route declared with `defineEndpoint` | `useEndpointQuery`, `useEndpointMutation`                  |
| Any other `GET` route                  | `useApiQuery({ entity, queryKey, endpoint })`              |
| Any other write                        | `useApiMutation({ endpoint, method, invalidateEntities })` |
| A read that needs several requests     | `useEntityQuery(entity, queryFn, { subKey })`              |

```typescript
import {
    endpointQueryKey,
    useApiMutation,
    useApiQuery,
    useEndpointMutation,
    useEndpointQuery,
} from '@ottabase/ottaorm/client';
import { listSessions, renameSession } from '../../ottabase/endpoints/sessions';

const stats = useApiQuery({ entity: 'projects', queryKey: ['stats'], endpoint: '/api/projects/stats' });
const archive = useApiMutation({ endpoint: '/api/projects/archive', invalidateEntities: ['projects'] });

const sessions = useEndpointQuery(listSessions, {}, { select: (result) => result.sessions });
const rename = useEndpointMutation(renameSession, { invalidateKeys: [endpointQueryKey(listSessions)] });
rename.mutate({ params: { id }, input: { name } });
```

[`@ottabase/utils`](../utils/README.md) explains `defineEndpoint`. The input of a typed `GET` goes in the query string.
The URL is built when the query runs, so a disabled query may still lack a parameter.

### What refreshes after a write

Every key starts with the entity: `['projects', 'list', ...]`.

- `useCreate`, `useUpdate` and `useDelete` refresh the `list`, `infinite` and `find` keys of their entity, and set or
  remove the one record they changed.
- `useApiMutation({ invalidateEntities: ['projects'] })` refreshes every key under `projects`.
- A list you read with `useApiQuery` follows the model hooks only when its key starts with `'list'`:
  `queryKey: ['list', 'admin', params]`. With any other key, invalidate it yourself.

### The provider

The app mounts `OttaQueryProvider` with its API client and a `visibilityScope`: the app, the organization, the person
and a version of their permissions. When any of them changes, the cache is thrown away and the tree below is mounted
again, so one person's data is never shown to the next.

- A read is tried at most three times, and only when the API marks the failure as temporary (no connection, 408, 429,
  502, 503, 504). A write is never repeated.
- A failed read or write reaches the provider's `errorReporter` once. Set `meta: { errorPresentation: 'local' }` when
  your component shows the error itself, or `'inline'` when it does but the app should still hear about it. A mutation
  with its own `onError` counts as local, unless you set `'global'`.
- Data is fresh for 30 seconds. Change that per query with `staleTime`.

## Migrations

`POST /api/ottaorm/init` compares your tables with the database and closes the gap. It runs without a secret only where
`ENVIRONMENT` is `development`.

```bash
curl -X POST https://your-app.example.com/api/ottaorm/init \
  -H "Authorization: Bearer $MIGRATION_SECRET"
```

The answer names what changed under `changes`, by kind, and what did not work under `failures`. `success` is `true` when
the code can use the database, and `message` sums the run up in a line. One run goes at a time: it holds a lease in
`_ottabase_migration_lease`, and a second request that arrives meanwhile waits for it, then finds nothing left to do.
After ten seconds of waiting it gets a 409 with the code `MIGRATION_RUNNING`.

| Change                                      | Handled by                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| New table, composite key, unique constraint | Automatic                                                                                    |
| New column                                  | Automatic, if it is nullable or has a `.default()`                                           |
| New index, also on an old table             | Automatic                                                                                    |
| Renamed column                              | Automatic, once you [declare it](#rename-a-column)                                           |
| Removed column                              | A destructive run. Until then it is kept, and that is no failure unless new rows are refused |
| Changed type                                | A custom migration. A type change is not detected                                            |
| New rows, corrected values                  | A custom migration                                                                           |

A new `NOT NULL` column needs a database default. `$defaultFn` does not count, because it runs in your code. Without a
default the column cannot be added, and the code cannot use the table. The run then does everything else, sets `success`
to `false` and names the column in `message`. Give it a default, or add it in a custom migration.

### See it first

Send `{ "dryRun": true }` and nothing is changed. The same planning code answers with `plan`: the tables to create, the
columns to rename, the columns and indexes to add, the custom migrations to run, and what stays as it is and why. A
rename that cannot be right is under `problems`. `pending` lists the tasks and package steps that come after the tables.
It needs the same permission as a real run. Admin > Infrastructure > Migrations shows this answer when it opens.

### Rename a column

A run cannot tell a renamed column from a removed one and a new one. Rename it in the model, and in the same change say
so in the `renameMap` of the package that owns the table. The names are the ones in the database, and a change of case
counts as a rename.

```typescript
export const appPackage = definePackage({
    // ...
    renameMap: { projects: { body: 'content' } },
});
```

The next run renames the column in place, with its data, its constraints and its indexes. It does not have to be a
destructive run. The type, `NOT NULL` and the default stay what they were. The result names it in `columnsRenamed`. Keep
the entry until every database has had a run. A new database ignores it.

- **A run came before the entry**, so both columns exist. The next one copies the old values, once, into the rows whose
  new column is empty or at its default, and keeps the old column. A new value that happens to be the default is
  overwritten too. Look at the rows before the next destructive run, which deletes the old column.
- **The entry cannot be right**: the table or the new name is not in the code, or the table lacks the old name and has a
  column nobody knows. That is an error, and no run deletes anything until you correct it.
- **The values change on the way.** Write a custom migration that copies them instead. It has to check that the old
  column is there, because a new database never had it, and which rows are still empty. A new column with a default
  starts at that default, not at `NULL` (here `''`).

```typescript
{
    name: '0003_projects_body_to_content',
    up: async (db) => {
        const { results } = await db.executeRaw('PRAGMA table_info("projects")');
        if (!results.some((column: { name: string }) => column.name === 'body')) return;
        await db.executeRaw("UPDATE projects SET content = trim(body) WHERE content IS NULL OR content = ''");
    },
}
```

### Drop a column

Send `{ "allowDestructive": true }` in the body, or set `MIGRATION_ALLOW_DESTRUCTIVE=true`. This deletes **every**
column the models no longer have, with its data, so declare your renames and take a backup first. OttaORM builds a new
table, copies the columns that remain, and swaps it in, keeping keys, constraints, indexes and triggers. An index or a
trigger that names a deleted column goes with it. The result names what was deleted in `columnsDropped`.

It happens last, after the renames, the new columns and the custom migrations. If a step before it failed, nothing is
deleted, because the data may still be in the old column.

### Write a custom migration

Add it to `ottabase/migrations/index.ts`, or to a package's `migrations`. Each one runs once, after columns are renamed
and added and before any is deleted, and is remembered by name in `_ottabase_migrations`.

```typescript
import type { Migration } from '@ottabase/ottaorm';

const appMigrations: Migration[] = [
    {
        name: '0001_rename_project_status',
        up: async (db) => {
            await db.executeRaw(`UPDATE projects SET status = 'active' WHERE status = 'open'`);
        },
    },
];
```

- It still sees the columns that are about to go. If one of them is `NOT NULL` without a default, a migration that
  inserts into the table has to drop that column first.
- If it names a column that was renamed since, it has to check that the old name is still there. Otherwise it fails
  where it has not run yet, on a new database for one.

If a migration only creates indexes or constraints, and can run twice, name its tables in `affectedTables`. It then runs
again after a destructive run has rebuilt one of them. The
[migrations guide](../../apps/otta-web/ottabase/migrations/README.md) has more examples.

### Run it yourself

`autoInit({ driver, schema, customMigrations, allowDestructive, renameMap, suppressIndexes })` is what the route calls.
`planInit` takes the same object and returns a `MigrationPlan` without writing anything. If two processes could migrate
at once, wrap the call: `withMigrationLease(driver, () => autoInit(config))`.

| Part of the result        | What it holds                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `success`                 | `true` when no step failed, no column is missing and no kept column stops new rows     |
| `message`                 | The run in one line. It names every deleted, missing and kept column                   |
| `details.failures`        | The steps that went wrong. Go by this to decide whether the work after the tables runs |
| `details.columnsBlocked`  | Columns the code needs and the run could not add                                       |
| `details.columnsKept`     | Columns the code no longer has, kept because the run may not delete them               |
| `details.columnsRefusing` | Those of `columnsKept` that are `NOT NULL` without a default, so new rows are refused  |
| `details.errors`          | A sentence for each failure, and for each table with missing or kept columns           |

`schema` is an object of tables. `renameMap` is the one from [Rename a column](#rename-a-column): the route passes on
what the packages declare, and your own call passes `packages.renameMap()`.

## Show a model in CrudHub

CrudHub is the generic admin screen at `/admin/crudhub`. A model joins it with `static admin`.

```typescript
import { BaseModel, type AdminAction, type AdminModelConfig } from '@ottabase/ottaorm';

export class Project extends BaseModel {
    static admin: AdminModelConfig = {
        enabled: true,
        scope: 'org',
        permissions: { read: 'projects:read', write: 'projects:edit' },
        listFields: ['title', 'done', 'createdAt'],
        relations: ['owner:id{name,image}'],
    };

    static adminActions: Record<string, AdminAction> = {
        finish: {
            title: 'Mark as done',
            when: (row) => row.done !== true,
            confirm: 'Mark this project as done?',
            run: (row) => Project.update(String(row.id), { done: true }),
        },
    };
}
```

| Setting                     | What it does                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `scope`                     | `'system'` (default): platform administrators. `'org'`: also organization administrators, for their own rows |
| `permissions`               | Permission keys asked for on top of the scope                                                                |
| `readOnly`                  | No generic create, edit or delete. Actions and `routes.edit` still work                                      |
| `listFields`                | The columns of the list. Default: the model's `tableConfig`                                                  |
| `titleField`, `searchField` | Default: `name` or `title`, and the first searchable field                                                   |
| `routes`                    | `{ view, edit }` with `:field` tokens, to send people to a page of your own                                  |
| `relations`                 | Related rows on the details page, written as in `with()`. At most 50 each                                    |
| `description`               | One line for the directory                                                                                   |

An action has a `title`, a `run(row, context)`, and optionally `when`, `confirm`, `permission`, `destructive` and
`bulk`. `when` is checked again right before it runs. A destructive action must have a `confirm` text.

- Related rows are not filtered by row-level security. List only fields that an administrator of this model may see.
- Edits made in CrudHub respect the policy but skip the extra rules that `/api/ottaorm` has for posts, comments,
  organizations and media. Those models are `readOnly` here. Do the same for a model with rules of its own.
- Users, accounts, roles, permissions, groups, memberships, verification tokens and the audit log never appear, whatever
  you set (`CRUDHUB_DENYLIST`).

## Describe a model to other programs

`fieldsToJsonSchema(Model, mode)` returns JSON Schema for `'read'` (default), `'create'` or `'update'`. Hidden and
password fields are never in it. The write schemas also leave out what the server fills in.
[`@ottabase/mcp`](../mcp/README.md) uses it for agent tools and the OpenAPI document. `visibleFieldNames(Model)` is the
same set of names as a list.

## Core models

| Model                                | What it stores                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `User`, `Account`                    | People, and the outside accounts they sign in with                                                           |
| `Authenticator`, `VerificationToken` | Passkeys and authenticator apps, and one-time links. Only [`@ottabase/auth`](../auth/README.md) touches them |
| `Organization`, `OrganizationMember` | Tenants and who belongs to them                                                                              |
| `Role`, `Permission`, `UserRole`     | What people may do. See [`@ottabase/rbac`](../rbac/README.md)                                                |
| `UserGroup`, `UserGroupMember`       | Named groups of people inside an organization                                                                |
| `Media`                              | One row per stored file. See [`@ottabase/ottaupload`](../ottaupload/README.md)                               |
| `Tag`                                | Tags with a slug                                                                                             |
| `AuditLog`                           | Who did what. See [`@ottabase/audit`](../audit/README.md)                                                    |
| `ScheduledTask`                      | Cron tasks. See [`@ottabase/cron`](../cron/README.md)                                                        |

Sessions are not a table: they are a signed cookie and an entry in KV. Blog posts are in
[`@ottabase/ottablog`](../ottablog/README.md).

`User.imageUrl(row)` returns the picture to show for a person: their uploaded avatar, else the one from their sign-in
provider, else `null`.

### Organizations and members

```typescript
import { Organization, OrganizationMember } from '@ottabase/ottaorm';

const org = await Organization.create({ name: 'Acme', slug: 'acme', ownerId: userId });
const organizationId = org.get('id') as string;

await OrganizationMember.addMember({ organizationId, userId, role: 'owner' });
await OrganizationMember.addMember({
    organizationId,
    invitedEmail: 'teammate@example.com',
    role: 'member',
    status: 'invited',
    invitedBy: userId,
});
```

- An organization has a `plan` (`free`, `pro`, `enterprise`) and a `status` (`active`, `suspended`, `cancelled`).
- A member has a `role` (`owner`, `admin`, `member`) and a `status` (`active`, `invited`, `suspended`). The database
  refuses anything else, and an invited row must have an email address and no user.
- `activatePendingInvites(userId, email)` turns an invitation into a membership. The app calls it at sign-in.
- `organizationIdsForUser(userId)` lists the active memberships. Being an organization's `ownerId` is not enough.

Change or remove a member with `updateRosterMembership` and `removeRosterMembership`. You pass the role and status you
showed the administrator, so a change made in the meantime is not overwritten.

```typescript
const result = await OrganizationMember.updateRosterMembership(
    memberId,
    organizationId,
    { role: 'member' },
    { role: 'admin', status: 'active' }, // what the administrator saw
);
if (result.status !== 'updated') {
    // 'not_found', 'stale' or 'last_active_owner'
}
```

A lower role, or a removal, also takes away the roles granted in that organization, in the same transaction. The last
active owner cannot be removed or lowered.

### Role grants

Every role method of `User` needs an organization, so a grant in one tenant never counts in another. Platform grants use
the organization `'system'`.

```typescript
await user.assignRole(roleId, assignedBy, organizationId);
await user.hasPermission('projects:edit', { organizationId });
await user.removeRole(roleId, organizationId);
```

A grant has a three-part key, so `UserRole.update()`, `delete()` and `forceDelete()` throw. Use
`UserRole.removeRole(userId, roleId, organizationId)` or `UserRole.revokeAllForOrganization(userId, organizationId)`.

### Groups of people

`UserGroup` saves you from building "members with roles and invitations" for each feature. Give your table a
`user_group_id` column and let the group hold the people.

```typescript
import { UserGroup, UserGroupMember } from '@ottabase/ottaorm';

const group = await UserGroup.create({ name: 'Trip to Japan', organizationId, createdBy: userId });
const groupId = group.get('id') as string;

await UserGroupMember.addMember({ groupId, organizationId, userId, role: 'manager', status: 'active' });
await UserGroupMember.hasRole(groupId, userId, 'manager');
await UserGroupMember.getGroupMembers(groupId);
await UserGroup.forOrganization(organizationId);
```

- Roles are words of your choice. Statuses, invitations by email and `activatePendingInvites` work as they do for
  organizations.
- Through the API, a person sees the groups they belong to or created, from `memberGroupIds` in the security context.
- The policy keeps writes inside the organization. Who may add or remove people is for your code to decide.

## Use it outside the app

A script, a cron Worker or a test connects the database itself. Models look it up by name, so you do it once.

```typescript
import { createD1Driver } from '@ottabase/db/drizzle-d1';
import { registerConnection, User } from '@ottabase/ottaorm';

export default {
    async fetch(_request: Request, env: { OBCF_D1: D1Database }) {
        registerConnection('default', createD1Driver(env.OBCF_D1));
        return Response.json({ users: await User.count() });
    },
};
```

For a second database, register another name and set `static connection` on its models. Call `registerModels([...])` for
the models `getModel()` and the CRUD functions should know, and `initRLS()` for the built-in policies.

## Limits

- D1 allows 100 bound values in a statement. A long `$in` list is split over several queries for you, up to 16. A filter
  that cannot be split, such as a long `$nin`, throws `QueryBindingLimitError`.
- A text match is limited to 48 bytes and ignores case only for unaccented Latin letters.
- `orderBy` takes one column.
- `page` and `offset` get slower the deeper you go. For a full scan, use `pages()`.
- The binding is configured in `wrangler.jsonc`. See
  [Cloudflare configuration](../../docs/CLOUDFLARE_CONFIGURATION_GUIDE.md) and
  [Deploying](../../docs/CLOUDFLARE_DEPLOY.md).
