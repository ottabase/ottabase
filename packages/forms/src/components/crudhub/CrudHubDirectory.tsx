// ============================================================
// @ottabase/forms - CrudHub directory
// ============================================================
// What an operator opens first: every model with the record that changed
// in it last, and one search box over the records of all of them.
// ============================================================

import type { CrudHubModelDescriptor } from '@ottabase/ottaorm';
import {
    Button,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyIcon,
    EmptyTitle,
    GlideMarker,
    Highlight,
    LoadFailed,
    RollingNumber,
    SearchField,
    Skeleton,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    ToggleGroup,
    ToggleGroupItem,
    useDebouncedValue,
    useGlide,
} from '@ottabase/ui';
import { formatDateForUser, relativeTime } from '@ottabase/utils/timezone';
import { SearchX } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import {
    CRUDHUB_API,
    CRUDHUB_MIN_SEARCH,
    CRUDHUB_PATH,
    crudHubPaths,
    useCrudHubRecent,
    useCrudHubSearch,
    type CrudHubGlance,
    type CrudHubNavigate,
} from './useCrudHub';

export interface CrudHubDirectoryProps {
    models: CrudHubModelDescriptor[];
    onNavigate: CrudHubNavigate;
    /** The words to start with, for a host that keeps them in its address. */
    initialQuery?: string;
    /** The words once the typing rests. */
    onQueryChange?: (query: string) => void;
    basePath?: string;
    apiBasePath?: string;
    className?: string;
}

