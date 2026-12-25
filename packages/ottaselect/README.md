# @ottabase/ottaselect

This package is a select you can search, for one choice or several, and a field for tags. Use it when the list is long,
comes from the server, or may grow while people type. For a short fixed list, `Select` from
[`@ottabase/ui`](../ui/README.md) is lighter.

```tsx
import { OttaSelect, type OttaSelectItem } from '@ottabase/ottaselect';
import { useState } from 'react';

const products = [
    { id: 1, name: 'Apple', price: 2.99 },
    { id: 2, name: 'Banana', price: 1.99 },
];

export function ProductPicker() {
    const [product, setProduct] = useState<OttaSelectItem | null>(null);
    return (
        <OttaSelect
            aria-label="Product"
            items={products}
            value={product}
            onChange={(picked) => setProduct(picked as OttaSelectItem | null)}
        />
    );
}
```

Items are any objects with an `id` and a `name`, `label` or `title`. You always get back your whole object, with `id`
and `name` as strings. The demo at `/demo/ottaselect` shows every kind.

To install it, add `"@ottabase/ottaselect": "workspace:*"` to your app. Tailwind must scan `packages/ottaselect/src`,
which the web app already does for all packages.

## Let people pick several

```tsx
<OttaSelect
    mode="multiple"
    items={products}
    value={picked}
    onChange={(next) => setPicked(next as OttaSelectItem[] | null)}
/>
```

The picked items show as chips, with "+2 more" when they do not fit. Set `showChips={false}` for "3 items selected"
instead. When nothing is left, `onChange` may give you `null` or an empty list, so treat both as empty.

## Load the options from the server

```tsx
import { useApiClient } from '@ottabase/ottaorm/client';
import { useCallback } from 'react';

export function AuthorPicker({ author, onPick }: Props) {
    const api = useApiClient();
    const search = useCallback(
        async (text: string) => {
            const query = new URLSearchParams({ perPage: '20', ...(text && { search: text }) });
            const answer = await api<{ data: OttaSelectItem[] }>(`/api/ottaorm/authors?${query}`);
            return answer.data;
        },
        [api],
    );

    return (
        <OttaSelect
            aria-label="Author"
            fetchCollection={search}
            value={author}
            onChange={(picked) => onPick(picked as OttaSelectItem | null)}
        />
    );
}
```

- Keep `fetchCollection` the same between renders, with `useCallback` or outside the component. A new function loads the
  list again while the menu is open.
- It is called when the menu opens and 300 ms after the last key. Change that with `searchDebounceMs`. A slow older
  answer never replaces a newer one.
- What is picked stays in the menu, also when the answer does not contain it. It comes first unless you set
  `showSelectedFirst={false}`.
- When your function throws an `Error`, people see its message. `errorMessage` is for anything else that is thrown.

## Let people add an option

With `onCreate`, text that matches no option exactly gets a "Create" row. Return the new item to pick it, or `null` to
refuse. A promise works too.

```tsx
<OttaSelect
    items={topics}
    value={topic}
    onChange={(next) => setTopic(next as OttaSelectItem | null)}
    onCreate={async (name) => saveTopic(name)}
/>
```

`createLabel(text)` changes the words. It needs the search field, so it does nothing with `searchable={false}`.

## Change how things look

| Prop                                          | What it draws                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `renderItem({ item, isSelected, isFocused })` | The content of a row. The check and the highlight stay                         |
| `renderValue(item)`                           | The picked item in the field                                                   |
| `renderChip(item)`                            | The text of a chip                                                             |
| `groupBy(item)`                               | The heading an item stands under. Groups come in the order of their first item |
| `header`, `footer`                            | Something of yours above or below the list                                     |

These are functions, not components, so do not call hooks in them. For CSS, the parts carry `data-slot`: `otta-select`,
`select-trigger`, `chip`, `otta-select-menu`, `otta-select-option` and `otta-select-create`.

## Collect tags

`OttaTagsInput` is a field of tags, picked from suggestions or typed.

```tsx
import { OttaTagsInput, type OttaSelectItem } from '@ottabase/ottaselect';
import { useState } from 'react';

export function Topics({ known }: { known: OttaSelectItem[] }) {
    const [tags, setTags] = useState<OttaSelectItem[]>([]);
    return (
        <>
            <label htmlFor="topics">Topics</label>
            <OttaTagsInput id="topics" items={known} value={tags} onChange={setTags} maxTags={6} />
        </>
    );
}
```

- Enter takes the highlighted suggestion, which starts on the best match. A comma keeps the text exactly as typed, and a
  pasted list becomes one tag for each part.
- Backspace in an empty field marks the last tag, and a second press removes it.
- A new tag is `{ id: text, name: text }`, unless `onCreate` returns something else. `creatable={false}` allows only the
  suggestions.
- With `name`, the ids are submitted with an ordinary form.

## Reference

`OttaSelect`:

| Prop                               | Default    | What it does                                            |
| ---------------------------------- | ---------- | ------------------------------------------------------- |
| `mode`                             | `single`   | `single` or `multiple`                                  |
| `value`, `onChange`                |            | What is picked. Without `onChange` it cannot be changed |
| `size`                             | `md`       | `xs`, `sm`, `md` or `lg`: 28, 32, 36 or 44 pixels high  |
| `searchable`, `clearable`          | `true`     | The search field, and the button to empty it            |
| `placeholder`, `searchPlaceholder` | In English | The words in the empty fields                           |
| `maxDisplayItems`                  | 100        | How many rows are drawn. The menu says how many remain  |
| `className`, `dropdownClassName`   |            | Classes for the field and the menu                      |

`emptyMessage`, `loadingMessage` and `errorMessage` change what the menu says. `disabled`, `id` and the `aria-`
attributes for a label, a description and an error go to the field.

`OttaTagsInput`:

| Prop                                  | Default | What it does                                         |
| ------------------------------------- | ------- | ---------------------------------------------------- |
| `value` or `defaultValue`, `onChange` |         | The tags, held by you or by the field                |
| `items` or `fetchCollection`          |         | Suggestions                                          |
| `creatable`                           | `true`  | Whether typed text can become a tag                  |
| `maxTags`                             |         | The most it takes. The field shows how many are used |
| `maxSuggestions`                      | 50      | The most it suggests                                 |
| `delimiters`                          | `[',']` | Keys that end a tag, besides Enter                   |
| `renderTag(item)`, `renderItem(item)` |         | Your own content                                     |

## Keyboard

Space, Enter or an arrow opens the menu. Arrows move, typing searches, and Enter picks. Escape closes only the menu, so
a dialog around it stays open. After one choice the menu closes. With several it stays open.
