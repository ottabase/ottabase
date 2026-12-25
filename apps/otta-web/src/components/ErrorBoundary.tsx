import { Component, type ReactNode } from 'react';
import { isApiError, type ApiError } from '@ottabase/api';
import { Button, LoadFailed } from '@ottabase/ui';
import { isReportable, reportProblem } from '@/lib/report-problem';
import { BrokenPage } from './BrokenPage';

interface ErrorBoundaryProps {
    children: ReactNode;
    /** Custom fallback component */
    fallback?: ReactNode;
    /** Called when an error is caught */
    onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
    /** Whether to show detailed error info (default: true in dev) */
    showDetails?: boolean;
}

interface ErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
    errorInfo: React.ErrorInfo | null;
}

/**
 * Error boundary component that catches JavaScript errors anywhere in the child
 * component tree, logs those errors, and displays a fallback UI.
 *
 * @example
 * ```tsx
 * <ErrorBoundary onError={(error) => logToService(error)}>
 *   <App />
 * </ErrorBoundary>
 * ```
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps) {
        super(props);
        this.state = {
            hasError: false,
            error: null,
            errorInfo: null,
        };
    }

    static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        this.setState({ errorInfo });
        this.props.onError?.(error, errorInfo);

        // Log to console in development
        if (process.env.NODE_ENV === 'development') {
            console.error('ErrorBoundary caught an error:', error, errorInfo);
        }
    }

    handleReset = () => {
        this.setState({
            hasError: false,
            error: null,
            errorInfo: null,
        });
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }

            return (
                <BrokenPage error={this.state.error} onRetry={this.handleReset} showDetails={this.props.showDetails} />
            );
        }

        return this.props.children;
    }
}

/**
 * API-specific error display component.
 * Use this to display API errors in a consistent format.
 *
 * @example
 * ```tsx
 * {error && <ApiErrorDisplay error={error} onRetry={() => refetch()} />}
 * ```
 */
export function ApiErrorDisplay({
    what = 'This',
    error,
    onRetry,
    level,
    className,
}: {
    /** What is missing, as the start of a sentence: "The users". */
    what?: string;
    error: ApiError | Error | unknown;
    onRetry?: () => void;
    /** 1 when it stands in for the whole page, so the page still has a heading. */
    level?: 1 | 2 | 3;
    className?: string;
}) {
    const apiError = isApiError(error) ? error : null;
    const reason = apiError?.isUnauthorized()
        ? 'Sign in to see it.'
        : apiError?.isForbidden()
          ? 'You may not see it. Check which organization you are working in, and your role there.'
          : apiError?.message || (error instanceof Error ? error.message : 'The server gave no reason.');
    const more = apiError?.messages?.slice(1) ?? [];
    const fields = Object.entries(apiError?.fieldErrors ?? {});
    const reportable = isReportable(error);

    return (
        <LoadFailed what={what} reason={reason} onRetry={onRetry} level={level} className={className}>
            {apiError?.details && <p>{apiError.details}</p>}
            {apiError?.hint && <p className="font-mono text-[0.8125rem]">{apiError.hint}</p>}
            {more.map((message) => (
                <p key={message}>{message}</p>
            ))}
            {fields.map(([field, errors]) => (
                <p key={field}>
                    <span className="font-medium">{field}:</span> {errors.join(', ')}
                </p>
            ))}
            {reportable && (
                <Button
                    size="sm"
                    variant="link"
                    className="h-auto self-start p-0"
                    onClick={() => reportProblem(error, { newTab: true })}
                >
                    Report this problem
                </Button>
            )}
        </LoadFailed>
    );
}
