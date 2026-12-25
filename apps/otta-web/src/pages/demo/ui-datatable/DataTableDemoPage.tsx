/**
 * Data table demo: one list of invoices, first held in the browser, then asked for a page at a time.
 */
import {
    ConfirmDialog,
    DataList,
    DataListItem,
    DataListLabel,
    DataListValue,
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    StatusChip,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
    type Tone,
} from '@ottabase/ui';
import {
    useDataTable,
    type DataTableBulkAction,
    type DataTablePaginationState,
    type DataTableSortingState,
} from '@ottabase/ui-datatable';
import { actionsColumn, createColumns, DataTable, selectColumn } from '@ottabase/ui-datatable/react';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, CheckCheck, ReceiptText, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { askServer, INVOICES, type Invoice } from './invoices';

const STATUS: Record<Invoice['status'], { label: string; tone: Tone }> = {
    paid: { label: 'Paid', tone: 'green' },
    due: { label: 'Due', tone: 'neutral' },
    late: { label: 'Late', tone: 'red' },
    draft: { label: 'Draft', tone: 'smoke' },
};

const money = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);

const invoiceColumns = createColumns<Invoice>([
    {
        key: 'customer',
        header: 'Customer',
        sortable: true,
        cell: ({ row }) => <span className="font-medium">{row.customer}</span>,
    },
    {
        key: 'id',
        header: 'Invoice',
        sortable: true,
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.id}</span>,
    },
    {
        key: 'status',
        header: 'Status',
        sortable: true,
        cell: ({ row }) => <StatusChip tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusChip>,
    },
    { key: 'issuedAt', header: 'Issued', sortable: true, format: 'date' },
    { key: 'country', header: 'Country', sortable: true, visible: false },
    { key: 'amount', header: 'Amount', sortable: true, format: 'currency' },
]);

type Shown = 'rows' | 'loading' | 'empty';

