import { isPlatformAdmin, useSession } from '@/lib/auth';
import { rememberReturnPath } from '@/lib/auth-redirect';
import { Button } from '@ottabase/ui';
import { hasGrantedPermission } from '@ottabase/utils/permissions';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef } from 'react';
import { NoAccessPage } from './NoAccessPage';
import { NOTICE_ALONE, PageNotice } from './PageNotice';
import { RouteLoadingFallback } from './RouteLoadingFallback';

interface ProtectedRouteProps {
    children: ReactNode;
    redirectTo?: string;
    requiredPermissions?: string[];
    requiredRoles?: string[];
    /** Require PLATFORM administrator (system-scoped). Gates the control-plane admin pages. */
    requirePlatformAdmin?: boolean;
    /**
     * Render even while a two-factor policy confines the session (`/security`, where the person
     * turns it on). Every other protected page sends a confined session there instead.
     */
    allowWhileConfined?: boolean;
    fallback?: ReactNode;
}

/**
 * Client-side access guard for route UX. Worker endpoints remain the security boundary.
 *
 * The app-root AuthSessionBootstrap fetches the authoritative session once. This guard
 * only consumes that result, so navigating between protected routes never refetches it.
 */
export function ProtectedRoute({
    children,
    redirectTo = '/login',
    requiredPermissions,
    requiredRoles,
    requirePlatformAdmin,
    allowWhileConfined = false,
    fallback,
}: ProtectedRouteProps) {
    const navigate = useNavigate();
    const { isAuthenticated, isInitialized, isLoading, refreshSession, sessionError, user } = useSession();
    const hasRedirected = useRef(false);

    useEffect(() => {
        if (hasRedirected.current || !isInitialized || sessionError || isAuthenticated) return;

        hasRedirected.current = true;
        rememberReturnPath();
        navigate({ to: redirectTo, replace: true });
    }, [isAuthenticated, isInitialized, navigate, redirectTo, sessionError]);

    // Waiting for the root bootstrap prevents a cookie-only first visit from redirecting
    // before the backend has confirmed its session.
    if (!isInitialized) return <RouteLoadingFallback />;

    if (sessionError) {
        return (
            <PageNotice
                role="alert"
                drawing="silent"
                title="No answer"
                text="We could not check that it is you. You may be offline, or the app is starting again."
                className={NOTICE_ALONE}
            >
                <Button loading={isLoading} onClick={() => void refreshSession()}>
                    Try again
                </Button>
            </PageNotice>
        );
    }

    if (!isAuthenticated) return null; // Redirect runs in the effect above.

    // A two-factor policy confines this session until it is on: the server answers this page's
    // requests with 401, so never mount it. Public pages and sign-in pages do not come through here.
    if (user?.twoFactorSetupRequired === true && !allowWhileConfined) return <Navigate to="/security" replace />;

    const hasRequiredRoles =
        !requiredRoles || requiredRoles.length === 0 || requiredRoles.some((role) => user?.roles?.includes(role));

    const hasRequiredPermissions =
        !requiredPermissions ||
        requiredPermissions.length === 0 ||
        requiredPermissions.every((permission) => hasGrantedPermission(user?.permissions, permission));

    const authorized = hasRequiredRoles && hasRequiredPermissions && (!requirePlatformAdmin || isPlatformAdmin(user));

    if (!authorized) return <>{fallback ?? <NoAccessPage />}</>;

    return <>{children}</>;
}
