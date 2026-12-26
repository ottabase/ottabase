import { Button, Input, Label, RollingNumber, StatusChip, ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PaintedCode } from './PaintedCode';
import { SampleTag } from './SampleTag';
import { threadPath } from './thread';

/* The code is real: these are the names OttaORM exports. Each part names the piece of the screen it is responsible for. */
const PARTS = [
    {
        id: 'table',
        says: 'The table, its list and its API. Press one button and the database follows the class.',
        code: `export class Order extends BaseModel {
    static entity = 'orders';
    static table = ordersTable;`,
    },
    {
        id: 'form',
        says: 'The form. Labels, checks and the right control for each field come from here.',
        code: `    protected static fields: ModelFields = {
        customer: { type: 'string', editable: true },
        total: { type: 'number', editable: true },
        status: { type: 'string' },
    };`,
    },
    {
        id: 'method',
        says: 'What the business does. It lives with the data, so a button, a job and an agent all call the same thing.',
        code: `    async ship() {
        this.set('status', 'shipped');
        return this.save();
    }
}`,
    },
    {
        id: 'policy',
        says: 'Who sees which rows. The API asks it on every request, so no page can forget.',
        code: `const policies: ModelRLSConfig[] = [
    { model: 'orders', policy: RLSPolicies.TenantScoped(false) },
];`,
    },
] as const;
type PartId = (typeof PARTS)[number]['id'];

const SHOPS = ['Muffin Bakery', 'Monsoon Books'] as const;
interface Order {
    id: number;
    shop: (typeof SHOPS)[number];
    customer: string;
    total: number;
    shipped: boolean;
}
const ORDERS: Order[] = [
    { id: 1, shop: 'Muffin Bakery', customer: 'Isaac Newton', total: 42, shipped: true },
    { id: 2, shop: 'Monsoon Books', customer: 'Jane Austen', total: 18, shipped: false },
    { id: 3, shop: 'Muffin Bakery', customer: 'Marie Antoinette', total: 27, shipped: false },
    { id: 4, shop: 'Monsoon Books', customer: 'Miguel de Cervantes', total: 64, shipped: true },
    { id: 5, shop: 'Muffin Bakery', customer: 'Ibn Battuta', total: 35, shipped: false },
];