function InBrowser() {
    const [invoices, setInvoices] = useState(INVOICES);
    const [shown, setShown] = useState<Shown>('rows');
    const [compact, setCompact] = useState(false);
    const [opened, setOpened] = useState<Invoice | null>(null);
    const [doomed, setDoomed] = useState<Invoice[]>([]);

    // Rows that just changed light up for a moment
    const [flash, setFlash] = useState<ReadonlySet<string>>(new Set());
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const markPaid = useCallback((rows: Invoice[]) => {
        const ids = new Set(rows.map((row) => row.id));
        setInvoices((all) => all.map((row) => (ids.has(row.id) ? { ...row, status: 'paid' as const } : row)));
        setFlash(ids);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setFlash(new Set()), 2000);
    }, []);

    const columns = useMemo(
        () => [
            selectColumn<Invoice>(),
            ...invoiceColumns,
            actionsColumn<Invoice>([
                {
                    label: 'Mark as paid',
                    icon: Check,
                    disabled: (row) => row.status === 'paid',
                    onClick: (row) => markPaid([row]),
                },
                { label: 'Delete', icon: Trash2, variant: 'destructive', onClick: (row) => setDoomed([row]) },
            ]),
        ],
        [markPaid],
    );
    const { table, clearSelection } = useDataTable<Invoice>({
        data: shown === 'empty' ? [] : invoices,
        columns,
        enableRowSelection: true,
        initialPageSize: 8,
        initialSorting: [{ id: 'issuedAt', desc: true }],
    });

    const bulkActions: DataTableBulkAction<Invoice>[] = [
        {
            label: 'Mark as paid',
            icon: CheckCheck,
            variant: 'outline',
            onClick: (rows) => {
                markPaid(rows);
                clearSelection();
            },
        },
        { label: 'Delete', icon: Trash2, variant: 'destructive', onClick: setDoomed },
    ];

    const code = [
        "import { useDataTable } from '@ottabase/ui-datatable';",
        "import { actionsColumn, createColumns, DataTable, selectColumn } from '@ottabase/ui-datatable/react';",
        '',
        'const columns = [',
        '    selectColumn<Invoice>(),',
        '    ...createColumns<Invoice>([',
        "        { key: 'customer', header: 'Customer', sortable: true },",
        "        { key: 'issuedAt', header: 'Issued', sortable: true, format: 'date' },",
        "        { key: 'amount', header: 'Amount', sortable: true, format: 'currency' },",
        '    ]),',
        '    actionsColumn<Invoice>([',
        "        { label: 'Mark as paid', icon: Check, onClick: (row) => markPaid([row]) },",
        "        { label: 'Delete', icon: Trash2, variant: 'destructive', onClick: askToDelete },",
        '    ]),',
        '];',
        '',
        `const { table } = useDataTable({ data: ${shown === 'empty' ? '[]' : 'invoices'}, columns, enableRowSelection: true });`,
        '',
        '<DataTable',
        '    table={table}',
        '    onRowClick={openInvoice}',
        "    bulkActions={[{ label: 'Mark as paid', onClick: markPaid }]}",
        ...(shown === 'loading' ? ['    isLoading'] : []),
        ...(compact ? ['    compact'] : []),
        '/>',
    ].join('\n');

    return (
        <>
            <Stage
                title="Pick a few, then act on them"
                description="Hold Shift to pick everything between two boxes. Change the order and each row travels to its new place."
                bleed
                className="p-4 sm:p-6"
                code={code}
                controls={
                    <>
                        <StageControl label="Show">
                            <ToggleGroup
                                type="single"
                                value={shown}
                                onValueChange={(value) => value && setShown(value as Shown)}
                                aria-label="Which state to show"
                            >
                                <ToggleGroupItem value="rows">Rows</ToggleGroupItem>
                                <ToggleGroupItem value="loading">Loading</ToggleGroupItem>
                                <ToggleGroupItem value="empty">Empty</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        <StageControl label="Compact rows" htmlFor="table-compact">
                            <Switch id="table-compact" checked={compact} onCheckedChange={setCompact} />
                        </StageControl>
                    </>
                }
            >
                <DataTable
                    table={table}
                    onRowClick={setOpened}
                    bulkActions={bulkActions}
                    flashRowIds={flash}
                    isLoading={shown === 'loading'}
                    compact={compact}
                    onCompactChange={setCompact}
                    searchPlaceholder="Search invoices"
                    pageSizeOptions={[8, 16, 32, 64]}
                    emptyIcon={ReceiptText}
                    emptyMessage={shown === 'empty' ? 'No invoices yet' : 'No invoice matches that'}
                    emptyDescription={
                        shown === 'empty'
                            ? 'The first one you send shows up here.'
                            : 'Try a customer or an invoice number.'
                    }
                />
            </Stage>

            <Sheet open={opened !== null} onOpenChange={(open) => !open && setOpened(null)}>
                <SheetContent>
                    {opened && (
                        <>
                            <SheetHeader>
                                <SheetTitle className="pr-8">{opened.customer}</SheetTitle>
                                <SheetDescription>{opened.email}</SheetDescription>
                            </SheetHeader>
                            <DataList>
                                {(
                                    [
                                        ['Invoice', <span className="font-mono text-[0.8125rem]">{opened.id}</span>],
                                        [
                                            'Status',
                                            <StatusChip tone={STATUS[opened.status].tone}>
                                                {STATUS[opened.status].label}
                                            </StatusChip>,
                                        ],
                                        ['Amount', money(opened.amount)],
                                        [
                                            'Plan',
                                            `${opened.plan}, ${opened.seats} ${opened.seats === 1 ? 'seat' : 'seats'}`,
                                        ],
                                        ['Issued', formatDateForUser(opened.issuedAt, 'date')],
                                        ['Due', formatDateForUser(opened.dueAt, 'date')],
                                        ['Country', opened.country],
                                    ] as const
                                ).map(([label, value]) => (
                                    <DataListItem key={label}>
                                        <DataListLabel>{label}</DataListLabel>
                                        <DataListValue>{value}</DataListValue>
                                    </DataListItem>
                                ))}
                            </DataList>
                        </>
                    )}
                </SheetContent>
            </Sheet>

            <ConfirmDialog
                open={doomed.length > 0}
                onOpenChange={(open) => !open && setDoomed([])}
                tone="destructive"
                title={doomed.length === 1 ? `Delete ${doomed[0]?.id}?` : `Delete ${doomed.length} invoices?`}
                description="They leave this demo only. Reload the page and they are back."
                confirmLabel="Delete"
                onConfirm={() => {
                    const ids = new Set(doomed.map((row) => row.id));
                    setInvoices((all) => all.filter((row) => !ids.has(row.id)));
                    clearSelection();
                    setDoomed([]);
                }}
            />
        </>
    );
}

const wideColumns = createColumns<Invoice>([
    ...(['customer', 'id', 'status', 'amount', 'plan', 'seats', 'country', 'email', 'issuedAt', 'dueAt'] as const).map(
        (key) => ({
            key,
            header: {
                customer: 'Customer',
                id: 'Invoice',
                status: 'Status',
                amount: 'Amount',
                plan: 'Plan',
                seats: 'Seats',
                country: 'Country',
                email: 'Email',
                issuedAt: 'Issued',
                dueAt: 'Due',
            }[key],
            sortable: key !== 'email',
            align: key === 'seats' ? ('right' as const) : undefined,
            format: key === 'amount' ? ('currency' as const) : key.endsWith('At') ? ('date' as const) : undefined,
            cell:
                key === 'customer'
                    ? ({ row }: { row: Invoice }) => <span className="font-medium">{row.customer}</span>
                    : key === 'status'
                      ? ({ row }: { row: Invoice }) => (
                            <StatusChip tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusChip>
                        )
                      : undefined,
        }),
    ),
]);

