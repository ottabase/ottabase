/**
 * /admin/security/rls: who sees which rows, shown by asking. The answers come from the app's own policy engine
 * (./rls/engine), run on sample people and sample rows, and the list of policies is read out of the same registry.
 */
import {
    Button,
    cn,
    Empty,
    EmptyDescription,
    EmptyTitle,
    GlideMarker,
    PageHeader,
    PageSection,
    RollingNumber,
    SearchField,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    ToggleGroup,
    ToggleGroupItem,
    useGlide,
} from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { Link } from '@tanstack/react-router';
import { Ban, Check, ScrollText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { some } from '../words';
import { ask, ASKERS, policySummaries, TABLES, tryWrite, whereClause } from './rls/engine';

const REGISTER = `import { registerPolicy, RLSPolicies } from '@ottabase/ottaorm';

registerPolicy({
    model: 'invoices',
    policy: RLSPolicies.TenantScoped(),
});`;

export function RLSInspectorPage() {
    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Row-level security"
                description="Every record asked for through the API is filtered by who is asking, on the server, before the query runs. A page cannot forget it."
                actions={
                    <Button variant="outline" asChild>
                        <Link to="/admin/security/audit" search={{ action: 'security_violation' } as never}>
                            <ScrollText className="draw-line" />
                            See what was refused
                        </Link>
                    </Button>
                }
            />
            <TryIt />
            <Policies />
            <PageSection
                split
                title="A model of your own"
                description="Without a policy, the API refuses a model to everyone. Server code that calls a model directly is not filtered, so it checks for itself."
            >
                <CodeBlock code={REGISTER} language="ts" />
            </PageSection>
        </div>
    );
}

