import type { ResolvedBrandTheme } from '@ottabase/brand-engine';
import { AreaChart } from '@ottabase/charts/react';
import {
    Button,
    Checkbox,
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
    GlideMarker,
    Input,
    Progress,
    Slider,
    Stat,
    StatGroup,
    StatusChip,
    Switch,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Tabs,
    TabsList,
    TabsTrigger,
    cn,
    useGlide,
    type Tone,
} from '@ottabase/ui';
import { Check, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { KitScope } from './KitScope';
import type { Scheme } from './tokens';

/** What the preview shows: a public page, the app behind it, or every part laid out with its states. */
export type PreviewScene = 'app' | 'page' | 'parts';

export interface PreviewBrand {
    name: string;
    tagline?: string;
    /** Logo for a light ground and for a dark one. */
    logo?: string;
    logoDark?: string;
}

export interface BrandPreviewProps {
    themes: Record<Scheme, ResolvedBrandTheme>;
    /** One scheme, or both next to each other. */
    show: Scheme | 'both';
    scene: PreviewScene;
    brand: PreviewBrand;
    /** Counts up each time the motion should be played again. */
    play?: number;
    className?: string;
}

/**
 * A small product painted with a kit. It is built from the app's own components, so what it shows is what the app will
 * look like: nothing here is a drawing of a button.
 */
export function BrandPreview({ themes, show, scene, brand, play = 0, className }: BrandPreviewProps) {
    const schemes: Scheme[] = show === 'both' ? ['light', 'dark'] : [show];
    return (
        <div className={cn('grid min-h-full', show === 'both' && 'grid-cols-2', className)}>
            {schemes.map((scheme) => (
                <KitScope
                    key={scheme}
                    theme={themes[scheme]}
                    scheme={scheme}
                    role="group"
                    aria-label={`Preview, ${scheme}`}
                    // Clipped, not hidden: a hidden overflow is a scroller of its own, and the toast could not stick to the view
                    className="@container relative min-w-0 overflow-clip transition-colors duration-slow ease-theme"
                    style={{ cursor: 'var(--cursor-default, auto)' }}
                >
                    {play > 0 && <PlayedToast key={play} />}
                    {/* Remounting plays every entrance again: the page, the chart, the figures */}
                    <div
                        key={`${scene}-${play}`}
                        className={cn('flex min-h-full flex-col', play > 0 && 'animate-page-in')}
                    >
                        {scene === 'app' && <AppScene brand={brand} scheme={scheme} />}
                        {scene === 'page' && <PageScene brand={brand} scheme={scheme} />}
                        {scene === 'parts' && <PartsScene />}
                    </div>
                </KitScope>
            ))}
        </div>
    );
}

function BrandLine({ brand, scheme }: { brand: PreviewBrand; scheme: Scheme }) {
    const logo = scheme === 'dark' ? (brand.logoDark ?? brand.logo) : brand.logo;
    if (logo) return <img src={logo} alt={brand.name} className="h-6 max-w-32 object-contain object-left" />;
    return (
        <span className="flex min-w-0 items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-primary font-heading text-xs font-bold text-primary-foreground">
                {brand.name.charAt(0)}
            </span>
            <span className="truncate font-heading text-sm font-semibold tracking-[-0.02em]">{brand.name}</span>
        </span>
    );
}

const VISITS = [310, 420, 380, 560, 690, 640, 820].map((visits, index) => ({
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index],
    Orders: visits,
    'New customers': Math.round(visits * 0.42),
}));

const ORDERS: Array<{ who: string; what: string; tone: Tone; state: string; total: string }> = [
    { who: 'Isaac Newton', what: 'Apple turnovers', tone: 'green', state: 'Delivered', total: '18.40' },
    { who: 'Ibn Battuta', what: 'Bread for the road', tone: 'blue', state: 'On its way', total: '42.00' },
    { who: 'Marie Antoinette', what: 'Cake, a lot of it', tone: 'amber', state: 'Needs a reply', total: '65.00' },
];

