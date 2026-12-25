# @ottabase/ui-datatable

This package is the table people sort, search, page through and pick rows from. Use it for any list longer than a
handful of rows; for a few fixed rows, `Table` from [`@ottabase/ui`](../ui/README.md) is enough. It is built on TanStack
Table, and looks like the rest of the kit.

If the rows are the records of one model, you may not need it directly: `ModelCrud` from
[`@ottabase/forms`](../forms/README.md) gives you this table with its form and its requests.

```tsx
import { useDataTable } from '@ottabase/ui-datatable';
import { createColumns, DataTable } from '@ottabase/ui-datatable/react';

type Invoice = {
    id: string;
    customer: string;
    amount: number;
    issuedAt: string;
};

const columns = createColumns<Invoice>([
    { key: 'customer', header: 'Customer', sortable: true },
    { key: 'amount', header: 'Amount', format: 'currency', sortable: true },
    { key: 'issuedAt', header: 'Issued', format: 'date', sortable: true },
]);

export function Invoices({ invoices }: { invoices: Invoice[] }) {
    const { table } = useDataTable({ data: invoices, columns });
    return <DataTable table={table} showPagination emptyMessage="No invoices yet" />;
}
```

Define the columns outside the component, or with `useMemo`. Write the row as a `type`: TypeScript refuses an
`interface` here. The demo at `/demo/ui-datatable` shows the rest.

| Import                         | What it holds                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `@ottabase/ui-datatable`       | `useDataTable`, `useServerTable`, `truncateText`, `flexRender` and the types. Renders nothing |
| `@ottabase/ui-datatable/react` | `DataTable`, its parts, and the column helpers                                                |

To install it, add `"@ottabase/ui-datatable": "workspace:*"` to your app, with `@tanstack/react-query`. For `/react`,
add `@ottabase/ui`, `lucide-react` and `clsx`.

## Describe the columns

| Option                          | What it does                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `key`, `header`                 | The field, and the words above it                                                   |
| `sortable`                      | Lets people sort by it. Off by default                                              |
| `format`                        | How the value is written. See below                                                 |
| `cell({ row, value })`          | Your own content for the cell                                                       |
| `width`, `minWidth`, `maxWidth` | Pixels. `width` also takes a CSS width such as `'20%'`                              |
| `align`                         | `left`, `center` or `right`. Amounts and percentages are on the right by themselves |
| `visible: false`                | Hidden at first. People can show it from the View menu                              |
| `truncate`, `maxLength`         | Shortens a long text, to 80 characters unless you say otherwise                     |
| `className`, `headerClassName`  | Classes for the cells and the header                                                |

| `format`           | What people see                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `date`, `datetime` | The person's own language and time zone, with the raw value in a tooltip                               |
| `boolean`          | Yes or No                                                                                              |
| `currency`         | An amount in `currency`, `USD` by default, written the American way                                    |
| `percentage`       | The number as it is, with one decimal: 12.5 becomes "12.5%"                                            |
| `link`, `image`    | A link that opens in a new tab, or a small picture. Unsafe addresses such as `javascript:` do not work |
| `badge`            | A small tag                                                                                            |

An ordinary TanStack column definition works too, beside these or instead of them.

## Act on rows

Add a column of actions at the end, and a column of checkboxes at the start:

```tsx
import { useDataTable } from '@ottabase/ui-datatable';
import { actionsColumn, DataTable, selectColumn } from '@ottabase/ui-datatable/react';
import { Pencil, Trash2 } from 'lucide-react';
import { useMemo } from 'react';

export function InvoiceTable({ invoices, onOpen, onDelete }: Props) {
    const { table, clearSelection } = useDataTable({
        data: invoices,
        columns: useMemo(
            () => [
                selectColumn<Invoice>(),
                ...columns,
                actionsColumn<Invoice>([
                    { label: 'Edit', icon: Pencil, onClick: onOpen },
                    { label: 'Delete', icon: Trash2, variant: 'destructive', onClick: (row) => onDelete([row]) },
                ]),
            ],
            [onOpen, onDelete],
        ),
        enableRowSelection: true,
    });

    return (
        <DataTable
            table={table}
            onRowClick={onOpen}
            showPagination
            bulkActions={[
                { label: 'Delete', variant: 'destructive', onClick: (rows) => onDelete(rows, clearSelection) },
            ]}
        />
    );
}
```

- One or two actions sit in the row, as icons when they have one. Three or more go behind a menu.
- An action can be `hidden(row)` or `disabled(row)`, and `separator: true` puts a line above it in the menu.
- Shift and click picks a range. While rows are picked, a bar with `bulkActions` takes the place of the search field.
  Escape lets go of them.
- `getSelectedRows()` returns the picked rows on this page. With paging on the server, rows picked on another page are
  not in it.
- Ask before you delete, with `ConfirmDialog` from the kit.

## Ask the server for each page

For more rows than you want to send at once, keep the page, the sorting and the search yourself, and let the server do
the work:

