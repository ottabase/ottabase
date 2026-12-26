import { Avatar, AvatarFallback, Button, cn, FieldLabel, Input, RollingNumber, Stat, StatGroup } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Check, Fingerprint, RotateCcw } from 'lucide-react';
import {
    lazy,
    Suspense,
    useCallback,
    useEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactNode,
} from 'react';
import { SampleTag } from './SampleTag';

// The chart comes with the moment that needs it
const EarningsChart = lazy(() => import('./EarningsChart'));

interface Moment {
    /** Under the line: a word, so five of them fit on a phone. */
    word: string;
    title: string;
    text: string;
    packages: string[];
    see: { to: string; label: string };
    scene: () => ReactNode;
}

const MOMENTS: Moment[] = [
    {
        word: 'Sign in',
        title: 'Michelangelo signs in.',
        text: 'With a passkey, a password, his Google account or a link by mail. The session knows which studio he is in, and you can end it from the server.',
        packages: ['auth', 'rbac'],
        see: { to: '/demo/auth', label: 'Try the sign-in' },
        scene: SignIn,
    },
    {
        word: 'Invoice',
        title: 'He bills the Pope.',
        text: 'The form, its checks and the rule for who may read the row come from one class. Nobody wrote an endpoint for it.',
        packages: ['ottaorm', 'forms'],
        see: { to: '/demo/ottaorm', label: 'Save a record' },
        scene: WriteInvoice,
    },
    {
        word: 'Sent',
        title: 'The invoice goes out.',
        text: 'Saving does not wait for the mail. A job sends it and tries again when the mail service is down. On your own machine you read every letter before anyone gets one.',
        packages: ['queue', 'email'],
        see: { to: '/demo/cloudflare/queues', label: 'Send a job' },
        scene: Sent,
    },
    {
        word: 'Paid',
        title: 'Rome pays.',
        text: 'Somebody marks it paid, the count goes up and the chart takes a step, in the studio’s own colours. Repaint this page above and look again.',
        packages: ['charts', 'brand-engine'],
        see: { to: '/demo/charts', label: 'Play with the charts' },
        scene: Paid,
    },
    {
        word: 'Record',
        title: 'And it is on record.',
        text: 'Who did what, when and from where, for the people who run the studio to look up. What was refused is there too: Raphael wanted a look.',
        packages: ['audit'],
        see: { to: '/docs/packages/audit', label: 'Read about the audit log' },
        scene: OnRecord,
    },
];

/* ---------------------------------------------------------------- the line */

const HEIGHT = 64;
const BASE = 54;
/** How far apart the feet of one loop stand. */
const LOOP_WIDTH = 31;
/** One loop, from its foot on the left to its foot on the right. */
const LOOP = 'c21 0 33-12 33-24s-8-20-18-20-18 8-18 20 12 24 33 24';

const prefersStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** The line up to the end of loop `stop`, or all of it. */
function linePath(width: number, stop?: number): string {
    const column = width / MOMENTS.length;
    let path = `M0 ${BASE}`;
    for (let i = 0; i <= (stop ?? MOMENTS.length - 1); i++) path += `H${(i + 0.5) * column - 15}${LOOP}`;
    return stop === undefined ? `${path}H${width}` : path;
}

/**
 * One invoice, followed through the app. The line runs through five moments, a loop at each. A ball sits on it: drag it,
 * press a moment, step with the two buttons or swipe the scene, and it rolls there, round every loop on its way.
 */
