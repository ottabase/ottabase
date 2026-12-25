/**
 * /admin/infrastructure/database: the raw tables. With no table in the address it is an index of all of them; with one,
 * a tool: the tables on the left, the rows as the page, a row in a drawer, the columns one press away.
 */
import { ApiErrorDisplay } from '@/components/ErrorBoundary';
import { usePageName } from '@/hooks/usePageName';
import { api, isApiError } from '@/lib/api';
import { useApiQuery } from '@ottabase/ottaorm/client';
import {
    Button,
    cn,
    ConfirmDialog,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    GlideMarker,
    PageHeader,
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue,
    Skeleton,
    SkeletonRows,
    ToggleGroup,
    ToggleGroupItem,
    useClipboard,
    useGlide,
} from '@ottabase/ui';
import { useDataTable } from '@ottabase/ui-datatable';
import { DataTable, DataTablePagination, DataTableViewOptions } from '@ottabase/ui-datatable/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Copy, Ellipsis, SearchX, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmByName } from '../ConfirmByName';
import { RowSheet } from './database/RowSheet';
import { TableFinder } from './database/TableFinder';
import { TableIndex } from './database/TableIndex';
import {
    bestTable,
    groupTables,
    isNumberColumn,
    keyColumn,
    modelOf,
    type Column,
    type ModelMeta,
    type TableGroup,
} from './database/tables';
import { useSheetBleed } from '@/hooks/useSheetBleed';

type Row = Record<string, unknown>;

interface TableDataResponse {
    tableName: string;
    columns: Column[];
    rows: Row[];
    pagination: { page: number; perPage: number; total: number; totalPages: number };
}

const HERE = '/admin/infrastructure/database';
const tableKey = (table: string) => ['admin', 'db', 'table', table];

export function AdminDbPage() {
    const navigate = useNavigate();
    // Not `from`: this route hangs under a pathless admin layout, so its id is not its path
    const search = useSearch({ strict: false }) as { table?: string; page?: number; perPage?: number };
    const selected = search.table ?? '';
    usePageName(selected);
    const page = search.page ?? 1;
    const perPage = search.perPage ?? 25;
    const go = (next: { table?: string; page?: number; perPage?: number }) =>
        void navigate({ to: HERE, search: { table: selected, page: 1, perPage, ...next } } as never);
    const open = (table: string) => go({ table, perPage: 25 });

    const [query, setQuery] = useState('');

    const tables = useQuery({
        queryKey: ['admin', 'db', 'tables'],
        queryFn: async () => api<{ tables: string[] }>('/api/admin/db/tables'),
        meta: { errorPresentation: 'inline' },
    });
    const metadata = useApiQuery<{ models: ModelMeta[]; total: number }>({
        entity: 'models',
        queryKey: ['metadata'],
        endpoint: '/api/ottaorm/models-metadata',
    });
    const groups = useMemo(
        () => groupTables(tables.data?.tables ?? [], metadata.data?.models),
        [tables.data, metadata.data],
    );

    if (tables.isError) {
        return (
            <div className="flex flex-col gap-8">
                <PageHeader title="Database" />
                <ApiErrorDisplay what="The tables" error={tables.error} onRetry={() => void tables.refetch()} />
            </div>
        );
    }
    // Which group a table is in is known only with the models: two lists arriving one after the other would shuffle it
    if (tables.isPending || metadata.isPending) return selected ? <ToolSkeleton /> : <IndexSkeleton />;

    if (!selected) return <TableIndex groups={groups} query={query} onQueryChange={setQuery} onOpen={open} />;
    return (
        <TableTool
            // A table brings its own columns, row and tab with it
            key={selected}
            table={selected}
            exists={tables.data.tables.includes(selected)}
            model={modelOf(selected, metadata.data?.models)}
            groups={groups}
            page={page}
            perPage={perPage}
            query={query}
            onQueryChange={setQuery}
            onOpen={open}
            onPage={(next) => go(next)}
            onLeave={() => void navigate({ to: HERE, search: { table: '', page: 1, perPage: 25 } } as never)}
        />
    );
}