/** Ask for a table as someone else, and the rows they do not get are crossed out. */
function TryIt() {
    const [askerId, setAskerId] = useState(ASKERS[0].id);
    const [model, setModel] = useState(TABLES[0].model);
    const glide = useGlide<HTMLDivElement>();
    const asker = ASKERS.find((entry) => entry.id === askerId) ?? ASKERS[0];
    const table = TABLES.find((entry) => entry.model === model) ?? TABLES[0];
    const answer = ask(table, asker.context);
    const refused = 'refused' in answer ? answer.refused : null;
    const visible = 'visible' in answer ? answer.visible : new Set<string>();
    const where = 'filter' in answer ? whereClause(answer.filter) : '';
    const writeRefused = tryWrite(table, asker.context);

    return (
        <section aria-label="Ask as someone else" className="overflow-hidden rounded-2xl border">
            <div className="grid lg:grid-cols-[15rem_minmax(0,1fr)]">
                <div className="flex flex-col gap-3 bg-background p-4 max-lg:border-b lg:border-r">
                    <h2 className="px-2 pt-1 text-sm font-semibold">Ask as</h2>
                    <div
                        ref={glide}
                        role="group"
                        aria-label="Ask as"
                        className="relative isolate flex flex-col max-lg:flex-row max-lg:overflow-x-auto"
                    >
                        <GlideMarker variant="pill" />
                        {ASKERS.map((entry) => (
                            <button
                                key={entry.id}
                                type="button"
                                aria-pressed={entry.id === asker.id}
                                data-glide-item=""
                                data-glide-active={entry.id === asker.id}
                                onClick={() => setAskerId(entry.id)}
                                className="flex shrink-0 flex-col rounded-md px-2.5 py-2 text-left"
                            >
                                <span
                                    className={cn(
                                        'text-sm font-medium transition duration-fast ease-theme',
                                        entry.id === asker.id && 'text-accent-foreground',
                                    )}
                                >
                                    {entry.name}
                                </span>
                                <span className="text-[0.8125rem] text-muted-foreground">{entry.what}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex min-w-0 flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                        <ToggleGroup
                            type="single"
                            value={table.model}
                            onValueChange={(value) => value && setModel(value)}
                            aria-label="For which records"
                        >
                            {TABLES.map((entry) => (
                                <ToggleGroupItem key={entry.model} value={entry.model}>
                                    {entry.label}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        <p className="text-sm text-muted-foreground" aria-live="polite">
                            {asker.name} gets{' '}
                            <strong className="font-semibold text-foreground">
                                <RollingNumber value={visible.size} /> of {table.rows.length}
                            </strong>
                        </p>
                    </div>

                    <div
                        data-brand-scope="terminal"
                        className="flex min-h-[5.5rem] flex-col justify-center gap-1 overflow-x-auto bg-background px-5 py-4 font-mono text-[0.8125rem] leading-relaxed text-foreground"
                    >
                        <span className="whitespace-nowrap">select * from {table.model}</span>
                        {refused ? (
                            <span key={refused} className="text-destructive-text">
                                {refused}
                            </span>
                        ) : where ? (
                            <span key={where} className="text-primary">
                                where {where}
                                <span className="block text-muted-foreground">-- added by the policy</span>
                            </span>
                        ) : (
                            <span className="text-muted-foreground">
                                -- nothing added: this person may read every row
                            </span>
                        )}
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b text-left font-mono text-xs text-muted-foreground">
                                    <th className="px-5 py-2.5 font-normal">
                                        {table.model === 'posts' || table.model === 'todos' ? 'title' : 'name'}
                                    </th>
                                    {table.columns.map((column) => (
                                        <th key={column.key} className="px-3 py-2.5 font-normal last:pr-5">
                                            {column.label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {table.rows.map((row, index) => {
                                    const seen = visible.has(row.id);
                                    return (
                                        <tr
                                            key={`${table.model}-${row.id}`}
                                            className={cn(
                                                'relative border-b transition duration-slow ease-theme last:border-0',
                                                !seen && 'text-muted-foreground',
                                            )}
                                        >
                                            <td className="px-5 py-2.5">
                                                {/* The line that crosses out a row this person never receives */}
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'pointer-events-none absolute inset-x-4 top-1/2 h-px origin-left bg-foreground transition-transform duration-slow ease-theme',
                                                        seen ? 'scale-x-0' : 'scale-x-100',
                                                    )}
                                                    style={{ transitionDelay: `${index * 45}ms` }}
                                                />
                                                <span className={cn('whitespace-nowrap', seen && 'font-medium')}>
                                                    {row.name}
                                                </span>
                                                {!seen && <span className="sr-only">, not returned</span>}
                                            </td>
                                            {table.columns.map((column) => (
                                                <td
                                                    key={column.key}
                                                    className="whitespace-nowrap px-3 py-2.5 font-mono text-[0.8125rem] last:pr-5"
                                                >
                                                    {row[column.key] ?? 'null'}
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="mt-auto flex items-start gap-3 border-t bg-background px-5 py-4 text-sm">
                        <span
                            key={`${asker.id}-${table.model}`}
                            className={cn(
                                'draw-in mt-0.5 shrink-0',
                                writeRefused ? 'text-destructive-text' : 'text-success-text',
                            )}
                        >
                            {writeRefused ? <Ban className="size-4" /> : <Check className="size-4" />}
                        </span>
                        <p className="min-w-0 leading-relaxed">
                            If{' '}
                            {asker.name === 'Platform owner' ? 'the platform owner' : asker.name.replace(/^A /, 'a ')}{' '}
                            tries to save {table.forge(asker.context).say},{' '}
                            {writeRefused ? 'the server refuses:' : 'the policy lets it through. That right is theirs.'}
                            {writeRefused && (
                                <code className="mt-1 block break-words font-mono text-[0.8125rem] text-muted-foreground">
                                    {writeRefused}
                                </code>
                            )}
                        </p>
                    </div>
                </div>
            </div>
            <p className="border-t px-5 py-3 text-[0.8125rem] text-muted-foreground">
                The people and rows are samples. The answers come from this app's own policies, run here in your
                browser.
            </p>
        </section>
    );
}

function Policies() {
    const [query, setQuery] = useState('');
    const policies = useMemo(() => policySummaries(), []);
    const wanted = query.trim().toLowerCase();
    const shown = policies.filter(
        (policy) =>
            !wanted ||
            [policy.model, policy.who, ...policy.columns, ...policy.needs].some((text) =>
                text.toLowerCase().includes(wanted),
            ),
    );
    return (
        <PageSection
            title="Policies"
            description="The framework's own, read from its registry, as an ordinary member meets them. Installed packages and your app add theirs on the server."
        >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <SearchField label="Find a model or a rule" value={query} onChange={setQuery} />
                <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                    {wanted ? `${shown.length} of ${policies.length}` : some(policies.length, 'policy', 'policies')}
                </span>
            </div>
            {shown.length === 0 ? (
                <Empty>
                    <EmptyTitle>No policy matches "{query}"</EmptyTitle>
                    <EmptyDescription>Try a table, such as posts, or a column, such as user_id.</EmptyDescription>
                </Empty>
            ) : (
                <div className="overflow-hidden rounded-xl border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Model</TableHead>
                                <TableHead>Who gets its rows</TableHead>
                                <TableHead className="max-lg:hidden">Filtered by</TableHead>
                                <TableHead className="max-lg:hidden">Writes</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {shown.map((policy) => (
                                <TableRow key={policy.model}>
                                    <TableCell className="font-mono text-[0.8125rem] font-medium">
                                        {policy.model}
                                    </TableCell>
                                    <TableCell className="whitespace-normal">
                                        {policy.who}
                                        {policy.needs.length > 0 && (
                                            <span className="text-muted-foreground">
                                                {' '}
                                                with{' '}
                                                <code className="font-mono text-xs">{policy.needs.join(', ')}</code>
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell className="max-lg:hidden">
                                        <span className="flex flex-wrap gap-1.5">
                                            {policy.columns.map((name) => (
                                                <Tag key={name} mono>
                                                    {name}
                                                </Tag>
                                            ))}
                                        </span>
                                    </TableCell>
                                    <TableCell className="text-muted-foreground max-lg:hidden">
                                        {policy.readOnly ? 'Never through the API' : 'By the same rule'}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}
        </PageSection>
    );
}
