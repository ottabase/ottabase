import {
    Button,
    Checkbox,
    Empty,
    EmptyDescription,
    EmptyTitle,
    Highlight,
    Pager,
    SearchField,
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from '@ottabase/ui';
import { useState } from 'react';

const PAPERS = [
    { name: 'Cotton white', maker: 'Hartwell Mill', weight: 600, sheets: 40 },
    { name: 'Cotton natural', maker: 'Hartwell Mill', weight: 300, sheets: 820 },
    { name: 'Board, warm grey', maker: 'Osterley', weight: 350, sheets: 1240 },
    { name: 'Handmade, deckle edge', maker: 'Khadi Papers of Hyderabad and Sanganer', weight: 210, sheets: 64 },
    { name: 'Newsprint', maker: 'Osterley', weight: 52, sheets: 9000 },
    { name: 'Vellum', maker: 'Hartwell Mill', weight: 110, sheets: 0 },
    { name: 'Kraft', maker: 'Osterley', weight: 120, sheets: 2100 },
];
const PER_PAGE = 4;

export default function TableExample() {
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const [picked, setPicked] = useState<string[]>(['Cotton white']);
    const found = PAPERS.filter((paper) => `${paper.name} ${paper.maker}`.toLowerCase().includes(query.toLowerCase()));
    const rows = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));

    return (
        <div className="flex w-full flex-col gap-4">
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
                <SearchField
                    label="Search papers"
                    value={query}
                    onChange={(next) => {
                        setQuery(next);
                        setPage(1);
                    }}
                />
                {picked.length > 0 && (
                    <div className="flex items-center gap-1">
                        <span className="pr-2 text-sm tabular-nums text-muted-foreground">{picked.length} picked</span>
                        <Button variant="ghost" size="sm" onClick={() => setPicked([])}>
                            Clear
                        </Button>
                        <Button variant="outline" size="sm">
                            Order more
                        </Button>
                    </div>
                )}
            </div>
            {rows.length === 0 ? (
                <Empty>
                    <EmptyTitle>No paper is called “{query}”</EmptyTitle>
                    <EmptyDescription>Try the mill’s name.</EmptyDescription>
                </Empty>
            ) : (
                <div className="overflow-hidden rounded-xl border">
                    <Table>
                        <TableCaption className="sr-only">Paper in the store room</TableCaption>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-px">
                                    <span className="sr-only">Pick</span>
                                </TableHead>
                                <TableHead>Paper</TableHead>
                                <TableHead className="hidden text-right sm:table-cell">Weight</TableHead>
                                <TableHead className="text-right">Sheets</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((paper) => {
                                const on = picked.includes(paper.name);
                                const flip = () =>
                                    setPicked(
                                        on ? picked.filter((name) => name !== paper.name) : [...picked, paper.name],
                                    );
                                return (
                                    <TableRow
                                        key={paper.name}
                                        interactive
                                        data-state={on ? 'selected' : undefined}
                                        onClick={flip}
                                    >
                                        <TableCell>
                                            <Checkbox
                                                aria-label={`Pick ${paper.name}`}
                                                checked={on}
                                                onClick={(event) => event.stopPropagation()}
                                                onCheckedChange={flip}
                                            />
                                        </TableCell>
                                        <TableCell className="w-full max-w-0">
                                            <Highlight highlight={query} className="block truncate font-medium">
                                                {paper.name}
                                            </Highlight>
                                            <Highlight
                                                highlight={query}
                                                className="block truncate text-[0.8125rem] text-muted-foreground"
                                            >
                                                {paper.maker}
                                            </Highlight>
                                        </TableCell>
                                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                                            {paper.weight} gsm
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {paper.sheets ? (
                                                paper.sheets.toLocaleString('en-US')
                                            ) : (
                                                <span className="text-muted-foreground">None</span>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                        <TableFooter>
                            <TableRow>
                                <TableCell />
                                <TableCell>On this page</TableCell>
                                <TableCell className="hidden sm:table-cell" />
                                <TableCell className="text-right tabular-nums">
                                    {rows.reduce((sum, paper) => sum + paper.sheets, 0).toLocaleString('en-US')}
                                </TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </div>
            )}
            <Pager page={page} totalPages={pages} total={found.length} noun="papers" onPage={setPage} />
        </div>
    );
}
