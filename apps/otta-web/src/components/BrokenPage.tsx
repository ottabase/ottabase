import { canReportProblem, reportProblem } from '@/lib/report-problem';
import { isApiError } from '@ottabase/api';
import { Button } from '@ottabase/ui';
import { NOTICE_ALONE, PageNotice } from './PageNotice';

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
    const said = apiError ? apiError.messages.length > 1 || apiError.details || apiError.hint : error?.message;
    return (
        <PageNotice
            role="alert"
            drawing="broken"
            title="This page broke"
            text={
                apiError
                    ? apiError.message
                    : 'Something on it stopped working. Try again; if it breaks once more, reload the page.'
            }
            more={
                said && (
                    <div className="-mt-4 flex max-w-[60ch] flex-col gap-3 leading-relaxed">
                        {!apiError && <p className="break-words font-mono text-sm">{error?.message}</p>}
                        {apiError?.details && <p className="text-muted-foreground">{apiError.details}</p>}
                        {apiError?.hint && <p className="font-mono text-sm">{apiError.hint}</p>}
                        {apiError && apiError.messages.length > 1 && (
                            <ul className="list-inside list-disc text-muted-foreground">
                                {apiError.messages.map((msg, i) => (
                                    <li key={i}>{msg}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                )
            }
            className={NOTICE_ALONE}
        >
            <Button onClick={onRetry}>Try again</Button>
            <Button onClick={() => window.location.reload()} variant="outline">
                Reload the page
            </Button>
            {canReportProblem() && (
                <Button onClick={() => reportProblem(error)} variant="ghost">
                    Report this problem
                </Button>
            )}
            {showDetails && error && !apiError && (
                <details className="mt-3 w-full text-sm">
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
        </PageNotice>
    );
}
