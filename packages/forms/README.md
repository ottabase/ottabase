# @ottabase/forms

This package builds the list, the form and the detail view of a record from the fields of its OttaORM model. Use it for
admin screens and for any place where people edit a record the ordinary way, instead of writing the table, the form and
the requests yourself.

```tsx
import { defineModelConfig } from '@ottabase/forms';
import { ModelCrud } from '@ottabase/forms/react';

const notes = defineModelConfig({
    entity: 'notes',
    fields: {
        id: { type: 'id', primaryKey: true },
        title: { type: 'string', editable: true, validation: { rules: 'required' } },
        body: { type: 'string', editable: true, formConfig: { fieldType: 'textarea' } },
        pinned: { type: 'boolean', editable: true },
    },
});

export function NotesPage() {
    return <ModelCrud config={notes} apiBasePath="/api/ottaorm" />;
}
```

That gives you a table with search, sorting and pages, and a sheet beside it for one record, its form or a new one. The
server decides which fields the search looks in: the ones the model marks `searchable`. You can try it at
`/demo/ottaforms` in the web app.

| Import                  | What it holds                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `@ottabase/forms`       | `defineModelConfig`, `createModelConfig` and the types. No React, so a Worker can import it |
| `@ottabase/forms/react` | The components                                                                              |

## Set it up

The web app has all of this. In an app of your own:

1. Add `"@ottabase/forms": "workspace:*"` to its `package.json`, with `@ottabase/ottaorm`, `@tanstack/react-query` and
   `zod`. If you use `/react`, add `@ottabase/ui`, `@ottabase/ui-datatable`, `@ottabase/ottaselect`, `lucide-react` and
   `clsx` too.
2. Put the components under an [`OttaQueryProvider`](../ottaorm/README.md). Every request they make goes through its API
   client, so sign-in, organization and error reporting work as in the rest of the app.
3. The API must let the model through. Which models `/api/ottaorm` serves is explained in
   [`@ottabase/ottaorm`](../ottaorm/README.md).

## Describe the record

`defineModelConfig` takes the fields as you write them. `createModelConfig(Model, options)` reads them from a model
class, with its name and its `static defaults`. The options win over the model.

```typescript
import { createModelConfig } from '@ottabase/forms';
import { Tag } from '@ottabase/ottaorm/models';

const topics = createModelConfig(Tag, { displayName: 'Topic', displayNamePlural: 'Topics' });
```

A model class is server code. In a page, write the fields with `defineModelConfig`.

| Option                                | What it sets                                                    |
| ------------------------------------- | --------------------------------------------------------------- |
| `entity`, `fields`                    | The name in the API, and the fields. Required                   |
| `displayName`, `displayNamePlural`    | What people read. By default made from `entity`                 |
| `apiPath`                             | The full path of the API, instead of `apiBasePath` and `entity` |
| `defaults`                            | Values of a new record. A function is called each time          |
| `defaultSort`, `defaultSortDirection` | How the list starts                                             |
| `groups`                              | The parts of a long form                                        |

## Choose the input

A field gets its input from its type. `boolean` is a switch, `number`, `integer` and `float` are number inputs, `date`
and `datetime` are date pickers, `json` is a JSON editor, and `array` is a list. Everything else is a line of text. Set
`formConfig.fieldType` to choose another:

| `fieldType`                    | What people get                                                   |
| ------------------------------ | ----------------------------------------------------------------- |
| `input`, `email`, `url`, `tel` | One line of text                                                  |
| `textarea`                     | Several lines. `rows` sets the height, 4 by default               |
| `number`                       | A number, with `min`, `max` and `step`                            |
| `password`                     | A password that can be shown. `showPasswordHints` lists the rules |
| `boolean`                      | A switch                                                          |
| `date`, `datetime`, `time`     | The browser's own picker                                          |
| `select`, `multiselect`        | One or several from `options`, or from another model              |
| `file`, `image`                | A file, with `accept` and `maxSize` in bytes                      |
| `json`, `editor`               | A JSON editor                                                     |
| `readonly`, `hidden`           | The value to read, or nothing to see                              |

`placeholder`, `helpText` and `order` work on every field, and `visible: false` leaves it out. So does `editable: false`
on the field itself.

To pick a record of another model, name it:

```typescript
const authorField = {
    type: 'string',
    editable: true,
    formConfig: {
        fieldType: 'select',
        relationship: { entity: 'authors', labelField: 'name' },
    },
} as const;
```

The list is searched on the server. `valueField` is `id` unless you say otherwise, `endpoint` replaces the path, and
`where` narrows the choice.