function packageLabel(name: string): string {
    const bare = name.replace(/^@ottabase\//, '').replace(/-/g, ' ');
    return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/** Core, then a group for each package by name, then the app's own; only the ones that have something to show. */
export function groupModels(models: CrudHubModelDescriptor[], query: string) {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, CrudHubModelDescriptor[]>();
    const nameOf = (m: CrudHubModelDescriptor) =>
        m.packageType === 'core' ? 'Core' : m.packageType === 'app' ? 'This app' : packageLabel(m.packageName);
    for (const model of models) {
        const text = `${model.displayNamePlural} ${model.entity} ${model.packageName}`.toLowerCase();
        if (q && !text.includes(q)) continue;
        const name = nameOf(model);
        groups.set(name, [...(groups.get(name) ?? []), model]);
    }
    const rank = (name: string) => (name === 'Core' ? 0 : name === 'This app' ? 2 : 1);
    return [...groups.entries()]
        .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
        .map(([label, items]) => ({ label, items }));
}

const timeOf = (glance: CrudHubGlance | null | undefined): number => {
    const time = glance?.at ? new Date(glance.at).getTime() : NaN;
    return Number.isNaN(time) ? -Infinity : time;
};

/** The model that changed last comes first; what never changed keeps its order at the end. */
export function byLastChange<T extends { entity: string }>(models: T[], last: Map<string, CrudHubGlance | null>): T[] {
    return [...models].sort((a, b) => {
        const [x, y] = [timeOf(last.get(a.entity)), timeOf(last.get(b.entity))];
        return x === y ? 0 : y - x;
    });
}

const plural = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** "by Ann, changed 2 hours ago": whose it is, and the change. Only a row that keeps who changed it credits the change. */
function Changed({ glance, className }: { glance: CrudHubGlance; className?: string }) {
    const date = glance.at ? new Date(glance.at) : null;
    const known = date && !Number.isNaN(date.getTime()) ? date : null;
    const { by, changedBy } = glance;
    return (
        <span className={cn('truncate text-[0.8125rem] text-muted-foreground', className)}>
            {!changedBy && by && (known ? `by ${by}, ` : `by ${by}`)}
            {changedBy ? `changed by ${changedBy}` : known && 'changed'}
            {known && (
                <>
                    {changedBy && ','}{' '}
                    <time dateTime={known.toISOString()} title={formatDateForUser(known, 'datetime')}>
                        {relativeTime(known)}
                    </time>
                </>
            )}
        </span>
    );
}

export function CrudHubDirectory({
    models,
    onNavigate,
    initialQuery = '',
    onQueryChange,
    basePath = CRUDHUB_PATH,
    apiBasePath = CRUDHUB_API,
    className,
}: CrudHubDirectoryProps) {
    const [query, setQuery] = useState(initialQuery);
    const [order, setOrder] = useState<'latest' | 'package'>('latest');
    const [aimed, setAimed] = useState(0);
    const typed = query.trim();
    const words = useDebouncedValue(typed, 250);
    useEffect(() => {
        if (words !== initialQuery.trim()) onQueryChange?.(words);
        // The host's own echo of the words is not a change
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [words]);

    const recent = useCrudHubRecent(apiBasePath, models.length > 0);
    const states = useMemo(() => new Map(recent.data?.models.map((state) => [state.entity, state])), [recent.data]);
    const records = recent.data?.models.reduce((sum, state) => sum + (state.total ?? 0), 0);

    const search = useCrudHubSearch(words, apiBasePath);
    const settled = typed === words && !search.isPlaceholderData;
    const named = useMemo(
        () => (typed ? groupModels(models, typed).flatMap((group) => group.items) : []),
        [models, typed],
    );
    const found = typed.length < CRUDHUB_MIN_SEARCH ? undefined : search.data;
    const byEntity = useMemo(() => new Map(models.map((model) => [model.entity, model])), [models]);
    const results = (found?.results ?? []).flatMap(({ entity, ...rest }) => {
        const model = byEntity.get(entity);
        return model ? [{ model, ...rest }] : [];
    });

    // What the arrows walk through and Enter opens, top to bottom. Records of the words before are not it.
    const hits = [
        ...named.map((model) => crudHubPaths(model.entity, basePath).list),
        ...(settled
            ? results.flatMap(({ model, records: rows }) =>
                  rows.map((record) => crudHubPaths(model.entity, basePath).view(record.id)),
              )
            : []),
    ];
    const armed = hits[Math.min(aimed, hits.length - 1)];
    const onKeyDown = (event: KeyboardEvent) => {
        if (!(event.target instanceof HTMLInputElement) || !armed) return;
        if (event.key === 'Enter') onNavigate(armed);
        else if (event.key === 'ArrowDown') setAimed((Math.min(aimed, hits.length - 1) + 1) % hits.length);
        else if (event.key === 'ArrowUp') setAimed((Math.min(aimed, hits.length - 1) - 1 + hits.length) % hits.length);
        else return;
        event.preventDefault();
    };

    const glide = useGlide<HTMLDivElement>();
    useEffect(() => {
        if (aimed > 0) glide.current?.querySelector('[data-glide-active=true]')?.scrollIntoView?.({ block: 'nearest' });
    }, [aimed, glide]);

    /** The host follows a link its own way; the browser keeps its ways of opening one. */
    const link = (href: string) => ({
        href,
        onClick: (event: MouseEvent) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            event.stopPropagation();
            onNavigate(href);
        },
    });
    /** The whole row opens it too. */
    const opens = (href: string) => ({
        interactive: true,
        'data-glide-item': '',
        className: 'hover:bg-transparent',
        onClick: (event: MouseEvent) => {
            if (!(event.target as HTMLElement).closest('a, button')) onNavigate(href);
        },
    });

    if (models.length === 0) {
        return (
            <p className={cn('max-w-[62ch] text-sm leading-relaxed text-muted-foreground', className)}>
                No model has opted in yet. Add{' '}
                <code className="rounded-xs bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                    static admin = {'{ enabled: true }'}
                </code>{' '}
                to a model class and it is listed here.
            </p>
        );
    }

    const modelRow = (model: CrudHubModelDescriptor) => {
        const state = states.get(model.entity);
        const paths = crudHubPaths(model.entity, basePath);
        const last = state?.last;
        const change = last && (
            <>
                <a {...link(paths.view(last.id))} className="link-line max-w-full truncate">
                    {last.title ?? 'A record with no title'}
                </a>
                <Changed glance={last} />
            </>
        );
        return (
            <TableRow key={model.entity} {...opens(paths.list)}>
                <TableCell className="max-w-0 max-md:whitespace-normal">
                    <a {...link(paths.list)} className="font-medium">
                        {model.displayNamePlural}
                    </a>
                    <span className="block truncate text-[0.8125rem] text-muted-foreground max-md:whitespace-normal">
                        {[
                            model.description?.replace(/\.$/, '') ?? model.tableName,
                            model.readOnly && 'Read only here',
                            // Most models hold the organization's own rows; the one that holds everybody's says so
                            model.scope !== 'org' && 'From every organization',
                        ]
                            .filter(Boolean)
                            .join('. ')}
                    </span>
                    {change && <span className="mt-1.5 flex flex-col items-start md:hidden">{change}</span>}
                </TableCell>
                <TableCell className="max-w-0 max-md:hidden">
                    {recent.isPending ? (
                        <Skeleton className="h-4 w-48 max-w-full" />
                    ) : change ? (
                        <span className="flex flex-col items-start">{change}</span>
                    ) : (
                        <span className="text-muted-foreground">
                            {state?.total === 0 ? 'Nothing in it yet' : recent.isError ? '' : 'Not known'}
                        </span>
                    )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                    {recent.isPending ? (
                        <Skeleton className="ml-auto h-4 w-8" />
                    ) : state?.total === undefined || state.total === null ? (
                        // The line over the table says so once for all of them
                        !recent.isError && <span className="text-muted-foreground">Not known</span>
                    ) : (
                        <RollingNumber value={state.total.toLocaleString()} />
                    )}
                </TableCell>
            </TableRow>
        );
    };

    const count = results.reduce((sum, { records: rows }) => sum + rows.length, 0);
    const unsearched = (found?.failed ?? []).map((entity) => byEntity.get(entity)?.displayNamePlural ?? entity);
    const none = settled && found && count === 0 && named.length === 0;
    // Where a model could not be searched, nothing found is not nothing there
    const nothing = none && unsearched.length === 0;

    /** The line at the end of the toolbar: how much there is, or how far the search has come. */
    const says = () => {
        if (!typed) {
            const all = plural(models.length, 'model', 'models');
            return records === undefined ? all : `${all}, ${plural(records, 'record', 'records')}`;
        }
        if (typed.length < CRUDHUB_MIN_SEARCH) return 'One more letter searches the records';
        if (search.isError) return null;
        if (!found || !settled) return 'Searching';
        if (count === 0) return unsearched.length ? null : 'No records';
        const more = results.some((result) => result.more) ? ' and more' : '';
        return `${plural(count, 'record', 'records')}${more} in ${plural(results.length, 'model', 'models')}`;
    };

    return (
        <div className={cn('flex flex-col gap-4', className)}>
            <div role="search" onKeyDown={onKeyDown} className="flex flex-wrap items-center gap-3">
                <SearchField
                    label="Search every record"
                    value={query}
                    onChange={(value) => {
                        setQuery(value);
                        setAimed(0);
                    }}
                />
                {!typed && (
                    <ToggleGroup
                        type="single"
                        aria-label="Order"
                        value={order}
                        onValueChange={(value) => value && setOrder(value as typeof order)}
                    >
                        <ToggleGroupItem value="latest">Latest</ToggleGroupItem>
                        <ToggleGroupItem value="package">By package</ToggleGroupItem>
                    </ToggleGroup>
                )}
                <p role="status" className="ml-auto text-sm tabular-nums text-muted-foreground">
                    {says()}
                </p>
            </div>

            {typed && search.isError ? (
                <LoadFailed
                    what="The results"
                    reason={search.error.message}
                    onRetry={() => void search.refetch()}
                    retrying={search.isFetching}
                />
            ) : (
                !typed &&
                recent.isError && (
                    <LoadFailed
                        what="The latest changes"
                        reason={recent.error.message}
                        onRetry={() => void recent.refetch()}
                        retrying={recent.isFetching}
                    />
                )
            )}
            {typed && unsearched.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-warning-text">
                    <p>
                        {unsearched.join(', ')} could not be searched just now
                        {none && ', and nothing was found in the rest'}.
                    </p>
                    <Button
                        variant="outline"
                        size="sm"
                        loading={search.isFetching}
                        onClick={() => void search.refetch()}
                    >
                        Try again
                    </Button>
                </div>
            )}

            {nothing ? (
                <Empty>
                    <EmptyIcon>
                        <SearchX />
                    </EmptyIcon>
                    <EmptyTitle>No record holds “{typed}”</EmptyTitle>
                    <EmptyDescription>Names and titles are searched, and in some models the text too.</EmptyDescription>
                    <EmptyContent>
                        <Button variant="outline" onClick={() => setQuery('')}>
                            Clear the search
                        </Button>
                    </EmptyContent>
                </Empty>
            ) : (
                <div
                    ref={glide}
                    className={cn(
                        'relative isolate overflow-hidden rounded-xl border',
                        typed && !named.length && !results.length && !search.isFetching && 'hidden',
                    )}
                >
                    <GlideMarker />
                    <Table aria-busy={(typed ? !settled : recent.isPending) || undefined}>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="md:w-[46%]">{typed ? 'Found' : 'Model'}</TableHead>
                                <TableHead className="max-md:hidden">Last changed</TableHead>
                                <TableHead className="w-24 text-right">{typed ? '' : 'Records'}</TableHead>
                            </TableRow>
                        </TableHeader>
                        {typed ? (
                            <>
                                {named.length > 0 && (
                                    <TableBody>
                                        <GroupHead>Models</GroupHead>
                                        {named.map((model) => {
                                            const href = crudHubPaths(model.entity, basePath).list;
                                            return (
                                                <TableRow
                                                    key={model.entity}
                                                    {...opens(href)}
                                                    data-glide-active={href === armed}
                                                >
                                                    <TableCell colSpan={3}>
                                                        <a {...link(href)} className="font-medium">
                                                            <Highlight highlight={typed}>
                                                                {model.displayNamePlural}
                                                            </Highlight>
                                                        </a>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                )}
                                {results.map(({ model, records: rows, more }) => {
                                    const paths = crudHubPaths(model.entity, basePath);
                                    return (
                                        <TableBody
                                            key={model.entity}
                                            className={cn(
                                                'border-t transition-opacity duration-fast ease-theme first-of-type:border-t-0',
                                                !settled && 'opacity-60',
                                            )}
                                        >
                                            <GroupHead
                                                action={
                                                    more && (
                                                        <a
                                                            {...link(`${paths.list}?q=${encodeURIComponent(words)}`)}
                                                            className="link-line font-medium text-foreground"
                                                        >
                                                            See all in {model.displayNamePlural}
                                                        </a>
                                                    )
                                                }
                                            >
                                                {model.displayNamePlural}
                                            </GroupHead>
                                            {rows.map((record) => {
                                                const href = paths.view(record.id);
                                                return (
                                                    <TableRow
                                                        key={record.id}
                                                        {...opens(href)}
                                                        data-glide-active={settled && href === armed}
                                                    >
                                                        <TableCell className="max-w-0">
                                                            <a {...link(href)} className="block truncate font-medium">
                                                                {record.title ? (
                                                                    <Highlight highlight={words}>
                                                                        {record.title}
                                                                    </Highlight>
                                                                ) : (
                                                                    'A record with no title'
                                                                )}
                                                            </a>
                                                            <Changed glance={record} className="block md:hidden" />
                                                        </TableCell>
                                                        <TableCell colSpan={2} className="max-md:hidden">
                                                            <Changed glance={record} />
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    );
                                })}
                                {!found && typed.length >= CRUDHUB_MIN_SEARCH && (
                                    <TableBody>
                                        {[62, 44, 53].map((width) => (
                                            <TableRow key={width} className="hover:bg-transparent">
                                                <TableCell colSpan={3}>
                                                    <Skeleton className="h-4" style={{ width: `${width}%` }} />
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                )}
                            </>
                        ) : order === 'latest' ? (
                            <TableBody>
                                {byLastChange(
                                    models,
                                    new Map([...states].map(([entity, state]) => [entity, state.last])),
                                ).map(modelRow)}
                            </TableBody>
                        ) : (
                            groupModels(models, '').map((group) => (
                                <TableBody key={group.label} className="border-t first-of-type:border-t-0">
                                    <GroupHead>{group.label}</GroupHead>
                                    {group.items.map(modelRow)}
                                </TableBody>
                            ))
                        )}
                    </Table>
                </div>
            )}
        </div>
    );
}

/** The name over some of the rows, and at its end the way to all of them. */
function GroupHead({ action, children }: { action?: ReactNode; children: ReactNode }) {
    return (
        <TableRow className="hover:bg-transparent">
            <th scope="rowgroup" colSpan={3} className="px-4 pb-1.5 pt-4 text-left text-[0.8125rem] font-medium">
                <span className="flex items-baseline justify-between gap-4 text-muted-foreground">
                    {children}
                    {action}
                </span>
            </th>
        </TableRow>
    );
}
