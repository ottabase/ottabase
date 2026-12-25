/** Shown until otta-web has created the landing tables and starter content in the shared D1. */
export function SetupNotice() {
    const steps = [
        {
            title: 'Start the web app and create the tables',
            body: 'The pages live in the database this site shares with otta-web, so otta-web makes the tables.',
            code: 'curl -X POST http://localhost:3004/api/ottaorm/init',
        },
        {
            title: 'Reload this page',
            body: 'A starter site takes its place, with real sections to write over.',
        },
        {
            title: 'Make it yours',
            body: 'Theme, pages and words are all in the admin of the web app, under Content.',
            code: '/admin/content/landing',
        },
    ];
    return (
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-20 font-sans">
            <h1 className="text-balance font-heading text-4xl font-bold leading-[1.02] tracking-[-0.035em] sm:text-5xl">
                Your landing site is waiting for its first page
            </h1>
            <p className="mt-5 text-lg text-muted-foreground">Three steps, a minute or two.</p>
            <ol className="mt-12">
                {steps.map((step, i) => (
                    // One line runs down through the steps and stops at the last.
                    <li
                        key={step.title}
                        className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-5 pb-10 last:pb-0 before:absolute before:bottom-0 before:left-4 before:top-8 before:w-px before:bg-border last:before:hidden"
                    >
                        <span
                            aria-hidden
                            className="grid h-8 w-8 place-items-center rounded-full border border-foreground text-sm font-semibold tabular-nums"
                        >
                            {i + 1}
                        </span>
                        <div className="min-w-0 pt-0.5">
                            <h2 className="text-lg font-semibold">{step.title}</h2>
                            <p className="mt-1 text-pretty leading-relaxed text-muted-foreground">{step.body}</p>
                            {step.code && (
                                <code className="mt-3 block overflow-x-auto rounded-lg bg-muted px-4 py-3 font-mono text-sm">
                                    {step.code}
                                </code>
                            )}
                        </div>
                    </li>
                ))}
            </ol>
        </main>
    );
}
