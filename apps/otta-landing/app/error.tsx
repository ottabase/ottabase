'use client';

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
    return (
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-20 font-sans">
            <h1 className="text-balance font-heading text-4xl font-bold leading-[1.02] tracking-[-0.035em] sm:text-5xl">
                This page didn’t load
            </h1>
            <p className="mt-5 max-w-lg text-pretty text-lg leading-relaxed text-muted-foreground">
                The fault is on our side, not yours. Trying again usually works; if it does not, give it a few minutes.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                <button
                    type="button"
                    onClick={reset}
                    className={`min-h-12 rounded-lg bg-foreground px-6 font-semibold text-background transition-transform active:translate-y-px ${focus}`}
                >
                    Try again
                </button>
                {/* A full load, not a client navigation: the page's own code is what just failed. */}
                <a href="/" className={`font-semibold underline underline-offset-[6px] ${focus}`}>
                    Go to the home page
                </a>
            </div>
        </main>
    );
}