function FromServer() {
    const [sorting, setSorting] = useState<DataTableSortingState | null>({ column: 'issuedAt', direction: 'desc' });
    const [page, setPage] = useState({ page: 1, perPage: 5 });
    const [search, setSearch] = useState('');

    const answer = useQuery({
        queryKey: ['demo', 'invoices', { sorting, page, search }],
        queryFn: () => askServer({ search, orderBy: sorting?.column, direction: sorting?.direction, ...page }),
        placeholderData: keepPreviousData,
    });
    const pagination: DataTablePaginationState = { ...page, total: answer.data?.total ?? 0 };

    const { table } = useDataTable<Invoice>({
        data: answer.data?.rows ?? [],
        columns: wideColumns,
        manualSorting: true,
        manualPagination: true,
        manualFiltering: true,
        sorting,
        onSortingChange: (next) => {
            setSorting(next);
            setPage((current) => ({ ...current, page: 1 }));
        },
        pagination,
        onPaginationChange: ({ page: next, perPage }) => setPage({ page: next, perPage }),
        rowCount: pagination.total,
    });

    const params: [string, string][] = [
        ['page', String(page.page)],
        ['perPage', String(page.perPage)],
        ...(sorting
            ? ([
                  ['orderBy', sorting.column],
                  ['orderDirection', sorting.direction],
              ] as [string, string][])
            : []),
        ...(search ? ([['search', search]] as [string, string][]) : []),
    ];

    return (
        <Stage
            title="Let the server do the work"
            description="Search, sort or turn the page: the table asks one question and keeps the old rows on screen until the answer is here."
            bleed
            code={[
                "import { useApiClient } from '@ottabase/ottaorm/client';",
                "import { useServerTable } from '@ottabase/ui-datatable';",
                '',
                'const list = useServerTable<Invoice>({',
                "    entityName: 'invoices',",
                '    columns,',
                '    fetcher: useApiClient(),',
                `    perPage: ${page.perPage},`,
                ...(sorting
                    ? [`    defaultSort: '${sorting.column}',`, `    defaultSortDirection: '${sorting.direction}',`]
                    : []),
                '});',
                '',
                '<DataTable',
                '    table={list.table}',
                '    isLoading={list.isLoading}',
                '    isFetching={list.isFetching}',
                '    pagination={list.pagination}',
                '    searchValue={list.searchQuery}',
                '    onSearchChange={list.setSearchQuery}',
                '/>',
            ].join('\n')}
        >
            <div className="p-4 sm:p-6">
                <DataTable
                    table={table}
                    isLoading={answer.isPending}
                    isFetching={answer.isFetching}
                    searchValue={search}
                    onSearchChange={(value) => {
                        setSearch(value);
                        setPage((current) => ({ ...current, page: 1 }));
                    }}
                    searchPlaceholder="Search customers"
                    pagination={pagination}
                    onPaginationChange={({ page: next, perPage }) => setPage({ page: next, perPage })}
                    pageSizeOptions={[5, 10, 20]}
                    emptyIcon={ReceiptText}
                    emptyMessage="No invoice matches that"
                />
            </div>
            <div
                data-brand-scope="terminal"
                className="flex flex-wrap gap-x-1 border-t bg-background px-4 py-3 font-mono text-[0.8125rem] leading-relaxed text-foreground sm:px-6"
            >
                <span className="text-primary">GET</span>
                <span className="break-all">
                    /api/ottaorm/invoices
                    {params.map(([key, value], i) => (
                        <span key={key}>
                            <span className="text-muted-foreground">
                                {i === 0 ? '?' : '&'}
                                {key}=
                            </span>
                            <wbr />
                            {/* Keyed by its value: the part of the question that changed is the part that lights up */}
                            <span key={value} className="rounded-sm duration-slow animate-in fade-in-0">
                                {encodeURIComponent(value)}
                            </span>
                        </span>
                    ))}
                </span>
            </div>
        </Stage>
    );
}

export function DataTableDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A list people can search, sort, pick from and act on. It draws every generated admin list, and yours." />
            <InBrowser />
            <FromServer />
            <Facts
                items={[
                    {
                        title: 'Columns are a short list',
                        text: 'A key, a header and a format: date, currency, yes or no, link, image. Write a cell of your own when a format is not enough.',
                    },
                    {
                        title: 'The name stays in view',
                        text: 'Scroll a wide table sideways and the first column holds its place, with the row actions at the other end.',
                    },
                    {
                        title: 'Works from the keyboard',
                        text: 'Arrows move between rows, Enter opens one, Space picks it and Escape lets go of everything.',
                    },
                    {
                        title: 'Headless when you want it',
                        text: 'useDataTable gives you a TanStack Table instance. Draw it yourself, or hand it to DataTable.',
                    },
                    {
                        title: 'Dates follow the reader',
                        text: 'A date cell uses the signed-in person’s locale and time zone, with the exact value in its tooltip.',
                    },
                    {
                        title: 'Untrusted cells are safe',
                        text: 'Links and images pass through the URL sanitizer, so a javascript: address never becomes a link.',
                    },
                ]}
            />
        </div>
    );
}