function TableTool({
    table,
    exists,
    model,
    groups,
    page,
    perPage,
    query,
    onQueryChange,
    onOpen,
    onPage,
    onLeave,
}: {
    table: string;
    exists: boolean;
    model: ModelMeta | null;
    groups: TableGroup[];
    page: number;
    perPage: number;
    query: string;
    onQueryChange: (query: string) => void;
    onOpen: (table: string) => void;
    onPage: (next: { page: number; perPage: number }) => void;
    onLeave: () => void;
}) {
    const queryClient = useQueryClient();
    const toolRef = useRef<HTMLDivElement>(null);
    useSheetBleed(toolRef);
    const { copy } = useClipboard();

    const [view, setView] = useState<'rows' | 'columns'>('rows');
    const [compact, setCompact] = useState(true);
    const [rowIndex, setRowIndex] = useState<number | null>(null);
    const [deleting, setDeleting] = useState<Row | null>(null);
    const [dropping, setDropping] = useState(false);

    const data = useQuery({
        queryKey: [...tableKey(table), page, perPage],
        queryFn: async () => api<TableDataResponse>(`/api/admin/db/tables/${table}?page=${page}&perPage=${perPage}`),
        enabled: exists,
        placeholderData: keepPreviousData,
        meta: { errorPresentation: 'inline' },
    });
    const columns = useMemo(() => data.data?.columns ?? [], [data.data]);
    const rows = useMemo(() => data.data?.rows ?? [], [data.data]);
    const total = data.data?.pagination.total;
    const key = keyColumn(columns);

    const removeRow = useMutation({
        meta: { entity: 'admin_db', errorPresentation: 'local' },
        mutationFn: async (id: string | number) =>
            api(`/api/admin/db/tables/${table}/${id}?pk=${key}`, { method: 'DELETE' }),
        onSuccess: () => {
            toast.success('Row deleted');
            setRowIndex(null);
            void queryClient.invalidateQueries({ queryKey: tableKey(table) });
        },
        onError: (error) => toast.error(isApiError(error) ? error.message : 'The row was not deleted'),
        onSettled: () => setDeleting(null),
    });
    const dropTable = useMutation({
        meta: { entity: 'admin_db', errorPresentation: 'local' },
        mutationFn: async () => api(`/api/admin/db/tables/${table}`, { method: 'DELETE' }),
        onSuccess: () => {
            toast.success(`${table} is gone`);
            setDropping(false);
            void queryClient.invalidateQueries({ queryKey: ['admin', 'db', 'tables'] });
            onLeave();
        },
        onError: (error) => toast.error(isApiError(error) ? error.message : 'The table was not dropped'),
    });

    const askDelete = (row: Row) => {
        const id = row[key];
        if (typeof id === 'string' || typeof id === 'number') setDeleting(row);
        else toast.error('This row has no primary key to delete it by');
    };

    const gridColumns = useMemo(
        () =>
            columns.map((column) => ({
                id: column.name,
                accessorFn: (row: Row) => row[column.name],
                enableSorting: false,
                meta: { align: isNumberColumn(column) ? ('right' as const) : ('left' as const) },
                header: () => (
                    <span className="inline-flex items-baseline gap-1.5 font-mono" title={column.type}>
                        <span className={column.pk > 0 ? 'font-semibold text-foreground' : undefined}>
                            {column.name}
                        </span>
                    </span>
                ),
                cell: ({ getValue }: { getValue: () => unknown }) => <GridValue value={getValue()} />,
            })),
        [columns],
    );
    const pagination = useMemo(() => ({ page, perPage, total: total ?? 0 }), [page, perPage, total]);
    const { table: grid } = useDataTable<Row>({
        data: rows,
        columns: gridColumns as never,
        getRowId: (row) => String(row[key] ?? JSON.stringify(row)),
        manualPagination: true,
        manualSorting: true,
        pagination,
        onPaginationChange: onPage,
        rowCount: total,
    });

    return (
        <div
            ref={toolRef}
            className="flex min-w-0 md:h-[calc(100dvh-var(--page-top)-1px)] [&_[data-slot=data-table-frame]]:rounded-none [&_[data-slot=data-table-frame]]:border-0"
        >
            <TableList groups={groups} current={table} query={query} onQueryChange={onQueryChange} onOpen={onOpen} />

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 md:min-h-[4.25rem] md:px-4">
                    <div className="min-w-0 flex-1 basis-60">
                        <h1 className="hidden truncate font-mono text-base font-semibold leading-snug tracking-[-0.03em] md:block">
                            {table}
                        </h1>
                        <TablePicker groups={groups} current={table} onOpen={onOpen} />
                        <p className="truncate text-[0.8125rem] tabular-nums text-muted-foreground max-md:mt-2">
                            {!exists ? (
                                'Not in this database'
                            ) : (
                                <>
                                    {total === undefined
                                        ? data.isError
                                            ? 'Not loaded'
                                            : 'Counting'
                                        : `${total.toLocaleString()} ${total === 1 ? 'row' : 'rows'}, ${columns.length} columns`}
                                    {model ? `. ${model.modelName} in ${model.packageName}` : ''}
                                </>
                            )}
                        </p>
                    </div>
                    {exists && (
                        <>
                            <ToggleGroup
                                type="single"
                                value={view}
                                onValueChange={(next) => next && setView(next as 'rows' | 'columns')}
                                aria-label="What to show"
                            >
                                <ToggleGroupItem value="rows">Rows</ToggleGroupItem>
                                <ToggleGroupItem value="columns">Columns</ToggleGroupItem>
                            </ToggleGroup>
                            <div className="flex items-center gap-1 max-md:ml-auto">
                                {view === 'rows' && (
                                    <DataTableViewOptions table={grid} compact={compact} onCompactChange={setCompact} />
                                )}
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="icon" aria-label="More">
                                            <Ellipsis />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                void copy(table).then((ok) => ok && toast.success('Name copied'))
                                            }
                                        >
                                            <Copy />
                                            Copy its name
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            variant="destructive"
                                            onSelect={() => {
                                                setDropping(true);
                                            }}
                                        >
                                            <Trash2 />
                                            Drop the table
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </>
                    )}
                </header>

                {!exists ? (
                    <Empty variant="plain" className="flex-1">
                        <EmptyIcon>
                            <SearchX />
                        </EmptyIcon>
                        <EmptyTitle>There is no table called {table}</EmptyTitle>
                        <EmptyDescription>It was dropped or renamed, or the link has a typo.</EmptyDescription>
                        <EmptyContent>
                            <Button variant="outline" onClick={onLeave}>
                                See every table
                            </Button>
                        </EmptyContent>
                    </Empty>
                ) : data.isError && !data.data ? (
                    <div className="p-4">
                        <ApiErrorDisplay what="The rows" error={data.error} onRetry={() => void data.refetch()} />
                    </div>
                ) : view === 'columns' ? (
                    <ColumnList columns={columns} />
                ) : (
                    <>
                        <DataTable
                            table={grid}
                            className="min-h-0 flex-1"
                            isLoading={data.isPending}
                            isFetching={data.isFetching && !data.isPending}
                            compact={compact}
                            showColumnVisibility={false}
                            showSearch={false}
                            showPagination={false}
                            maxHeight="calc(100dvh - var(--page-top) - 7.7rem)"
                            onRowClick={(row) => setRowIndex(rows.indexOf(row))}
                            emptyMessage="No rows"
                            emptyDescription="The table is there and has nothing in it yet."
                        />
                        <footer className="border-t px-4 py-2.5 empty:hidden md:px-4">
                            <DataTablePagination
                                table={grid}
                                pagination={pagination}
                                onPaginationChange={onPage}
                                pageSizeOptions={[25, 50, 100]}
                                isLoading={data.isPending}
                            />
                        </footer>
                    </>
                )}
            </div>

            <RowSheet
                table={table}
                columns={columns}
                rows={rows}
                index={rowIndex}
                onIndexChange={setRowIndex}
                onDelete={askDelete}
            />

            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(isOpen) => !isOpen && setDeleting(null)}
                tone="destructive"
                title="Delete this row?"
                description={
                    <>
                        It goes from <span className="font-mono text-foreground">{table}</span> straight away, without
                        the checks its model would make:{' '}
                        <span className="break-all font-mono text-foreground">
                            {key} = {String(deleting?.[key])}
                        </span>
                    </>
                }
                confirmLabel="Delete row"
                onConfirm={(event) => {
                    event.preventDefault();
                    if (deleting) removeRow.mutate(deleting[key] as string | number);
                }}
                confirmProps={{ disabled: removeRow.isPending }}
                cancelProps={{ disabled: removeRow.isPending }}
            />

            <ConfirmByName
                open={dropping}
                onOpenChange={setDropping}
                name={table}
                mono
                title={`Drop ${table}?`}
                description={`The table goes, and ${
                    total === undefined
                        ? 'every row'
                        : total === 1
                          ? 'its one row'
                          : `all ${total.toLocaleString()} rows`
                } with it. Only a backup brings it back.`}
                confirmLabel="Drop the table"
                pending={dropTable.isPending}
                onConfirm={() => {
                    if (exists) dropTable.mutate();
                }}
            />
        </div>
    );
}

