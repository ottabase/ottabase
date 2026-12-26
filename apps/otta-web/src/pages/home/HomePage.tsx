// otta:begin demo
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Button, cn, CopyButton } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { OneClass } from './OneClass';
import { OneInvoice } from './OneInvoice';
import { OttabaseHero, type Paint } from './OttabaseHero';
import { PACKAGES, PackageLine } from './PackageLine';
import { PaintedCode } from './PaintedCode';

const COMMANDS = [
    ['git clone https://github.com/ottabase/ottabase.git && cd ottabase', 'The code is yours. Change any of it.'],
    ['pnpm install && pnpm build:pkg', 'Installs everything and builds the packages, once.'],
    ['pnpm env:secrets', 'Writes the local secrets. It never overwrites one you set.'],
    ['pnpm dev', 'Starts the site and its Worker, and opens it in your browser.'],
];

const QUESTIONS = [
    [
        'What does it run on?',
        'One Cloudflare account: Workers for code, D1 for data, R2 for files, KV for the cache, Queues for jobs. On your own machine Wrangler stands in for all of it, so there is no Docker and no account needed to start.',
    ],
    [
        'How are customers kept apart?',
        'A policy on each model says which rows an organization can reach. The app’s API applies it to every read and write, and a request with no known organization gets nothing back. In a route you write yourself, you name the organization.',
    ],
    [
        'Can each customer have their own look?',
        'Yes. A brand kit holds colours, type, logo and motion in the database, and applies to an app or a single route while it runs. The five paints at the top of this page are the small version.',
    ],
    [
        'What if I only need half of it?',
        'Take a package out with one command: its routes, pages, tasks and menu entries leave with it. Its tables stay until you drop them.',
    ],
];

export function HomePage() {
    // Picked in the hero; everything inside follows, because a paint is a set of token values (home.css)
    const [paint, setPaint] = useState<Paint>('leaf');

    return (
        <div data-paint={paint} className="flex flex-col gap-24 pb-10 md:gap-36">
            <OttabaseHero paint={paint} onPaint={setPaint} />

            <HomeSection
                title={'One invoice, all\u00a0the\u00a0way\u00a0through.'}
                lead="Say you build an app for invoices, and Michelangelo bills the Pope for a ceiling. Step through, or pull the ball along the line. What the app does at each step is there on the first day."
                wide
            >
                <OneInvoice />
            </HomeSection>

            <HomeSection
                title="Write the class. The app follows."
                lead="One app, two rival studios. An invoice is a table, a form, a rule and something you do to it, and in Ottabase they live together. Touch either side to find its other half."
            >
                <OneClass />
            </HomeSection>

            <HomeSection
                title={`${PACKAGES.length} packages, already introduced.`}
                lead="Most of a product is joining things up. Pick any package and follow the line to everything it already works with."
            >
                <PackageLine />
            </HomeSection>

            <HomeSection
                title="Running in four commands."
                lead="You need Node 24 and pnpm. The app starts on localhost:3003 and asks you to make the first account."
            >
                <ol
                    data-brand-scope="terminal"
                    className="divide-y overflow-hidden rounded-xl border bg-background text-foreground"
                >
                    {COMMANDS.map(([command, what]) => (
                        <li
                            key={command}
                            className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-5 py-4 transition duration-fast ease-theme hover:bg-muted sm:px-7 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"
                        >
                            <code className="overflow-x-auto whitespace-nowrap font-mono text-sm [font-variant-ligatures:none] sm:text-[0.9375rem]">
                                <PaintedCode code={command} language="shell" />
                            </code>
                            <span className="col-start-1 row-start-2 text-sm text-muted-foreground lg:col-start-2 lg:row-start-1">
                                {what}
                            </span>
                            <CopyButton
                                value={command}
                                className="col-start-2 row-span-2 row-start-1 lg:col-start-3 lg:row-span-1"
                            />
                        </li>
                    ))}
                </ol>
            </HomeSection>

            <section className="grid gap-x-16 gap-y-8 px-1 sm:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:px-14">
                <div className="flex flex-col items-start gap-6">
                    <h2 className="text-balance text-3xl font-semibold leading-[1.05] tracking-[-0.045em] sm:text-4xl">
                        Before you start
                    </h2>
                    <p className="max-w-[40ch] leading-relaxed text-muted-foreground">
                        The docs live in the app too, one page for each package, next to a demo you can break.
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <Button asChild size="lg">
                            <Link to="/docs/$" params={{ _splat: '' }}>
                                Read the docs
                            </Link>
                        </Button>
                        <Button asChild size="lg" variant="outline">
                            <Link to="/demo">Open the demos</Link>
                        </Button>
                    </div>
                </div>
                <Accordion type="single" collapsible defaultValue={QUESTIONS[0][0]}>
                    {QUESTIONS.map(([question, answer]) => (
                        <AccordionItem key={question} value={question}>
                            <AccordionTrigger className="text-base">{question}</AccordionTrigger>
                            <AccordionContent className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
                                {answer}
                            </AccordionContent>
                        </AccordionItem>
                    ))}
                </Accordion>
            </section>
        </div>
    );
}

/**
 * Starts on the hero's own text edge, so the page keeps one left line from top to bottom; the words about it stand at the
 * other end. `wide` lets what it holds run as far as the hero does.
 */
function HomeSection({
    title,
    lead,
    wide = false,
    children,
}: {
    title: string;
    lead: string;
    wide?: boolean;
    children: ReactNode;
}) {
    const inset = 'px-1 sm:px-10 lg:px-14';
    return (
        <section className={cn('flex flex-col gap-10', !wide && inset)}>
            <div
                className={cn(
                    'flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-16',
                    wide && inset,
                )}
            >
                <h2 className="max-w-[18ch] text-balance text-[clamp(2rem,4.6vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.05em]">
                    {title}
                </h2>
                <p className="max-w-[58ch] text-lg leading-relaxed text-muted-foreground lg:max-w-[27rem] lg:pb-1">
                    {lead}
                </p>
            </div>
            {children}
        </section>
    );
}
// otta:end demo
/* otta:unless demo
import { APP_META } from '@/ottabase/config';
import { Button } from '@ottabase/ui';
import { Link } from '@tanstack/react-router';

// The starter home page: replace it with your own. The admin is at /admin, your pages live in src/pages.
// (A block comment cannot nest here: this whole starter sits inside the unless-demo comment until stripped.)
export function HomePage() {
    return (
        <div className="mx-auto flex min-h-[60vh] w-full max-w-3xl flex-col justify-center px-4 py-16 sm:px-6">
            <h1 className="text-5xl font-semibold tracking-[-0.045em] sm:text-6xl">{APP_META.appName}</h1>
            <p className="mt-4 text-lg text-muted-foreground">{APP_META.tagline}</p>
            <div className="mt-8 flex gap-3">
                <Button asChild>
                    <Link to="/login">Sign in</Link>
                </Button>
                <Button asChild variant="outline">
                    <Link to="/register">Create an account</Link>
                </Button>
            </div>
        </div>
    );
}
otta:end demo */