```tsx
import { useApiClient } from '@ottabase/ottaorm/client';
import { useDataTable, type DataTableSortingState } from '@ottabase/ui-datatable';
import { DataTable } from '@ottabase/ui-datatable/react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

interface Page {
    data: Invoice[];
    pagination: { total: number };
}

export function ServerInvoices() {
    const api = useApiClient();
    const [page, setPage] = useState({ page: 1, perPage: 20 });
    const [sorting, setSorting] = useState<DataTableSortingState | null>(null);
    const [search, setSearch] = useState('');

    const list = useQuery({
        queryKey: ['invoices', page, sorting, search],
        placeholderData: keepPreviousData,
        queryFn: () => {
            const query = new URLSearchParams({ page: String(page.page), perPage: String(page.perPage) });
            if (sorting) query.set('orderBy', sorting.column);
            if (sorting) query.set('orderDirection', sorting.direction);
            if (search) query.set('search', search);
            return api<Page>(`/api/ottaorm/invoices?${query}`);
        },
    });

    const total = list.data?.pagination.total ?? 0;
    const pagination = { ...page, total };
    const { table } = useDataTable({
        data: list.data?.data ?? [],
        columns,
        manualPagination: true,
        manualSorting: true,
        manualFiltering: true,
        pagination,
        rowCount: total,
        onPaginationChange: ({ page, perPage }) => setPage({ page, perPage }),
        sorting,
        onSortingChange: setSorting,
    });

    return (
        <DataTable
            table={table}
            pagination={pagination}
            showPagination
            isLoading={list.isLoading}
            isFetching={list.isFetching}
            searchValue={search}
            onSearchChange={(value) => {
                setSearch(value);
                setPage((now) => ({ ...now, page: 1 }));
            }}
        />
    );
}
```

- `page` starts at 1.
- `isLoading` shows placeholders for the first load. `isFetching` keeps the old rows in place, a little quieter, while
  the next ones load.
- The search field calls you on every key. Wait with `useDebouncedValue` from `@ottabase/ui` before you ask the server.

`useServerTable` does all of this for a model of `/api/ottaorm`, the search and the order included. Give it the app's
client as `fetcher`, and `apiPath` for a route of your own that answers the same way:

```tsx
const { table, isLoading, isFetching, pagination, searchQuery, setSearchQuery } = useServerTable<Invoice>({
    entityName: 'invoices',
    columns,
    fetcher: useApiClient(),
    perPage: 20,
    defaultSort: 'createdAt',
});
```

## Reference

`useDataTable` options:

| Option                                                 | What it does                               |
| ------------------------------------------------------ | ------------------------------------------ |
| `data`, `columns`                                      | Required                                   |
| `getRowId(row)`                                        | What identifies a row. `row.id` by default |
| `initialSorting`, `initialPageSize`                    | How it starts. 10 rows a page              |
| `enablePagination`                                     | Pages in the browser. On by default        |
| `enableRowSelection`, `enableMultiRowSelection`        | Lets people pick rows, and more than one   |
| `manualPagination`, `manualSorting`, `manualFiltering` | The server does it, and you hold the state |

It returns `table`, the current `sorting`, `columnVisibility` and `rowSelection`, and `getSelectedRows`,
`clearSelection`, `hasSelection` and `selectedCount`.

`DataTable` props, besides `table`:

| Prop                                                               | What it does                                                                  |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `onRowClick(row)`                                                  | Makes the row open something, with the mouse or Enter                         |
| `onCellClick(row, columnId, value)`                                | For one cell. A click it handles does not reach `onRowClick`                  |
| `showPagination`, `pageSizeOptions`                                | The footer, and its choices: 10, 20, 30, 50 and 100                           |
| `showSearch`, `searchValue`, `onSearchChange`, `searchPlaceholder` | The search field, on by default                                               |
| `showColumnVisibility`                                             | The View menu: columns and row height                                         |
| `toolbarLeft`, `toolbarRight`                                      | Your own controls beside the search                                           |
| `emptyMessage`, `emptyDescription`, `emptyAction`, `emptyIcon`     | What an empty table says                                                      |
| `flashRowIds`                                                      | Tints rows for a moment, such as the one you saved                            |
| `compact`, `onCompactChange`                                       | Lower rows, and what the person chose, so you can remember it                 |
| `maxHeight`, `stickyHeader`                                        | A body that scrolls under a header that stays                                 |
| `pinFirstColumn`                                                   | Keeps the first column in view when the table scrolls sideways. On by default |
| `striped`, `bordered`                                              | A tint on every other row, and lines between cells                            |

## Keyboard

The rows are one stop for Tab when they open something or can be picked. Arrow keys, Home and End move between them,
Enter opens, and Space picks. Sorted headers carry `aria-sort`, and the table says when it is loading.

## Limits

- Editing inside a cell and filters per column are not built in. Use `cell` for the first. `filterable` on a column does
  nothing by itself.
- Without paging on the server, every row is in the browser. That suits hundreds of rows, not tens of thousands.
- The footer is hidden while the list is shorter than the smallest page size.
