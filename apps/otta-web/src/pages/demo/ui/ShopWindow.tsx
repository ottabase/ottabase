import {
    Avatar,
    AvatarFallback,
    Button,
    ConfirmDialog,
    CopyButton,
    CountBadge,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    EmptyContent,
    EmptyDescription,
    EmptyTitle,
    Empty,
    GlideMarker,
    Highlight,
    LiveDot,
    PageHeader,
    SearchField,
    Stat,
    StatGroup,
    StatusChip,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tag,
    TickLine,
    toast,
    ToggleGroup,
    ToggleGroupItem,
    useGlide,
    type TickLineProps,
    type Tone,
} from '@ottabase/ui';
import { Ellipsis, Layers, PackageCheck, Plus, Printer, Stamp, Trash2, Users } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import '../../home/home.css';
import { PAINTS, type Paint } from '../../home/OttabaseHero';
import { exhibitOf } from './catalog';
import { NamePointer } from './NamePointer';

const STAGES = {
    proof: { label: 'Proof sent', tone: 'amber' },
    press: { label: 'On the press', tone: 'blue' },
    packed: { label: 'Packed', tone: 'green' },
} as const satisfies Record<string, { label: string; tone: Tone }>;
type StageId = keyof typeof STAGES;

interface Order {
    id: string;
    who: string;
    what: string;
    stage: StageId;
    due: string;
    price: number;
}

const ORDERS: Order[] = [
    { id: 'FH-1042', who: 'Marie Curie', what: 'Wedding invitations', stage: 'proof', due: 'Fri 8 Jan', price: 454 },
    {
        id: 'FH-1041',
        who: 'Auguste Escoffier',
        what: 'Menus, five sauces',
        stage: 'press',
        due: 'Mon 11 Jan',
        price: 218,
    },
    { id: 'FH-1039', who: 'Jane Austen', what: 'Bookplates', stage: 'press', due: 'Tue 12 Jan', price: 96 },
    { id: 'FH-1036', who: 'Ibn Battuta', what: 'Calling cards', stage: 'packed', due: 'Wed 6 Jan', price: 132 },
];

const RAIL = [
    { label: 'Orders', icon: Printer },
    { label: 'Proofs', icon: Stamp },
    { label: 'Paper', icon: Layers },
    { label: 'People', icon: Users },
];

const money = (value: number) =>
    value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const initials = (name: string) =>
    name
        .split(' ')
        .map((part) => part[0])
        .join('');

/**
 * The kit at work in a small shop, before it is taken apart below. The shop runs: search it, filter it, move an order on.
 * Whatever is under the pointer is named in the bar on top, with the way to its own entry.
 */