function AppScene({ brand, scheme }: { brand: PreviewBrand; scheme: Scheme }) {
    const [tab, setTab] = useState('Orders');
    const nav = useGlide<HTMLElement>();
    const [open, setOpen] = useState(true);
    const id = useId();
    return (
        <>
            <div className="flex h-13 items-center gap-4 px-5">
                <BrandLine brand={brand} scheme={scheme} />
                <nav ref={nav} aria-label="Preview" className="relative isolate hidden items-center gap-0.5 @md:flex">
                    <GlideMarker variant="pill" />
                    {['Orders', 'Menu', 'People'].map((item) => (
                        <button
                            key={item}
                            type="button"
                            data-glide-item=""
                            aria-current={tab === item ? 'page' : undefined}
                            onClick={() => setTab(item)}
                            className="h-8 rounded-md px-2.5 text-sm font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-[current=page]:text-accent-foreground"
                        >
                            {item}
                        </button>
                    ))}
                </nav>
                <span className="ml-auto flex size-7 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                    M
                </span>
            </div>
            <div
                className="flex flex-1 flex-col rounded-tl-2xl border-l border-t bg-card p-5 @lg:p-7"
                style={{ gap: 'var(--spacing-section)' }}
            >
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <h3 className="text-2xl font-semibold tracking-[-0.03em]">{tab}</h3>
                        <p className="text-sm text-muted-foreground">Seven days, and what needs you today.</p>
                    </div>
                    <Button>
                        <Plus className="draw-line" />
                        New order
                    </Button>
                </div>

                <StatGroup>
                    <Stat label="Orders" value="3,820" />
                    <Stat label="Taken" value="$41,206" />
                    <Stat label="Waiting" value={3} tone="amber" />
                </StatGroup>

                <div className="grid gap-[var(--spacing-section)] @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <AreaChart
                        data={VISITS}
                        index="day"
                        series={['Orders', 'New customers']}
                        height={190}
                        title="Orders and new customers this week"
                    />
                    <form
                        onSubmit={(event) => event.preventDefault()}
                        className="flex flex-col rounded-lg border bg-card shadow-sm"
                        style={{ padding: 'var(--spacing-card)', gap: 'calc(var(--spacing-element) * 2)' }}
                    >
                        <Field>
                            <FieldLabel htmlFor={`${id}-note`}>Note on the door</FieldLabel>
                            <Input id={`${id}-note`} defaultValue="Back at three" />
                        </Field>
                        <div className="flex items-center justify-between gap-3">
                            <FieldLabel htmlFor={`${id}-open`}>Open for orders</FieldLabel>
                            <Switch id={`${id}-open`} checked={open} onCheckedChange={setOpen} />
                        </div>
                        <Button type="submit" variant="outline">
                            Save the note
                        </Button>
                    </form>
                </div>

                <div className="overflow-hidden rounded-xl border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Customer</TableHead>
                                <TableHead>State</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {ORDERS.map((order) => (
                                <TableRow key={order.who} interactive>
                                    <TableCell>
                                        <span className="block font-medium">{order.who}</span>
                                        <span className="block text-xs text-muted-foreground">{order.what}</span>
                                    </TableCell>
                                    <TableCell>
                                        <StatusChip tone={order.tone}>{order.state}</StatusChip>
                                    </TableCell>
                                    <TableCell className="text-right font-mono text-[0.8125rem]">
                                        {order.total}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </div>
        </>
    );
}

function PageScene({ brand, scheme }: { brand: PreviewBrand; scheme: Scheme }) {
    return (
        <div className="flex flex-1 flex-col bg-card">
            <div className="flex h-14 items-center justify-between gap-4 px-5 @lg:px-9">
                <BrandLine brand={brand} scheme={scheme} />
                <Button size="sm">Order</Button>
            </div>
            <div
                className="flex flex-col px-5 pb-12 pt-10 @lg:px-9 @lg:pt-14"
                style={{ gap: 'calc(var(--spacing-section) * 1.5)' }}
            >
                <div className="flex max-w-[34rem] flex-col gap-5">
                    <h2 className="text-4xl font-semibold leading-[1.05] tracking-[-0.045em] @lg:text-5xl">
                        {brand.tagline || 'Bread that was dough this morning'}
                    </h2>
                    <p className="text-base leading-relaxed text-muted-foreground">
                        Order before nine and it is at your door by noon. Everything is mixed, shaped and baked in one
                        room, by people whose names are on the bag.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <Button size="lg">See what is baking</Button>
                        <Button size="lg" variant="outline">
                            Visit us
                        </Button>
                    </div>
                    <p className="text-2xl text-primary" style={{ fontFamily: 'var(--font-handwriting)' }}>
                        Still warm, most days
                    </p>
                </div>
                <div className="grid gap-x-8 gap-y-6 @md:grid-cols-3">
                    {[
                        ['Sourdough', 'Two days in the making, twenty minutes in the oven.'],
                        ['Rye', 'Dark, close and good for a week in a cloth.'],
                        ['Buns', 'Cardamom on Fridays. They go before eleven.'],
                    ].map(([title, text]) => (
                        <div key={title} className="flex flex-col gap-1.5 border-t border-input pt-3">
                            <h3 className="font-semibold tracking-[-0.02em]">{title}</h3>
                            <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
                        </div>
                    ))}
                </div>
                <p className="border-t pt-5 text-sm leading-relaxed text-subtle-foreground">
                    We answer the phone until six. For a big order, write to{' '}
                    <span
                        className="font-medium text-accent-foreground underline underline-offset-[3px]"
                        style={{ cursor: 'var(--cursor-pointer, pointer)' }}
                    >
                        the kitchen
                    </span>{' '}
                    a day ahead and quote <code className="font-mono text-[0.8125rem]">ORDER-2041</code>.
                </p>
            </div>
        </div>
    );
}

/** The same button, held still in each of its states, so a hover colour can be judged without hovering. */
const HELD: Array<{ label: string; className?: string; disabled?: boolean; loading?: boolean }> = [
    { label: 'At rest' },
    { label: 'Hovered', className: 'border-primary-hover bg-primary-hover' },
    { label: 'Pressed', className: 'border-primary-active bg-primary-active' },
    {
        label: 'Focused',
        className:
            '[outline:var(--focus-ring-width,2px)_solid_var(--focus-ring-color,hsl(var(--ring)))] [outline-offset:var(--focus-ring-offset,2px)]',
    },
    { label: 'Working', loading: true },
    { label: 'Disabled', disabled: true },
];

function Part({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
    return (
        <section className="grid gap-x-6 gap-y-3 border-t pt-4 @xl:grid-cols-[7rem_minmax(0,1fr)]">
            <h3 className="text-sm font-semibold tracking-[-0.01em]">{title}</h3>
            <div className={cn('flex min-w-0 flex-wrap items-center gap-3', className)}>{children}</div>
        </section>
    );
}

function PartsScene() {
    const [view, setView] = useState('week');
    const id = useId();
    return (
        <div className="flex flex-1 flex-col gap-6 bg-card p-5 @lg:p-7">
            <Part title="Main button" className="gap-x-3 gap-y-4">
                {HELD.map(({ label, ...state }) => (
                    <span key={label} className="flex flex-col items-center gap-1.5">
                        <Button {...state}>Save</Button>
                        <span className="text-xs text-muted-foreground">{label}</span>
                    </span>
                ))}
            </Part>
            <Part title="Other buttons">
                <Button variant="outline">Outline</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Delete</Button>
                <Button variant="outline" size="icon" aria-label="Copy">
                    <Copy className="draw-line" />
                </Button>
            </Part>
            <Part title="Fields" className="grid items-start gap-4 @sm:grid-cols-2">
                <Field>
                    <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
                    <Input id={`${id}-name`} placeholder="Isaac Newton" />
                    <FieldDescription>As it goes on the bag.</FieldDescription>
                </Field>
                <Field data-invalid>
                    <FieldLabel htmlFor={`${id}-mail`}>Email</FieldLabel>
                    <Input id={`${id}-mail`} defaultValue="asha@" aria-invalid />
                    <FieldError>Add the part after the @.</FieldError>
                </Field>
                <label className="flex items-center gap-2.5 text-sm">
                    <Checkbox defaultChecked />
                    Ring the bell
                </label>
                <Slider defaultValue={[60]} aria-label="How brown" />
            </Part>
            <Part title="Choices">
                <Tabs value={view} onValueChange={setView}>
                    <TabsList variant="segmented">
                        <TabsTrigger value="day">Day</TabsTrigger>
                        <TabsTrigger value="week">Week</TabsTrigger>
                        <TabsTrigger value="month">Month</TabsTrigger>
                    </TabsList>
                </Tabs>
                <Switch defaultChecked aria-label="On" />
                <Switch aria-label="Off" />
                <Progress value={62} aria-label="Packed" className="w-32" />
            </Part>
            <Part title="States">
                <StatusChip tone="green">Paid</StatusChip>
                <StatusChip tone="blue">Baking</StatusChip>
                <StatusChip tone="amber">Waiting</StatusChip>
                <StatusChip tone="red">Refused</StatusChip>
                <StatusChip tone="smoke">Closed</StatusChip>
                <StatusChip tone="brand">New</StatusChip>
            </Part>
            <Part title="Height" className="grid grid-cols-3 gap-4 @md:grid-cols-5">
                {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((step) => (
                    <span
                        key={step}
                        className="flex h-14 items-end rounded-lg border bg-card px-2.5 pb-1.5 font-mono text-xs text-muted-foreground"
                        style={{ boxShadow: `var(--shadow-${step})` }}
                    >
                        {step}
                    </span>
                ))}
            </Part>
            <Part title="Open menu">
                <div className="w-48 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg">
                    {[
                        { icon: Pencil, label: 'Rename', held: true },
                        { icon: Check, label: 'Mark as done' },
                    ].map(({ icon: Icon, label, held }) => (
                        <button
                            key={label}
                            type="button"
                            className={cn(
                                'flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left hover:bg-muted',
                                held && 'bg-muted',
                            )}
                        >
                            <Icon className="draw-line size-4 text-muted-foreground" />
                            {label}
                        </button>
                    ))}
                    <span className="my-1 block h-px bg-border" />
                    <button
                        type="button"
                        className="flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-destructive-text hover:bg-destructive-soft"
                    >
                        <Trash2 className="draw-line size-4" />
                        Delete
                    </button>
                </div>
            </Part>
        </div>
    );
}

/** Comes in on the entrance curve, waits, and leaves on the exit curve: the two easings on the thing that uses both. */
function PlayedToast() {
    return (
        <div className="pointer-events-none sticky top-4 z-10 flex h-0 items-start justify-center px-5">
            <style>{`@keyframes kit-toast-in{from{opacity:0;transform:translateY(-140%)}}@keyframes kit-toast-out{to{opacity:0;transform:translateY(-60%)}}`}</style>
            <span
                className="flex items-center gap-2.5 rounded-lg bg-foreground px-4 py-3 text-sm font-medium text-background shadow-lg"
                style={{
                    animation:
                        'kit-toast-in var(--duration-normal) var(--ease-enter) both, kit-toast-out var(--duration-normal) var(--ease-exit) 1.8s forwards',
                }}
            >
                <Check className="size-4" />
                The note is on the door
            </span>
        </div>
    );
}