export function OneInvoice() {
    const [step, setStep] = useState(0);
    const [forward, setForward] = useState(true);
    const [width, setWidth] = useState(0);
    const track = useRef<HTMLDivElement>(null);
    const line = useRef<SVGPathElement>(null);
    const done = useRef<SVGPathElement>(null);
    const ball = useRef<SVGCircleElement>(null);
    /** Where the ball is and where it rests at each loop, as lengths along the line. */
    const at = useRef(0);
    const ends = useRef<number[]>([]);
    /** How much longer the way round a loop is than the way past it. */
    const detour = useRef(0);
    const frame = useRef(0);
    const seen = useRef(false);
    /** Where the finger went down, while it is down, and whether it has pulled since. */
    const press = useRef<{ x: number; pulled: boolean } | null>(null);
    /** The place a pulled ball is on its way to. */
    const aim = useRef<number | null>(null);

    const place = useCallback((length: number) => {
        const path = line.current;
        if (!path || !ball.current || !done.current) return;
        at.current = length;
        const point = path.getPointAtLength(length);
        ball.current.setAttribute('cx', String(point.x));
        ball.current.setAttribute('cy', String(point.y));
        done.current.style.strokeDasharray = `${length} 99999`;
    }, []);

    const roll = useCallback(
        (to: number) => {
            cancelAnimationFrame(frame.current);
            aim.current = null;
            const from = at.current;
            const way = to - from;
            if (!way || prefersStill()) return place(to);
            const duration = Math.min(1100, 420 + Math.abs(way) * 1.1);
            const start = performance.now();
            const tick = (now: number) => {
                const t = Math.min(1, (now - start) / duration);
                place(from + way * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2));
                if (t < 1) frame.current = requestAnimationFrame(tick);
            };
            frame.current = requestAnimationFrame(tick);
        },
        [place],
    );
    /** After the finger, a little softly: a fast pull still goes round every loop on the way. */
    const follow = (to: number) => {
        if (prefersStill()) return place(to);
        const already = aim.current !== null;
        aim.current = to;
        if (already) return;
        cancelAnimationFrame(frame.current);
        const tick = () => {
            if (aim.current === null) return;
            const gap = aim.current - at.current;
            place(Math.abs(gap) < 0.5 ? aim.current : at.current + gap * 0.4);
            if (Math.abs(gap) < 0.5) aim.current = null;
            else frame.current = requestAnimationFrame(tick);
        };
        frame.current = requestAnimationFrame(tick);
    };
    useEffect(() => () => cancelAnimationFrame(frame.current), []);

    // The line is as wide as its box
    useEffect(() => {
        const box = track.current;
        if (!box || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
        observer.observe(box);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        const path = line.current;
        if (!width || !path?.getTotalLength) return;
        const ruler = path.cloneNode() as SVGPathElement;
        ruler.setAttribute('d', `M0 0${LOOP}`);
        detour.current = ruler.getTotalLength() - LOOP_WIDTH;
        ends.current = MOMENTS.map((_, index) => {
            ruler.setAttribute('d', linePath(width, index));
            // Back from the loop's far foot to where it crosses itself, over the middle of the word
            let length = ruler.getTotalLength();
            const middle = ((index + 0.5) * width) / MOMENTS.length;
            while (ruler.getPointAtLength(length).x > middle + 0.5) length -= 0.5;
            return length;
        });
        cancelAnimationFrame(frame.current);
        aim.current = null;
        place(seen.current ? ends.current[stepNow.current] : 0);
    }, [width, place]);

    // The first time it comes into view the ball rolls in from the edge, which shows that it can
    const stepNow = useRef(step);
    stepNow.current = step;
    useEffect(() => {
        const box = track.current;
        if (!box || !width || seen.current || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                seen.current = true;
                roll(ends.current[stepNow.current]);
                observer.disconnect();
            },
            { threshold: 1, rootMargin: '0px 0px -15% 0px' },
        );
        observer.observe(box);
        return () => observer.disconnect();
    }, [width, roll]);

    const show = (next: number) => {
        if (next === stepNow.current) return;
        setForward(next > stepNow.current);
        setStep(next);
    };
    const go = (next: number) => {
        seen.current = true;
        show(next);
        if (ends.current.length) roll(ends.current[next]);
    };

    const columnAt = (x: number) => Math.min(MOMENTS.length - 1, Math.max(0, Math.floor((x / width) * MOMENTS.length)));
    const across = (event: PointerEvent) =>
        Math.min(width, Math.max(0, event.clientX - track.current!.getBoundingClientRect().left));

    /** The ball under the finger: beside it on the level, once round while it passes a loop. The nearest loop shows. */
    const drag = (event: PointerEvent) => {
        const x = across(event);
        const next = columnAt(x);
        const column = width / MOMENTS.length;
        const reach = Math.min(34, column * 0.35);
        const round = Math.min(1, Math.max(0, (x - (next + 0.5) * column + reach) / (2 * reach)));
        follow(x + (next + round) * detour.current);
        show(next);
    };

    // A finger pulls the scene a little way with it; far enough, and the next one comes from that side
    const scene = useRef<HTMLDivElement>(null);
    const swipe = useRef<{ x: number; y: number } | null>(null);
    const pull = (x: number) => {
        if (scene.current) scene.current.style.translate = x ? `${x * 0.35}px` : '';
    };

    const tabs = useRef<(HTMLButtonElement | null)[]>([]);
    const onKeyDown = (event: KeyboardEvent) => {
        const last = MOMENTS.length - 1;
        const next = { ArrowRight: step + 1, ArrowLeft: step - 1, Home: 0, End: last }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const to = Math.min(last, Math.max(0, next));
        go(to);
        tabs.current[to]?.focus();
    };

    const moment = MOMENTS[step];
    const Scene = moment.scene;
    const last = step === MOMENTS.length - 1;
    return (
        <div className="flex flex-col overflow-hidden rounded-[1.75rem] border bg-card shadow-lg">
            <div className="px-2 pt-8 sm:px-6 lg:px-8 lg:pt-10">
                <div
                    ref={track}
                    className="relative cursor-grab touch-pan-y select-none active:cursor-grabbing"
                    onPointerDown={(event) => {
                        if (event.button !== 0 || !ends.current.length) return;
                        press.current = { x: event.clientX, pulled: false };
                        event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                        if (!press.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                        // A press trembles; a few pixels from where it began it is a pull
                        press.current.pulled ||= Math.abs(event.clientX - press.current.x) > 4;
                        if (!press.current.pulled) return;
                        seen.current = true;
                        drag(event);
                    }}
                    onPointerUp={(event) => {
                        // Only what began on the line: not a right click, nor a press that ends here by chance
                        if (!press.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                        press.current = null;
                        go(columnAt(across(event)));
                    }}
                    onPointerCancel={() => {
                        if (!press.current) return;
                        press.current = null;
                        if (ends.current.length) roll(ends.current[stepNow.current]);
                    }}
                >
                    <svg
                        aria-hidden="true"
                        className="block w-full overflow-visible"
                        height={HEIGHT}
                        fill="none"
                        strokeWidth={3}
                        strokeLinecap="round"
                    >
                        {width > 0 && (
                            <>
                                <path ref={line} d={linePath(width)} className="stroke-input" />
                                <path
                                    ref={done}
                                    d={linePath(width)}
                                    className="stroke-primary"
                                    style={{ strokeDasharray: '0 99999' }}
                                />
                                <circle
                                    ref={ball}
                                    cy={BASE}
                                    r={8}
                                    strokeWidth={4}
                                    className="fill-primary stroke-card drop-shadow-md"
                                />
                            </>
                        )}
                    </svg>
                    <div
                        role="tablist"
                        aria-label="One invoice, moment by moment"
                        className="grid grid-cols-5"
                        onKeyDown={onKeyDown}
                    >
                        {MOMENTS.map(({ word }, index) => (
                            <button
                                key={word}
                                ref={(node) => {
                                    tabs.current[index] = node;
                                }}
                                type="button"
                                role="tab"
                                id={`moment-${index}`}
                                aria-controls="moment"
                                aria-selected={index === step}
                                tabIndex={index === step ? 0 : -1}
                                // A click by keyboard or a screen reader; a pointer's press is read by the line
                                onClick={(event) => event.detail === 0 && go(index)}
                                className="rounded-md pb-4 pt-3 text-[0.8125rem] font-medium text-muted-foreground transition duration-fast ease-theme hover:text-foreground focus-visible:-outline-offset-2 aria-selected:text-foreground sm:text-sm"
                            >
                                {word}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div
                role="tabpanel"
                id="moment"
                aria-labelledby={`moment-${step}`}
                className="grid gap-x-12 gap-y-8 border-t px-6 pb-6 pt-8 sm:px-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:px-14 lg:py-10"
            >
                <div className="flex min-h-[21rem] flex-col items-start justify-between gap-6 sm:min-h-[18rem] lg:min-h-0">
                    <div
                        key={step}
                        className={cn(
                            'flex flex-col items-start gap-4 duration-slow ease-theme animate-in fade-in-0',
                            forward ? 'slide-in-from-right-4' : 'slide-in-from-left-4',
                        )}
                    >
                        <h3 className="text-2xl font-semibold leading-tight tracking-[-0.04em] sm:text-3xl">
                            {moment.title}
                        </h3>
                        <p className="leading-relaxed text-muted-foreground">{moment.text}</p>
                        <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.8125rem]">
                            {moment.packages.map((name) => (
                                <Link
                                    key={name}
                                    to="/docs/$"
                                    params={{ _splat: `packages/${name}` }}
                                    className="text-accent-foreground underline decoration-accent-line decoration-[1.5px] underline-offset-4 transition duration-fast ease-theme hover:decoration-current"
                                >
                                    @ottabase/{name}
                                </Link>
                            ))}
                        </p>
                        <Button asChild variant="outline" className="mt-2">
                            <Link to={moment.see.to as never}>{moment.see.label}</Link>
                        </Button>
                    </div>
                    {/* In one place whatever the words above, right over the scene on a phone: press, press, press */}
                    <div className="flex w-full items-center gap-2">
                        <Button
                            variant="outline"
                            size="icon"
                            className="size-11 rounded-full aria-disabled:cursor-default aria-disabled:opacity-45"
                            aria-label={step ? `Back to ${MOMENTS[step - 1].word}` : 'Back'}
                            // Not `disabled`: the button that brought you here keeps the keyboard
                            aria-disabled={step === 0}
                            onClick={() => step > 0 && go(step - 1)}
                        >
                            <ArrowLeft className="draw-line" />
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="size-11 rounded-full"
                            aria-label={last ? 'Start again' : `On to ${MOMENTS[step + 1].word}`}
                            onClick={() => go(last ? 0 : step + 1)}
                        >
                            {last ? <RotateCcw className="draw-line" /> : <ArrowRight className="draw-line" />}
                        </Button>
                        <span className="ml-2 text-sm tabular-nums text-muted-foreground">
                            {step + 1} of {MOMENTS.length}
                        </span>
                    </div>
                </div>
                <div
                    className="relative touch-pan-y"
                    onPointerDown={(event) => {
                        if (event.pointerType === 'mouse') return;
                        swipe.current = { x: event.clientX, y: event.clientY };
                    }}
                    onPointerMove={(event) => swipe.current && pull(event.clientX - swipe.current.x)}
                    onPointerUp={(event) => {
                        if (!swipe.current) return;
                        const [x, y] = [event.clientX - swipe.current.x, event.clientY - swipe.current.y];
                        swipe.current = null;
                        pull(0);
                        const to = step + (x < 0 ? 1 : -1);
                        if (Math.abs(x) > 48 && Math.abs(x) > Math.abs(y) && MOMENTS[to]) go(to);
                    }}
                    onPointerCancel={() => {
                        swipe.current = null;
                        pull(0);
                    }}
                >
                    <SampleTag />
                    {/* A picture made of the real pieces: the words beside it say what it shows */}
                    <div
                        aria-hidden="true"
                        inert
                        className="flex h-[25rem] items-center justify-center overflow-hidden rounded-xl bg-background p-3 sm:h-[26rem] sm:p-8"
                    >
                        <div ref={scene} className="w-full max-w-[33rem]">
                            <div
                                key={step}
                                className={cn(
                                    'duration-slow ease-theme animate-in fade-in-0',
                                    forward ? 'slide-in-from-right-10' : 'slide-in-from-left-10',
                                )}
                            >
                                <Scene />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

/* -------------------------------------------------------------- the scenes */

const SHEET = 'rounded-xl border bg-card shadow-md';

/** True a moment after the scene has come in, for the one thing that happens in it. */
function useThen(after = 620): boolean {
    const [then, setThen] = useState(false);
    useEffect(() => {
        const timer = window.setTimeout(() => setThen(true), after);
        return () => window.clearTimeout(timer);
    }, [after]);
    return then;
}

function SignIn() {
    const then = useThen(950);
    return (
        <div className={cn(SHEET, 'mx-auto flex max-w-[20rem] flex-col items-center gap-5 px-7 py-9 text-center')}>
            <span
                className={cn(
                    'flex size-20 items-center justify-center rounded-full transition duration-slow ease-theme',
                    then ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground',
                )}
            >
                {then ? (
                    <Check className="draw-in size-9 [stroke-width:2.5]" />
                ) : (
                    <Fingerprint className="draw-in size-10 [stroke-width:1.5]" />
                )}
            </span>
            <div>
                <p className="font-heading text-xl font-semibold tracking-[-0.03em]">
                    {then ? 'Hello, Michelangelo' : 'Your app'}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                    {then ? 'Signed in at Studio Buonarroti' : 'michelangelo@example.com'}
                </p>
            </div>
            <Button className="w-full">{then ? 'See the invoices' : 'Sign in with a passkey'}</Button>
        </div>
    );
}

/** Three thousand in all, some twenty-five of it for colours: so he told Condivi. The neck is in a poem of his. */
const LINES = [
    ['One ceiling', '4 years', 2975],
    ['Paint', '', 25],
    ['Stiff neck', '4 years', 0],
] as const;
const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;

function WriteInvoice() {
    const then = useThen();
    return (
        <div className={cn(SHEET, 'flex flex-col gap-5 p-4 sm:p-6')}>
            <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3 sm:gap-4">
                <div className="flex flex-col gap-2">
                    <FieldLabel>Bill to</FieldLabel>
                    <Input defaultValue="Pope Julius II" />
                </div>
                <div className="flex flex-col gap-2">
                    <FieldLabel>Due</FieldLabel>
                    <Input defaultValue="1 Nov" />
                </div>
            </div>
            <ul className="divide-y border-y text-sm">
                {LINES.map(([what, detail, price], index) => (
                    <li key={what} className="h-11">
                        {(then || index === 0) && (
                            <div
                                className="home-row flex h-full items-center gap-4"
                                style={{ animationDelay: `${Math.max(0, index - 1) * 160}ms` }}
                            >
                                <span className="min-w-0 flex-1 truncate font-medium">{what}</span>
                                <span className="text-muted-foreground">{detail}</span>
                                <span className="w-14 text-right tabular-nums">{dollars(price)}</span>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
            <div className="flex items-center justify-between gap-4">
                <span className="font-heading text-2xl font-semibold tracking-[-0.03em]">
                    <RollingNumber value={dollars(then ? 3000 : 2975)} />
                </span>
                <Button>Send the invoice</Button>
            </div>
        </div>
    );
}

function Sent() {
    const then = useThen(700);
    return (
        <div className="flex h-[26rem] flex-col gap-4 pt-8">
            <div className={cn(SHEET, 'flex items-center gap-4 px-5 py-3.5 text-sm')}>
                <span className="font-mono text-[0.8125rem]">email:invoice</span>
                <span className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <span
                        className={cn(
                            'absolute inset-0 origin-left rounded-full bg-primary transition-transform duration-500 ease-theme',
                            then ? 'scale-x-100' : 'scale-x-0',
                        )}
                    />
                </span>
                <span className="w-16 text-right tabular-nums text-muted-foreground">
                    {then ? 'in 0.4 s' : 'queued'}
                </span>
            </div>
            <div
                className={cn(
                    SHEET,
                    'mx-3 flex flex-1 flex-col gap-4 rounded-b-none border-b-0 px-7 pt-6 transition duration-500 ease-theme sm:mx-8',
                    then ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0',
                )}
            >
                <p className="text-xs text-muted-foreground">Studio Buonarroti, to julius@example.com</p>
                <p className="font-heading text-2xl font-semibold tracking-[-0.035em]">Please look up</p>
                {/* Condivi again: the Pope kept asking when it would be done, and "When I can" was the answer he got */}
                <p className="text-sm leading-relaxed text-subtle-foreground">
                    You asked when, I said when I can. The ceiling is done.
                </p>
                <dl className="flex flex-col gap-1.5 border-t pt-4 text-sm">
                    {LINES.map(([what, detail, price]) => (
                        <div key={what} className="flex justify-between gap-4">
                            <dt className="text-muted-foreground">{detail ? `${what}, ${detail}` : what}</dt>
                            <dd className="tabular-nums">{dollars(price)}</dd>
                        </div>
                    ))}
                    <div className="flex justify-between gap-4 font-semibold">
                        <dt>Invoice 1512</dt>
                        <dd className="tabular-nums">{dollars(3000)}</dd>
                    </div>
                </dl>
            </div>
        </div>
    );
}

function Paid() {
    const then = useThen();
    return (
        <div className="flex flex-col gap-4">
            <StatGroup className="grid-cols-2">
                <Stat label="Invoices paid" value={then ? 5 : 4} />
                <Stat label="Earned" value={dollars(then ? 4950 : 1950)} />
            </StatGroup>
            <div className={cn(SHEET, 'p-4 sm:p-5')}>
                <Suspense fallback={<div className="h-[170px]" />}>
                    <EarningsChart latest={then} />
                </Suspense>
                <p className="mt-2 text-xs text-muted-foreground">
                    Real amounts, from his contracts and his biographer. Ducats, back then.
                </p>
            </div>
        </div>
    );
}

/** The minute, then who and what. All of these are rows the app writes by itself, the refusal too. */
const RECORD = [
    [41, 'MB', 'Michelangelo', 'signed in'],
    [43, 'MB', 'Michelangelo', 'sent invoice 1512'],
    [52, 'RS', 'Raphael', 'tried to invite himself. Refused.'],
    [58, 'LP', 'Luca Pacioli', 'marked it paid'],
] as const;
const REFUSED = 2;

function OnRecord() {
    return (
        <div className={cn(SHEET, 'px-4 pb-4 pt-6 sm:px-6')}>
            <svg viewBox="0 0 400 34" className="block w-full overflow-visible" fill="none">
                <path d="M0 32H400" className="stroke-input" strokeWidth={1.5} />
                {RECORD.map(([minute], index) => (
                    <path
                        key={minute}
                        d={`M${(minute - 40) * 20} 31V12`}
                        strokeWidth={2.5}
                        className={cn('home-tick', index === REFUSED ? 'stroke-destructive' : 'stroke-foreground')}
                        style={{ animationDelay: `${300 + index * 110}ms` }}
                    />
                ))}
            </svg>
            <ul className="mt-3 flex flex-col text-sm">
                {RECORD.map(([minute, initials, who, what], index) => (
                    <li
                        key={minute}
                        className="home-row flex min-h-12 items-center gap-3.5 py-1"
                        style={{ animationDelay: `${300 + index * 110}ms` }}
                    >
                        <span className="w-10 shrink-0 tabular-nums text-muted-foreground">9:{minute}</span>
                        <Avatar className="size-7">
                            <AvatarFallback className="text-[0.625rem]">{initials}</AvatarFallback>
                        </Avatar>
                        <span className="flex min-w-0 flex-col leading-snug sm:flex-row sm:gap-1">
                            <span className="font-medium">{who}</span>{' '}
                            <span className={index === REFUSED ? 'text-destructive' : 'text-muted-foreground'}>
                                {what}
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