/** A class on the left, the small app it makes on the right, and a line between the part in hand and what it does. */
export function OneClass() {
    const [part, setPart] = useState<PartId>('table');
    const [shop, setShop] = useState<(typeof SHOPS)[number]>(SHOPS[0]);
    const [orders, setOrders] = useState(ORDERS);
    const [customer, setCustomer] = useState('');
    const [total, setTotal] = useState('');
    const [thread, setThread] = useState('');
    const root = useRef<HTMLDivElement>(null);
    const visible = orders.filter((order) => order.shop === shop);
    const hidden = orders.filter((order) => order.shop !== shop);

    useEffect(() => {
        const el = root.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const measure = () => {
            const box = el.getBoundingClientRect();
            const a = el.querySelector(`[data-code="${part}"]`)?.getBoundingClientRect();
            const b = el.querySelector(`[data-made="${part}"]`)?.getBoundingClientRect();
            // Side by side only: stacked, the lit part is enough, and a line down the page would cross everything
            if (!a || !b || b.left < a.right) return setThread('');
            const [start, end] = [a.right - box.left, b.left - box.left];
            setThread(
                threadPath([
                    { left: start - 1, right: start, y: a.top + a.height / 2 - box.top },
                    { left: end, right: end + 1, y: b.top + b.height / 2 - box.top },
                ]),
            );
        };
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [part, visible.length]);

    const add = (event: FormEvent) => {
        event.preventDefault();
        const amount = Number(total);
        if (!customer.trim() || !Number.isFinite(amount) || amount <= 0) return;
        setOrders((rows) => [
            ...rows,
            { id: rows.length + 1, shop, customer: customer.trim(), total: amount, shipped: false },
        ]);
        setCustomer('');
        setTotal('');
    };

    /** A piece of the small app. Touching it finds the code behind it. */
    const made = (id: PartId, children: ReactNode, className?: string) => (
        <div
            data-made={id}
            onPointerDown={() => setPart(id)}
            onFocus={() => setPart(id)}
            className={cn(
                'px-5 py-4 transition duration-normal ease-theme',
                part === id ? 'bg-accent/60' : 'bg-card',
                className,
            )}
        >
            {children}
        </div>
    );

    return (
        <div ref={root} className="relative grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-20">
            <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 hidden size-full overflow-visible lg:block"
            >
                <path key={part} d={thread} pathLength={1} className="home-thread" />
            </svg>

            <div
                data-brand-scope="terminal"
                className="flex flex-col self-start overflow-hidden rounded-xl border bg-background py-3 text-foreground"
            >
                <div role="radiogroup" aria-label="Parts of the class">
                    {PARTS.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            role="radio"
                            data-code={item.id}
                            aria-checked={part === item.id}
                            onClick={() => setPart(item.id)}
                            onPointerEnter={(event) => event.pointerType === 'mouse' && setPart(item.id)}
                            className={cn(
                                'block w-full overflow-x-auto px-5 py-2.5 text-left font-mono text-[0.8125rem] leading-[1.7] transition duration-normal ease-theme focus-visible:-outline-offset-2',
                                part === item.id && 'bg-muted',
                            )}
                        >
                            <code
                                className={cn(
                                    'whitespace-pre transition-opacity duration-normal ease-theme [font-variant-ligatures:none]',
                                    part !== item.id && 'opacity-75',
                                )}
                            >
                                <PaintedCode code={item.code} language="ts" />
                            </code>
                        </button>
                    ))}
                </div>
                <p
                    aria-live="polite"
                    className="mt-3 min-h-[4.75rem] border-t px-5 pt-4 text-[0.9375rem] leading-relaxed sm:min-h-[4.25rem]"
                >
                    {PARTS.find((item) => item.id === part)?.says}
                </p>
            </div>

            <div className="relative flex flex-col">
                <SampleTag />
                <div className="flex flex-1 flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-md">
                    {made(
                        'policy',
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm text-muted-foreground">Signed in at</span>
                            <ToggleGroup
                                type="single"
                                value={shop}
                                onValueChange={(value) => value && setShop(value as typeof shop)}
                                aria-label="Shop"
                            >
                                {SHOPS.map((name) => (
                                    <ToggleGroupItem key={name} value={name}>
                                        {name}
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                        </div>,
                    )}
                    {made(
                        'table',
                        <div className="flex items-baseline justify-between gap-4">
                            <h3 className="text-lg font-semibold tracking-[-0.03em]">Orders</h3>
                            <span className="text-sm tabular-nums text-muted-foreground">
                                sees <RollingNumber value={visible.length} className="font-medium text-foreground" /> of
                                the {orders.length} rows
                            </span>
                        </div>,
                    )}
                    {made(
                        'method',
                        <ul className="-my-1 flex flex-col">
                            {visible.map((order) => (
                                <li key={order.id} className="home-row flex h-12 items-center gap-4 text-sm">
                                    <span className="min-w-0 flex-1 truncate font-medium">{order.customer}</span>
                                    <span className="tabular-nums text-muted-foreground">${order.total}</span>
                                    <span className="flex w-24 justify-end">
                                        {order.shipped ? (
                                            <StatusChip tone="green">Shipped</StatusChip>
                                        ) : (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                aria-label={`Ship ${order.customer}'s order`}
                                                onClick={() =>
                                                    setOrders((rows) =>
                                                        rows.map((row) =>
                                                            row === order ? { ...row, shipped: true } : row,
                                                        ),
                                                    )
                                                }
                                            >
                                                Ship
                                            </Button>
                                        )}
                                    </span>
                                </li>
                            ))}
                            {/* What the policy keeps back, in its place: the list is as long for either shop */}
                            {hidden.map((order, index) => (
                                <li key={order.id} className="flex h-12 items-center gap-4 text-sm">
                                    <span
                                        aria-hidden="true"
                                        className="h-2 rounded-full bg-[repeating-linear-gradient(-45deg,hsl(var(--input))_0_2px,transparent_2px_5px)]"
                                        style={{ width: `${6 + (order.customer.length % 5)}rem` }}
                                    />
                                    <span className="ml-auto text-xs text-faint-foreground">
                                        {index === 0 && `${hidden[0].shop} only. Never leaves the database.`}
                                    </span>
                                </li>
                            ))}
                        </ul>,
                        'flex-1',
                    )}
                    {made(
                        'form',
                        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
                            <div className="flex min-w-[9rem] flex-1 flex-col gap-1.5">
                                <Label htmlFor="home-customer">Customer</Label>
                                <Input
                                    id="home-customer"
                                    value={customer}
                                    onChange={(event) => setCustomer(event.target.value)}
                                    autoComplete="off"
                                />
                            </div>
                            <div className="flex w-20 flex-col gap-1.5">
                                <Label htmlFor="home-total">Total</Label>
                                <Input
                                    id="home-total"
                                    inputMode="decimal"
                                    value={total}
                                    onChange={(event) => setTotal(event.target.value)}
                                    autoComplete="off"
                                />
                            </div>
                            <Button type="submit">Add order</Button>
                        </form>,
                    )}
                </div>
            </div>
        </div>
    );
}
