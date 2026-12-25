import { cn, PageHeader } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { TableFinder } from './TableFinder';
import { bestTable, UNCLAIMED, type TableGroup } from './tables';

/**
 * The way in: every table by name, set as text you can read. Typing keeps the groups that have a match and lets the other
 * names in them step back, so a table is found among its neighbours.
 */
export function TableIndex({
    groups,
    query,
    onQueryChange,
    onOpen,
}: {
    groups: TableGroup[];
    query: string;
    onQueryChange: (query: string) => void;
    onOpen: (table: string) => void;
}) {
    const tables = groups.flatMap((group) => group.tables);
    const match = bestTable(tables, query);
    const q = query.trim().toLowerCase();
    const matches = q ? tables.filter((table) => table.toLowerCase().includes(q)).length : tables.length;

    return (
        <div className="flex flex-col gap-8 pb-16">
            <PageHeader
                title="Database"
                description="The tables as they are, row by row. Looking is safe. What you delete here is gone, whatever the app thinks of it."
            />
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
                <TableFinder
                    query={query}
                    onQueryChange={onQueryChange}
                    match={match}
                    onOpen={onOpen}
                    // With a keyboard at hand the page is ready to type in; on a phone it would only cover the names
                    autoFocus={window.matchMedia('(hover: hover)').matches}
                    className="w-full sm:w-72"
                />
                <p aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
                    {q ? `${matches} of ${tables.length}` : `${tables.length} tables`}
                </p>
            </div>
            <TableWords groups={groups} query={query} />
        </div>
    );
}

/** Every table by name, each a way into it. */
function TableWords({ groups, query }: { groups: TableGroup[]; query: string }) {
    const q = query.trim().toLowerCase();
    const match = bestTable(
        groups.flatMap((group) => group.tables),
        query,
    );
    const shown = groups.filter((group) => !q || group.tables.some((table) => table.toLowerCase().includes(q)));
    return (
        <div>
            {shown.length === 0 && (
                <p className="border-t py-7 text-sm text-muted-foreground">No table has “{query}” in its name.</p>
            )}
            {shown.map((group) => (
                <section
                    key={group.label}
                    aria-label={group.label}
                    className="grid gap-x-10 gap-y-3 border-t py-7 last:pb-0 lg:grid-cols-[11rem_minmax(0,1fr)]"
                >
                    <div className="lg:pt-0.5">
                        <h2 className="text-lg font-semibold leading-snug tracking-[-0.025em]">{group.label}</h2>
                        {group.label === UNCLAIMED && (
                            <p className="mt-1 max-w-[24ch] text-[0.8125rem] leading-snug text-muted-foreground">
                                The model registry does not say who owns these.
                            </p>
                        )}
                    </div>
                    <ul className="flex flex-wrap content-start gap-x-6 gap-y-1">
                        {group.tables.map((table) => (
                            <li key={table} className="flex min-w-0 items-center gap-2">
                                <Link
                                    to="/admin/infrastructure/database"
                                    search={{ table, page: 1, perPage: 25 }}
                                    className={cn(
                                        'block truncate rounded-sm py-0.5 font-mono text-[1.0625rem] font-medium tracking-[-0.03em] transition duration-normal ease-theme hover:text-accent-foreground',
                                        q
                                            ? table === match
                                                ? 'text-accent-foreground'
                                                : table.toLowerCase().includes(q)
                                                  ? 'text-foreground'
                                                  : 'text-faint-foreground'
                                            : 'text-subtle-foreground',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'link-line',
                                            table === match && 'underline decoration-2 underline-offset-[6px]',
                                        )}
                                    >
                                        {table}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}