function GridValue({ value }: { value: unknown }) {
    if (value === null || value === undefined) {
        return <span className="font-mono text-xs italic text-faint-foreground">null</span>;
    }
    const text = String(value);
    return (
        <span className="font-mono text-xs tabular-nums" title={text.length > 40 ? text.slice(0, 600) : undefined}>
            {text.length > 160 ? `${text.slice(0, 160)}…` : text}
        </span>
    );
}

/** The tables beside the grid. A name you have opened keeps its row count next to it. */
function TableList({
    groups,
    current,
    query,
    onQueryChange,
    onOpen,
}: {
    groups: TableGroup[];
    current: string;
    query: string;
    onQueryChange: (query: string) => void;
    onOpen: (table: string) => void;
}) {
    const queryClient = useQueryClient();
    const listRef = useGlide<HTMLDivElement>();
    const scrollRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const host = scrollRef.current;
        const row = host?.querySelector<HTMLElement>('[aria-current="page"]');
        if (host && row) host.scrollTop = row.offsetTop - host.clientHeight / 2;
    }, [current]);

    const q = query.trim().toLowerCase();
    const shown = groups
        .map((group) => ({ ...group, tables: group.tables.filter((table) => !q || table.toLowerCase().includes(q)) }))
        .filter((group) => group.tables.length > 0);
    const match = bestTable(
        groups.flatMap((group) => group.tables),
        query,
    );
    const known = (table: string) =>
        queryClient
            .getQueriesData<TableDataResponse>({ queryKey: tableKey(table) })
            .find(([, cached]) => cached?.tableName === table)?.[1]?.pagination.total;

    return (
        <nav aria-label="Tables" className="hidden w-60 shrink-0 flex-col border-r md:flex">
            <div className="flex min-h-[4.25rem] items-center border-b px-3">
                <TableFinder
                    query={query}
                    onQueryChange={onQueryChange}
                    match={match}
                    onOpen={onOpen}
                    className="w-full"
                />
            </div>
            <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-6 pt-1">
                <div ref={listRef} className="relative isolate">
                    <GlideMarker />
                    {shown.map((group) => (
                        <section key={group.label} aria-label={group.label}>
                            <h2 className="px-2.5 pb-1 pt-4 text-xs font-semibold tracking-normal text-foreground">
                                {group.label}
                            </h2>
                            {group.tables.map((table) => {
                                const count = known(table);
                                return (
                                    <Link
                                        key={table}
                                        to={HERE}
                                        search={{ table, page: 1, perPage: 25 }}
                                        activeOptions={{ exact: true, includeSearch: true }}
                                        aria-current={table === current ? 'page' : undefined}
                                        data-glide-item=""
                                        title={table}
                                        className={cn(
                                            'flex h-8 items-center gap-2 rounded-md px-2.5 font-mono text-xs transition-colors duration-fast ease-theme hover:text-foreground',
                                            table === current
                                                ? 'font-medium text-accent-foreground'
                                                : 'text-muted-foreground',
                                        )}
                                    >
                                        <span className="min-w-0 flex-1 truncate">{table}</span>
                                        {count !== undefined && (
                                            <span className="tabular-nums text-faint-foreground">
                                                {count.toLocaleString()}
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </section>
                    ))}
                </div>
                {shown.length === 0 && (
                    <p className="px-2.5 pt-4 text-[0.8125rem] text-muted-foreground">
                        No table has “{query}” in its name.
                    </p>
                )}
            </div>
            <Link
                to={HERE}
                search={{ table: '', page: 1, perPage: 25 }}
                className="border-t px-4.5 py-3 text-[0.8125rem] text-muted-foreground transition-colors duration-fast ease-theme hover:bg-muted hover:text-foreground"
            >
                See all {groups.reduce((sum, group) => sum + group.tables.length, 0)} tables
            </Link>
        </nav>
    );
}

/** The same choice on a phone, where a second column has no room. */
function TablePicker({
    groups,
    current,
    onOpen,
}: {
    groups: TableGroup[];
    current: string;
    onOpen: (table: string) => void;
}) {
    return (
        <Select value={current} onValueChange={onOpen}>
            <SelectTrigger aria-label="Table" className="font-mono md:hidden">
                <SelectValue placeholder={current} />
            </SelectTrigger>
            <SelectContent>
                {groups.map((group) => (
                    <SelectGroup key={group.label}>
                        <SelectLabel>{group.label}</SelectLabel>
                        {group.tables.map((table) => (
                            <SelectItem key={table} value={table} className="font-mono text-xs">
                                {table}
                            </SelectItem>
                        ))}
                    </SelectGroup>
                ))}
            </SelectContent>
        </Select>
    );
}

/** What the table is made of. */
function ColumnList({ columns }: { columns: Column[] }) {
    return (
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-10 md:px-4">
            <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                    <tr className="[&>th]:sticky [&>th]:top-0 [&>th]:border-b [&>th]:bg-card [&>th]:py-3 [&>th]:pr-6 [&>th]:font-medium">
                        <th>Column</th>
                        <th>Type</th>
                        <th>May be empty</th>
                        <th>Default</th>
                    </tr>
                </thead>
                <tbody>
                    {columns.map((column) => (
                        <tr key={column.name} className="[&>td]:border-b [&>td]:py-2.5 [&>td]:pr-6">
                            <td className="font-mono text-[0.8125rem] font-medium">
                                {column.name}
                                {column.pk > 0 && (
                                    <span className="ml-2 font-sans text-xs font-normal text-accent-foreground">
                                        primary key
                                    </span>
                                )}
                            </td>
                            <td className="font-mono text-xs text-muted-foreground">{column.type.toLowerCase()}</td>
                            <td className={column.notnull || column.pk ? 'text-muted-foreground' : undefined}>
                                {column.notnull || column.pk ? 'No' : 'Yes'}
                            </td>
                            <td className="font-mono text-xs text-muted-foreground">
                                {column.dflt_value ?? <span className="text-faint-foreground">none</span>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function IndexSkeleton() {
    return (
        <div aria-busy="true" className="flex flex-col gap-8">
            <span className="sr-only">Loading</span>
            <div className="flex flex-col gap-3">
                <Skeleton className="h-8 w-44" />
                <Skeleton className="h-4 w-96 max-w-full" />
            </div>
            <Skeleton className="h-9 w-full max-w-sm" />
            {[5, 9, 7].map((count, row) => (
                <div key={row} className="grid gap-x-10 gap-y-3 border-t py-7 lg:grid-cols-[11rem_minmax(0,1fr)]">
                    <Skeleton className="h-6 w-24" />
                    <div className="flex flex-wrap gap-x-6 gap-y-3">
                        {Array.from({ length: count }, (_, index) => (
                            <Skeleton key={index} className="h-6" style={{ width: 70 + ((index * 47) % 110) }} />
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

function ToolSkeleton() {
    return (
        <div className="flex flex-col gap-4">
            <Skeleton className="h-6 w-56" />
            <SkeletonRows label="Loading the table" rows={12} lines={1} />
        </div>
    );
}
