/**
 * BlogRenderer Error Boundary
 *
 * Catches errors in BlogRenderer and theme renderers to prevent the entire app from crashing.
 * Displays a fallback UI when errors occur.
 */
import { redactErrorForLog } from '@ottabase/utils/http-errors';
import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface BlogRendererErrorBoundaryProps {
    children: ReactNode;
    /** Fallback UI to show when an error occurs */
    fallback?: ReactNode;
    /** Callback when an error is caught */
    onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface BlogRendererErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
}

/**
 * Error Boundary for BlogRenderer
 *
 * Wraps BlogRenderer to catch and handle rendering errors gracefully.
 *
 * @example
 * ```tsx
 * <BlogRendererErrorBoundary
 *   fallback={<div>Failed to render blog post</div>}
 *   onError={(error) => console.error('Render error:', error)}
 * >
 *   <BlogRenderer post={post} />
 * </BlogRendererErrorBoundary>
 * ```
 */
export class BlogRendererErrorBoundary extends Component<
    BlogRendererErrorBoundaryProps,
    BlogRendererErrorBoundaryState
> {
    constructor(props: BlogRendererErrorBoundaryProps) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): BlogRendererErrorBoundaryState {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
        console.error('BlogRenderer error:', redactErrorForLog(error), errorInfo);
        this.props.onError?.(error, errorInfo);
    }

    render(): ReactNode {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }

            return (
                <div className="blog-renderer-error" role="alert">
                    <h2>This post could not be drawn</h2>
                    <p>Reload the page. If it happens again, whoever runs this site will want the details below.</p>
                    {this.state.error && (
                        <details>
                            <summary>Error details</summary>
                            <pre>
                                {this.state.error.message}
                                {'\n\n'}
                                {this.state.error.stack}
                            </pre>
                        </details>
                    )}
                </div>
            );
        }

        return this.props.children;
    }
}

export default BlogRendererErrorBoundary;