export function ShopWindow({ onGo }: { onGo: (id: string) => void }) {
    const shop = useRef<HTMLDivElement>(null);
    const rail = useGlide<HTMLElement>();
    const [place, setPlace] = useState('Orders');
    const [orders, setOrders] = useState(ORDERS);
    const [search, setSearch] = useState('');
    const [only, setOnly] = useState<StageId | 'all'>('all');
    const [named, setNamed] = useState('TableRow');
    const [leaving, setLeaving] = useState<Order>();
    const [paint, setPaint] = useState<Paint>('leaf');
    const exhibit = exhibitOf(named);

    const shown = useMemo(() => {
        const query = search.trim().toLowerCase();
        return orders.filter(
            (order) =>
                (only === 'all' || order.stage === only) &&
                (!query || `${order.id} ${order.who} ${order.what}`.toLowerCase().includes(query)),
        );
    }, [orders, search, only]);
    const count = (stage: StageId) => orders.filter((order) => order.stage === stage).length;
    const ticks = (stage: StageId): TickLineProps['ticks'] =>
        orders.map((order) => ({ id: order.id, tone: order.stage === stage ? 'good' : 'off' }));

    const move = (id: string, stage: StageId) => {
        setOrders((all) => all.map((order) => (order.id === id ? { ...order, stage } : order)));
        toast.success(`${id} is now ${STAGES[stage].label.toLowerCase()}`);
    };
    const remove = (order: Order) => {
        setOrders((all) => all.filter((other) => other.id !== order.id));
        toast(`${order.id} is off the board`);
    };

    return (
        <section aria-label="The kit at work" className="overflow-hidden rounded-2xl border shadow-sm">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b bg-card py-1.5 pl-4 pr-3 sm:pl-5">
                <p className="flex min-w-0 items-center gap-2.5 text-sm">
                    <span className="hidden text-muted-foreground sm:inline">You are pointing at</span>
                    <code className="truncate font-mono text-[0.9375rem] font-medium">{named}</code>
                    <CopyButton value={`import { ${named} } from '@ottabase/ui';`} label={`the import of ${named}`} />
                    {exhibit && (
                        <Button variant="link" size="sm" className="px-1" onClick={() => onGo(exhibit.id)}>
                            See all of it
                        </Button>
                    )}
                </p>
                <div role="group" aria-label="Repaint the shop" className="-mr-1.5 flex items-center">
                    {PAINTS.map((option) => (
                        <button
                            key={option.id}
                            type="button"
                            data-paint={option.id}
                            aria-label={option.name}
                            title={option.name}
                            aria-pressed={paint === option.id}
                            onClick={() => setPaint(option.id)}
                            className="group flex size-9 items-center justify-center rounded-full"
                        >
                            <span className="size-5 rounded-full bg-primary ring-2 ring-transparent ring-offset-2 ring-offset-card transition duration-normal ease-theme group-hover:scale-110 group-aria-pressed:ring-primary" />
                        </button>
                    ))}
                </div>
            </div>
            <div
                ref={shop}
                data-stage=""
                data-paint={paint}
                className="relative grid bg-background md:grid-cols-[11.5rem_minmax(0,1fr)]"
            >
                <aside className="hidden flex-col gap-5 p-3 md:flex">
                    <span className="flex items-center gap-2.5 px-2 pt-2 font-heading text-[0.9375rem] font-semibold tracking-[-0.02em]">
                        <span className="grid size-6 place-items-center rounded-sm bg-primary text-xs font-bold text-primary-foreground">
                            F
                        </span>
                        Fernhill Print
                    </span>
                    <nav ref={rail} aria-label="Shop" className="relative isolate flex flex-col gap-px">
                        <GlideMarker variant="rail" />
                        {RAIL.map(({ label, icon: Icon }) => (
                            <button
                                key={label}
                                type="button"
                                data-glide-item=""
                                aria-current={place === label ? 'page' : undefined}
                                onClick={() => setPlace(label)}
                                className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground"
                            >
                                <Icon className="draw-line size-4 shrink-0" />
                                {label}
                                {label === 'Orders' && <CountBadge className="ml-auto">{orders.length}</CountBadge>}
                                {label === 'Proofs' && count('proof') > 0 && (
                                    <CountBadge brand className="ml-auto">
                                        {count('proof')}
                                    </CountBadge>
                                )}
                            </button>
                        ))}
                    </nav>
                    <span className="mt-auto flex items-center gap-2 px-2 pb-2 text-[0.8125rem] text-muted-foreground">
                        <LiveDot />
                        Press two is running
                    </span>
                </aside>

                <div className="flex min-w-0 flex-col gap-5 bg-card p-5 md:border-l sm:p-7">
                    {place === 'Orders' ? (
                        <>
                            <PageHeader
                                title="Orders"
                                description={
                                    count('proof') > 0
                                        ? 'Marie has a proof to approve before Friday.'
                                        : 'Nothing is waiting for anyone.'
                                }
                                actions={
                                    <Button onClick={() => toast('This is where a new order would open')}>
                                        <Plus />
                                        New order
                                    </Button>
                                }
                                className="[&_h1]:text-2xl"
                            />
                            <StatGroup>
                                {(Object.keys(STAGES) as StageId[]).map((stage) => (
                                    <Stat
                                        key={stage}
                                        label={STAGES[stage].label}
                                        value={count(stage)}
                                        unit={` of ${orders.length}`}
                                        foot={
                                            <TickLine
                                                ticks={ticks(stage)}
                                                label={`${count(stage)} of ${orders.length} orders`}
                                            />
                                        }
                                        pressed={only === stage}
                                        onClick={() => setOnly(only === stage ? 'all' : stage)}
                                    />
                                ))}
                            </StatGroup>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <SearchField label="Search orders" value={search} onChange={setSearch} />
                                <ToggleGroup
                                    type="single"
                                    value={only}
                                    onValueChange={(value) => value && setOnly(value as StageId | 'all')}
                                    aria-label="Show"
                                    className="hidden sm:inline-flex"
                                >
                                    <ToggleGroupItem value="all">All</ToggleGroupItem>
                                    <ToggleGroupItem value="proof">Proof</ToggleGroupItem>
                                    <ToggleGroupItem value="press">Press</ToggleGroupItem>
                                    <ToggleGroupItem value="packed">Packed</ToggleGroupItem>
                                </ToggleGroup>
                            </div>
                            <div className="min-h-[14.5rem]">
                                {shown.length === 0 ? (
                                    <Empty variant="dashed" className="py-9">
                                        <EmptyTitle>No order matches</EmptyTitle>
                                        <EmptyDescription>
                                            {search ? `Nothing here says “${search}”.` : 'None at this stage.'}
                                        </EmptyDescription>
                                        <EmptyContent>
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    setSearch('');
                                                    setOnly('all');
                                                }}
                                            >
                                                Show every order
                                            </Button>
                                        </EmptyContent>
                                    </Empty>
                                ) : (
                                    <div className="overflow-hidden rounded-xl border">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Order</TableHead>
                                                    <TableHead>Stage</TableHead>
                                                    <TableHead className="hidden lg:table-cell">Due</TableHead>
                                                    <TableHead className="hidden text-right sm:table-cell">
                                                        Price
                                                    </TableHead>
                                                    <TableHead>
                                                        <span className="sr-only">Actions</span>
                                                    </TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {shown.map((order) => (
                                                    <TableRow key={order.id} interactive>
                                                        <TableCell>
                                                            <span className="flex items-center gap-3">
                                                                <Avatar className="hidden sm:flex">
                                                                    <AvatarFallback>
                                                                        {initials(order.who)}
                                                                    </AvatarFallback>
                                                                </Avatar>
                                                                <span className="flex flex-col">
                                                                    <Highlight
                                                                        highlight={search}
                                                                        className="font-medium"
                                                                    >
                                                                        {order.who}
                                                                    </Highlight>
                                                                    <Highlight
                                                                        highlight={search}
                                                                        className="text-[0.8125rem] text-muted-foreground"
                                                                    >
                                                                        {order.what}
                                                                    </Highlight>
                                                                </span>
                                                                <Tag mono className="ml-auto hidden lg:inline-flex">
                                                                    {order.id}
                                                                </Tag>
                                                            </span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <StatusChip tone={STAGES[order.stage].tone}>
                                                                {STAGES[order.stage].label}
                                                            </StatusChip>
                                                        </TableCell>
                                                        <TableCell className="hidden tabular-nums text-muted-foreground lg:table-cell">
                                                            {order.due}
                                                        </TableCell>
                                                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                                                            {money(order.price)}
                                                        </TableCell>
                                                        <TableCell className="w-px text-right">
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger asChild>
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="icon-sm"
                                                                        aria-label={`Actions for ${order.id}`}
                                                                    >
                                                                        <Ellipsis />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent align="end">
                                                                    <DropdownMenuItem
                                                                        disabled={order.stage === 'press'}
                                                                        onSelect={() => move(order.id, 'press')}
                                                                    >
                                                                        <Printer />
                                                                        Put on the press
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        disabled={order.stage === 'packed'}
                                                                        onSelect={() => move(order.id, 'packed')}
                                                                    >
                                                                        <PackageCheck />
                                                                        Mark as packed
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuSeparator />
                                                                    <DropdownMenuItem
                                                                        variant="destructive"
                                                                        onSelect={() => setLeaving(order)}
                                                                    >
                                                                        <Trash2 />
                                                                        Take off the board
                                                                    </DropdownMenuItem>
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <Empty variant="plain" className="min-h-[31rem]">
                            <EmptyTitle>{place} is for you to build</EmptyTitle>
                            <EmptyDescription>Everything it needs is further down this page.</EmptyDescription>
                            <EmptyContent>
                                <Button variant="outline" onClick={() => setPlace('Orders')}>
                                    Back to the orders
                                </Button>
                            </EmptyContent>
                        </Empty>
                    )}
                </div>
                <NamePointer within={shop} onName={setNamed} />
            </div>
            <ConfirmDialog
                tone="destructive"
                open={leaving !== undefined}
                onOpenChange={(open) => !open && setLeaving(undefined)}
                title={`Take ${leaving?.id ?? 'it'} off the board`}
                description={`${leaving?.who ?? 'The customer'} is told, and the plate goes back in the drawer.`}
                primaryActionText="Take it off"
                onConfirm={() => leaving && remove(leaving)}
            />
        </section>
    );
}
