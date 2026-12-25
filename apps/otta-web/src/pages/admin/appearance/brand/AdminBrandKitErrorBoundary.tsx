import { Alert, AlertDescription, AlertTitle } from '@ottabase/ui';
import { Component, type ReactNode } from 'react';

/**
 * Keeps a value the preview cannot draw from taking the studio with it: the controls stay, so the value can be put
 * right. It tries again as soon as the tokens change.
 */
export class AdminBrandKitErrorBoundary extends Component<
    { children: ReactNode; resetKey: string },
    { failedOn: string | null }
> {
    state = { failedOn: null as string | null };

    static getDerivedStateFromError() {
        return { failedOn: '' };
    }

    componentDidCatch(error: Error) {
        console.error('Brand kit preview failed:', error.message);
        this.setState({ failedOn: this.props.resetKey });
    }

    componentDidUpdate(before: { resetKey: string }) {
        if (this.state.failedOn !== null && before.resetKey !== this.props.resetKey) this.setState({ failedOn: null });
    }

    render() {
        if (this.state.failedOn === null) return this.props.children;
        return (
            <div className="p-5">
                <Alert variant="destructive">
                    <AlertTitle>The preview could not draw this</AlertTitle>
                    <AlertDescription>
                        A value in this kit is not one it can use. Change it, or discard your changes.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }
}
