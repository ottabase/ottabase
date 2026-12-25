import { canReportProblem, reportProblem } from '@/lib/report-problem';
import { isApiError } from '@ottabase/api';
import { Button } from '@ottabase/ui';

/** A page that stopped while it was being drawn: what it said, and the ways on. */
export function BrokenPage({
    error,
    onRetry,
    showDetails = process.env.NODE_ENV === 'development',
}: {
    error: Error | null;
    onRetry: () => void;
    /** The stack trace, folded away (default: in development only). */
    showDetails?: boolean;
}) {
    const apiError = error && isApiError(error) ? error : null;
    return (
        <div
            role="alert"
            className="mx-auto flex min-h-[60vh] w-full max-w-3xl flex-col justify-center gap-9 px-4 py-16"
        >
            {/* The line, snapped: the not-found page's drawing with a break in it */}
            <svg
                aria-hidden="true"
                viewBox="0 0 640 90"
                className="app-mark w-full overflow-visible text-destructive"
                data-motion="draw"
                fill="none"
                stroke="currentColor"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path pathLength={1} d="M4 62H214C246 62 256 50 268 22" />
                <path pathLength={1} d="M636 62H372C342 62 332 70 322 84" />
            </svg>
            <div className="flex flex-col gap-3">
                <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">This page broke</h1>
                <p className="max-w-[60ch] leading-relaxed text-muted-foreground">
                    {apiError
                        ? apiError.message
                        : 'Something on it stopped working. Try again; if it breaks once more, reload the page.'}
                </p>
                {!apiError && error?.message && (
                    <p className="max-w-[60ch] break-words font-mono text-sm">{error.message}</p>
                )}
                {apiError?.details && <p className="max-w-[60ch] text-muted-foreground">{apiError.details}</p>}
                {apiError?.hint && <p className="font-mono text-sm">{apiError.hint}</p>}
                {apiError && apiError.messages.length > 1 && (
                    <ul className="list-inside list-disc text-muted-foreground">
                        {apiError.messages.map((msg, i) => (
                            <li key={i}>{msg}</li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="flex flex-wrap gap-3">
                <Button onClick={onRetry}>Try again</Button>
                <Button onClick={() => window.location.reload()} variant="outline">
                    Reload the page
                </Button>
                {canReportProblem() && (
                    <Button onClick={() => reportProblem(error)} variant="ghost">
                        Report this problem
                    </Button>
                )}
            </div>
            {showDetails && error && !apiError && (
                <details className="text-sm">
                    <summary className="w-fit cursor-pointer text-muted-foreground transition duration-fast ease-theme hover:text-foreground">
                        Technical details
                    </summary>
                    <pre
                        data-brand-scope="terminal"
                        className="mt-3 max-h-80 overflow-auto rounded-xl border bg-background p-4 font-mono text-xs leading-relaxed text-foreground"
                    >
                        {error.stack || error.message}
                    </pre>
                </details>
            )}
        </div>
    );
}