Set `uploadEndpoint: '/api/files'` on a file field to store the file as soon as it is chosen. The field's value is then
its address. `uploadPurpose` says what the file is for, and so
[who may read it](../ottaupload/README.md#choose-a-purpose).

> [!WARNING]
>
> Everyone can read a picture from an `image` field, because its purpose is `media`. A `file` field uses `attachment`,
> which the members of the organization can read. Set `uploadPurpose` when that is not what you want.

A route of your own gets the form fields `file`, `name` and `purpose`, and answers with a `url`, `key` or `path`.
Without `uploadEndpoint` the value is the `File` itself. Send it on in your own `onSubmit`: `action` and `ModelCrud`
send JSON, which cannot carry a file.

## Check what people enter

Write the rules on the field, separated by `|`, and your own words for each if you like:

```typescript
const email = {
    type: 'string',
    editable: true,
    validation: { rules: 'required|email', messages: { required: 'We need an address to write to' } },
} as const;
```

| Rule              | On text                       | On a number      |
| ----------------- | ----------------------------- | ---------------- |
| `required`        | Not empty                     | Must be there    |
| `email`, `url`    | Must look like one            | Not used         |
| `min:2`, `max:80` | How many characters           | The value itself |
| `alpha_dash`      | Letters, numbers, `-` and `_` | Not used         |
| `in:a,b`          | One of the listed values      | Not used         |

A field is checked when someone leaves it, and all of them on submit. `create()` and `update()` of the model run the
same rules on the server, which is the check that counts. The answer's `fieldErrors` appear beside the fields.

## Lay out a long form

Fields stand in the order of `formConfig.order`. Short answers share a line, and long ones take the width. A form with
ten fields or more is divided into Content, Settings and Structured data. Name the parts yourself with `groups`; what
you leave out comes last, under More.

```typescript
const books = defineModelConfig({
    entity: 'books',
    fields: bookFields,
    groups: [
        { title: 'The book', fields: ['title', 'author', 'summary'] },
        { title: 'The copy', description: 'What stands on the shelf.', fields: ['pages', 'lendable'] },
    ],
});
```

## Use the form alone

```tsx
import { ModelForm } from '@ottabase/forms/react';

export function NewNote({ onDone }: { onDone: () => void }) {
    return <ModelForm config={notes} mode="create" action="/api/ottaorm/notes" onSuccess={onDone} />;
}
```

With `action` the form sends the request itself: `POST` for a new record, `PATCH` for an existing one, or what `method`
says. Without it you get the checked values in `onSubmit`.

An edit form shows a save bar with the first change. It names what changed, and Ctrl+S or Cmd+S saves.

| Prop                                 | What it does                                                            |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `initialData`                        | The record to edit                                                      |
| `onDirtyChange(dirty)`               | Tells you when there is something to lose, so you can guard the way out |
| `serverErrors`, `onServerErrorClear` | Errors by field, when you send the request yourself                     |
| `cleanKey`                           | Change it after a save to count the current values as saved             |
| `disableUntilDirty`                  | Keeps Create disabled until something is filled in                      |
| `submitLabel`, `hideHeader`          | The words on the button, and no title when the page has one             |

`ModelTable`, `ModelDetail` and `FormField` can also be used alone. `ModelTable` shows every field that is not
`tableConfig.visible: false`. The primary key starts hidden, and people can show it from the View menu.

## Show any model in the admin

CrudHub is the screen at `/admin/crudhub`. It shows every model that has `static admin`, without a line of page code.
[`@ottabase/ottaorm`](../ottaorm/README.md#show-a-model-in-crudhub) explains how a model joins. The parts are exported,
so you can place them elsewhere:

| Part               | What it shows                                                   |
| ------------------ | --------------------------------------------------------------- |
| `useCrudHubModels` | The models this person may see, as descriptors                  |
| `CrudHubDirectory` | The last change in every model, and a search over all of them   |
| `CrudHubList`      | One model: search, sorting, pages, row actions and bulk actions |
| `CrudHubDetail`    | One record, and the records related to it                       |
| `CrudHubForm`      | Its form. Without an `id` it makes a new one                    |

- You own the address. The list takes `state` and `onStateChange`, and every part takes `onNavigate`.
- Page size, sorting, columns and row height are remembered in the browser for each model. The address wins over them.
- `onDirtyChange` on the form is how you stop someone from leaving with changes. Without it only Cancel asks.
- The directory reads `/_recent` and `/_search?q=` under the hub's API path. A model is searched when one of its fields
  is `searchable`. `initialQuery` and `onQueryChange` let you keep the words in your address.
- `onName` tells you what the record is called, for a breadcrumb.
- `canWrite={false}` hides New, Edit, Delete and the model's own actions. A read-only model hides the first three and
  keeps its actions, and Edit too when the model has an edit page of its own.

To draw one field your own way, register a renderer in the browser:

```tsx
import { registerCrudHubRenderer } from '@ottabase/forms/react';
import { Status } from '@ottabase/ui';

registerCrudHubRenderer('posts.status', (value) => <Status domain="post" value={String(value)} />);
```

## Limits

- An error of a request shows in place, with a way to try again. It also reaches the provider's `errorReporter` once,
  with `errorPresentation` set to `inline` (`local` in CrudHub). Log it there, but do not show it a second time.
- `ModelForm` renders again on every key. For a very large form, use `Form` from [`@ottabase/ui`](../ui/README.md),
  which is built on `react-hook-form`.
- Everything is rendered in the browser.
- `ModelCrud` shows 10 rows a page. Change it with `perPage`.
