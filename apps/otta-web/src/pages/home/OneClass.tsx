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
        code: `export class Invoice extends BaseModel {
    static entity = 'invoices';
    static table = invoicesTable;`,
    },
    {
        id: 'form',
        says: 'The form. Labels, checks and the right control for each field come from here.',
        code: `    protected static fields: ModelFields = {
        customer: { type: 'string', editable: true },
        amount: { type: 'number', editable: true },
        status: { type: 'string' },
    };`,
    },
    {
        id: 'method',
        says: 'What the business does. It lives with the data, so a button, a job and an agent all call the same thing.',
        code: `    async markPaid() {
        this.set('status', 'paid');
        return this.save();
    }
}`,
    },
    {
        id: 'policy',
        says: 'Who sees which rows. The API asks it on every request, so Leonardo never learns what the ceiling paid.',
        code: `const policies: ModelRLSConfig[] = [
    { model: 'invoices', policy: RLSPolicies.TenantScoped(false) },
];`,
    },
] as const;
type PartId = (typeof PARTS)[number]['id'];

/** Two customers of one app, and rivals: nobody has to be told why their rows are kept apart. */
const STUDIOS = ['Studio Buonarroti', 'Leonardo & Co.'] as const;
interface Invoice {
    id: number;
    studio: (typeof STUDIOS)[number];
    customer: string;
    amount: number;
    paid: boolean;
}
const INVOICES: Invoice[] = [
    { id: 1, studio: 'Studio Buonarroti', customer: 'Pope Julius II', amount: 3000, paid: false },
    { id: 2, studio: 'Leonardo & Co.', customer: 'Mona Lisa', amount: 350, paid: false },
    { id: 3, studio: 'Studio Buonarroti', customer: 'The Wool Guild', amount: 400, paid: true },
    { id: 4, studio: 'Leonardo & Co.', customer: 'Ludovico Sforza', amount: 900, paid: true },
    { id: 5, studio: 'Studio Buonarroti', customer: 'Agnolo Doni', amount: 140, paid: false },
];

/** A class on the left, the small app it makes on the right, and a line between the part in hand and what it does. */
export function OneClass() {
    const [part, setPart] = useState<PartId>('table');
    const [studio, setStudio] = useState<(typeof STUDIOS)[number]>(STUDIOS[0]);
    const [invoices, setInvoices] = useState(INVOICES);
    const [customer, setCustomer] = useState('');
    const [amount, setAmount] = useState('');
    const [thread, setThread] = useState('');
    const root = useRef<HTMLDivElement>(null);
    const visible = invoices.filter((invoice) => invoice.studio === studio);
    const hidden = invoices.filter((invoice) => invoice.studio !== studio);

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
        const sum = Number(amount);
        if (!customer.trim() || !Number.isFinite(sum) || sum <= 0) return;
        setInvoices((rows) => [
            ...rows,
            { id: rows.length + 1, studio, customer: customer.trim(), amount: sum, paid: false },
        ]);
        setCustomer('');
        setAmount('');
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
                                value={studio}
                                onValueChange={(value) => value && setStudio(value as typeof studio)}
                                aria-label="Studio"
                            >
                                {STUDIOS.map((name) => (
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
                            <h3 className="text-lg font-semibold tracking-[-0.03em]">Invoices</h3>
                            <span className="text-sm tabular-nums text-muted-foreground">
                                sees <RollingNumber value={visible.length} className="font-medium text-foreground" /> of
                                the {invoices.length} rows
                            </span>
                        </div>,
                    )}
                    {made(
                        'method',
                        <ul className="-my-1 flex flex-col">
                            {visible.map((invoice) => (
                                <li key={invoice.id} className="home-row flex h-12 items-center gap-4 text-sm">
                                    <span className="min-w-0 flex-1 truncate font-medium">{invoice.customer}</span>
                                    <span className="tabular-nums text-muted-foreground">
                                        ${invoice.amount.toLocaleString('en-US')}
                                    </span>
                                    <span className="flex w-24 justify-end">
                                        {invoice.paid ? (
                                            <StatusChip tone="green">Paid</StatusChip>
                                        ) : (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                aria-label={`Mark paid: ${invoice.customer}`}
                                                onClick={() =>
                                                    setInvoices((rows) =>
                                                        rows.map((row) =>
                                                            row === invoice ? { ...row, paid: true } : row,
                                                        ),
                                                    )
                                                }
                                            >
                                                Mark paid
                                            </Button>
                                        )}
                                    </span>
                                </li>
                            ))}
                            {/* What the policy keeps back, in its place: the list is as long for either studio */}
                            {hidden.map((invoice) => (
                                <li key={invoice.id} aria-hidden="true" className="flex h-12 items-center">
                                    <span
                                        className="h-2 rounded-full bg-[repeating-linear-gradient(-45deg,hsl(var(--input))_0_2px,transparent_2px_5px)]"
                                        style={{ width: `${6 + (invoice.customer.length % 5)}rem` }}
                                    />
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
                                <Label htmlFor="home-amount">Amount</Label>
                                <Input
                                    id="home-amount"
                                    inputMode="decimal"
                                    value={amount}
                                    onChange={(event) => setAmount(event.target.value)}
                                    autoComplete="off"
                                />
                            </div>
                            <Button type="submit">Add invoice</Button>
                        </form>,
                    )}
                </div>
            </div>
        </div>
    );
}
